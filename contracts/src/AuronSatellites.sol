// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/*
  ============================================================================
  Auron Satellite Contracts  —  REWRITTEN 2026-07-08 (flexible tokenomics)
  ----------------------------------------------------------------------------
  Vault / Airdrop / Vesting amounts are decided AT LAUNCH TIME
  by AuronPublicLauncher from creator input — NOT hardcoded anymore.

  Deployed by AuronPublicLauncher via raw creation code (see launcher.launch()).
  Constructor args are appended by the launcher through abi.encode(...).

  ⚠️  UNAUDITED. Author cannot compile/test in this environment.
      -> Run `forge build` + `forge test`, then get a PROFESSIONAL AUDIT before
         mainnet. Base Sepolia (testnet) use only until audited.
  ============================================================================
*/

interface IERC20Min {
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function totalSupply() external view returns (uint256);
}

interface IAuronGovernanceBurn {
    function burnBps() external view returns (uint16);
}

interface IAuronhoodBurnableSat {
    function burn(uint256 amount) external;
}

abstract contract ReentrancyGuard {
    uint256 private _lock = 1;
    modifier nonReentrant() {
        require(_lock == 1, "REENTRANCY");
        _lock = 2;
        _;
        _lock = 1;
    }
}

/// @dev Minimal SafeERC20-style transfer (handles non-standard tokens).
library SafeTransfer {
    function safeTransfer(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "TRANSFER_FAILED");
    }
}

/* ==========================================================================
   AuronVesting — linear vesting with cliff for the creator allocation.
   Holds `vestingAmount` tokens (sent by the Launchpad at token creation).
   Schedule (cliff / duration) is passed by the launcher.
   ========================================================================== */
contract AuronVesting {
    using SafeTransfer for address;

    address public immutable token;
    address public immutable beneficiary;
    uint64 public immutable start;
    uint64 public immutable cliff;     // absolute timestamp
    uint64 public immutable duration;  // seconds from start
    uint256 public released;

    event Released(uint256 amount);

    constructor(address token_, address beneficiary_, uint64 cliffSeconds, uint64 durationSeconds) {
        require(token_ != address(0) && beneficiary_ != address(0), "ZERO");
        require(durationSeconds > 0, "ZERO_DURATION");
        token = token_;
        beneficiary = beneficiary_;
        start = uint64(block.timestamp);
        cliff = uint64(block.timestamp) + cliffSeconds;
        duration = durationSeconds;
    }

    /// @notice Total ever assigned to this schedule (current balance + already released).
    function totalAllocation() public view returns (uint256) {
        return IERC20Min(token).balanceOf(address(this)) + released;
    }

    /// @notice Amount vested by `timestamp` (0 before cliff, full after start+duration).
    function vestedAt(uint256 timestamp) public view returns (uint256) {
        if (timestamp < cliff) return 0;
        uint256 total = totalAllocation();
        if (timestamp >= uint256(start) + duration) return total;
        return total * (timestamp - start) / duration;
    }

    function releasable() public view returns (uint256) {
        uint256 v = vestedAt(block.timestamp);
        return v > released ? v - released : 0;
    }

    /// @notice Anyone can trigger; funds always go to the beneficiary.
    function release() external {
        uint256 amount = releasable();
        require(amount > 0, "NOTHING_DUE");
        released += amount;
        token.safeTransfer(beneficiary, amount);
        emit Released(amount);
    }
}

/* ==========================================================================
   AirdropDistributor — cumulative Merkle distributor (OriginPad model).
   Compatible with @openzeppelin/merkle-tree StandardMerkleTree:
     leaf   = keccak256(bytes.concat(keccak256(abi.encode(account, cumulativeAmount))))
     parent = keccak256(sorted(a,b))            (abi.encodePacked concat)
   Holds `airdropAmount` tokens (funded once by AuronVault.fundAirdrop).
   ========================================================================== */
contract AirdropDistributor is ReentrancyGuard {
    using SafeTransfer for address;

    address public immutable token;
    address public admin;              // multisig / oracle that publishes roots
    bytes32 public root;
    mapping(address => uint256) public claimed; // cumulative claimed per wallet

    event RootUpdated(bytes32 indexed root);
    event Claimed(address indexed account, uint256 amount);
    event AdminTransferred(address indexed previous, address indexed next);

    constructor(address token_, address admin_) {
        require(token_ != address(0) && admin_ != address(0), "ZERO");
        token = token_;
        admin = admin_;
    }

    function setRoot(bytes32 root_) external {
        require(msg.sender == admin, "NOT_ADMIN");
        root = root_;
        emit RootUpdated(root_);
    }

    function transferAdmin(address next) external {
        require(msg.sender == admin, "NOT_ADMIN");
        require(next != address(0), "ZERO");
        emit AdminTransferred(admin, next);
        admin = next;
    }

    /// @notice Claim the delta between your cumulative entitlement and what you took.
    function claim(uint256 cumulativeAmount, bytes32[] calldata proof) external nonReentrant {
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(msg.sender, cumulativeAmount))));
        require(_verify(proof, leaf), "BAD_PROOF");
        uint256 already = claimed[msg.sender];
        require(cumulativeAmount > already, "NOTHING_TO_CLAIM");
        uint256 payout = cumulativeAmount - already;
        claimed[msg.sender] = cumulativeAmount;
        token.safeTransfer(msg.sender, payout);
        emit Claimed(msg.sender, payout);
    }

    function _verify(bytes32[] calldata proof, bytes32 leaf) internal view returns (bool) {
        bytes32 h = leaf;
        for (uint256 i; i < proof.length; i++) {
            bytes32 p = proof[i];
            h = h <= p ? keccak256(abi.encodePacked(h, p)) : keccak256(abi.encodePacked(p, h));
        }
        return h == root;
    }
}

/* ==========================================================================
   AuronGovernanceBurn — compatibility shim. Auronhood burn governance voting is disabled; scheduled burn uses a fixed 10% rule.
   ========================================================================== */
contract AuronGovernanceBurn is IAuronGovernanceBurn {
    address public immutable token;
    address public oracle;                 // multisig; set by launcher, then transferred
    uint16 public constant MIN_BPS = 1000; // fixed 10%
    uint16 public constant MAX_BPS = 1000; // fixed 10%
    uint16 public burnBps = 1000;          // fixed scheduled burn
    uint64 public immutable deployedAt;
    uint64 public constant EPOCH = 10 days;

    // advisory votes: epoch => option(bps) => summed weight
    mapping(uint256 => mapping(uint16 => uint256)) public voteWeight;
    mapping(uint256 => mapping(address => bool)) public hasVoted;

    event OracleTransferred(address indexed previous, address indexed next);
    event BurnBpsLocked(uint16 bps);
    event Voted(address indexed voter, uint256 indexed epoch, uint16 option, uint256 weight);

    constructor(address token_) {
        require(token_ != address(0), "ZERO");
        token = token_;
        oracle = msg.sender; // launcher; must transferOracle() to the creator/multisig
        deployedAt = uint64(block.timestamp);
    }

    function currentEpoch() public view returns (uint256) {
        return (block.timestamp - deployedAt) / EPOCH;
    }

    /// @notice Burn voting is disabled; compatibility option remains fixed at 10%.
    function _validOption(uint16 bps) internal pure returns (bool) {
        return bps == 1000;
    }

    function vote(uint16 optionBps) external {
        require(_validOption(optionBps), "BAD_OPTION");
        uint256 epoch = currentEpoch();
        require(!hasVoted[epoch][msg.sender], "ALREADY_VOTED");
        uint256 w = IERC20Min(token).balanceOf(msg.sender);
        require(w > 0, "NO_TOKENS");
        hasVoted[epoch][msg.sender] = true;
        voteWeight[epoch][optionBps] += w;
        emit Voted(msg.sender, epoch, optionBps, w);
    }

    /// @notice Oracle/multisig locks the finalized rate (bounded).
    function lockBurnBps(uint16 bps) external {
        require(msg.sender == oracle, "NOT_ORACLE");
        require(bps >= MIN_BPS && bps <= MAX_BPS, "OUT_OF_RANGE");
        burnBps = bps;
        emit BurnBpsLocked(bps);
    }

    function transferOracle(address next) external {
        require(msg.sender == oracle, "NOT_ORACLE");
        require(next != address(0), "ZERO");
        emit OracleTransferred(oracle, next);
        oracle = next;
    }
}

/* ==========================================================================
   AuronVault — legacy vault allocation holder.
     - fundAirdrop(): sends the exact `airdropAmount` to the distributor once.
     - remaining balance = burn pool.
     - Native Auronhood burn is used instead of dead-address transfer.
     - First burn 10% after 24h; epochs 2-9 burn 10% of remaining; epoch 10 burns all remaining.
   ========================================================================== */
contract AuronVault is ReentrancyGuard {
    using SafeTransfer for address;

    uint16 public constant FIRST_BURN_BPS = 1000; // 10% fixed for scheduled burns
    uint64 public constant FIRST_DELAY = 1 days;  // first burn available after 24h
    uint64 public constant EPOCH = 10 days;

    address public immutable token;
    address public immutable governanceBurn;
    address public immutable launcher;
    uint256 public immutable airdropAmount;

    address public multisig;
    bool public airdropFunded;
    uint256 public burnCount;
    uint64 public lastBurnAt;
    uint256 public totalBurned;

    event AirdropFunded(address indexed distributor, uint256 amount);
    event Burned(uint256 amount, uint16 bps, uint256 burnIndex);
    event MultisigTransferred(address indexed multisig);

    constructor(address token_, address governanceBurn_, address launcher_, uint256 airdropAmount_) {
        require(token_ != address(0) && launcher_ != address(0) && governanceBurn_ != address(0), "ZERO");
        token = token_;
        governanceBurn = governanceBurn_;
        launcher = launcher_;
        airdropAmount = airdropAmount_;
        lastBurnAt = uint64(block.timestamp);
    }

    function fundAirdrop(address distributor) external nonReentrant {
        require(msg.sender == launcher, "NOT_LAUNCHER");
        require(!airdropFunded, "ALREADY_FUNDED");
        require(distributor != address(0), "ZERO");
        airdropFunded = true;
        if (airdropAmount > 0) token.safeTransfer(distributor, airdropAmount);
        emit AirdropFunded(distributor, airdropAmount);
    }

    function transferMultisig(address next) external {
        require(msg.sender == launcher || msg.sender == multisig, "NOT_AUTH");
        require(next != address(0), "ZERO");
        multisig = next;
        emit MultisigTransferred(next);
    }

    /// @notice Remaining tokens = the burn pool (after airdrop funded).
    function burnPool() public view returns (uint256) {
        return IERC20Min(token).balanceOf(address(this));
    }

    /// @notice Rate for the NEXT burn: fixed 10% until the final epoch.
    function currentBurnBps() public view returns (uint16) {
        return FIRST_BURN_BPS;
    }

    function _nextDelay() internal view returns (uint64) {
        return burnCount == 0 ? FIRST_DELAY : EPOCH;
    }

    function burnReady() public view returns (bool) {
        return airdropFunded
            && block.timestamp >= lastBurnAt + _nextDelay()
            && burnPool() > 0;
    }

    function pendingBurnAmount() public view returns (uint256) {
        if (!burnReady()) return 0;
        return burnPool() * currentBurnBps() / 10_000;
    }

    /// @notice Executes the scheduled native Auronhood burn.
    function executeBurn() external nonReentrant {
        require(airdropFunded, "AIRDROP_FIRST");
        require(block.timestamp >= lastBurnAt + _nextDelay(), "NOT_READY");
        uint256 pool = burnPool();
        require(pool > 0, "EMPTY_POOL");
        uint16 bps = currentBurnBps();
        uint256 amount = burnCount >= 9 ? pool : pool * bps / 10_000;
        require(amount > 0, "ZERO_BURN");
        lastBurnAt = uint64(block.timestamp);
        burnCount += 1;
        totalBurned += amount;
        IAuronhoodBurnableSat(token).burn(amount);
        emit Burned(amount, bps, burnCount);
    }
}
