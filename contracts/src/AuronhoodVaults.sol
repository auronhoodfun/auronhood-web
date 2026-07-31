// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IERC20Minimal {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface IAuronhoodMintable {
    function mint(address to, uint256 amount) external;
}

interface IAuronhoodBurnable {
    function burn(uint256 amount) external;
}

interface IAuronhoodFactory {
    function createAuronhood(uint8 variant, bytes32 salt, bytes calldata params, bytes[] calldata initCalls) external payable returns (address token);
}

library AuronMerkleProof {
    function verify(bytes32[] calldata proof, bytes32 root, bytes32 leaf) internal pure returns (bool) {
        return processProof(proof, leaf) == root;
    }

    function processProof(bytes32[] calldata proof, bytes32 leaf) internal pure returns (bytes32 computedHash) {
        computedHash = leaf;
        for (uint256 i = 0; i < proof.length; i++) {
            bytes32 proofElement = proof[i];
            if (computedHash <= proofElement) {
                computedHash = keccak256(abi.encodePacked(computedHash, proofElement));
            } else {
                computedHash = keccak256(abi.encodePacked(proofElement, computedHash));
            }
        }
    }
}

contract AuronOwnable {
    address public owner;
    address public pendingOwner;

    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() {
        require(msg.sender == owner, "NOT_OWNER");
        _;
    }

    constructor(address initialOwner) {
        require(initialOwner != address(0), "ZERO_OWNER");
        owner = initialOwner;
        emit OwnershipTransferred(address(0), initialOwner);
    }

    function transferOwnership(address nextOwner) external onlyOwner {
        require(nextOwner != address(0), "ZERO_OWNER");
        pendingOwner = nextOwner;
        emit OwnershipTransferStarted(owner, nextOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "NOT_PENDING_OWNER");
        address old = owner;
        owner = msg.sender;
        pendingOwner = address(0);
        emit OwnershipTransferred(old, msg.sender);
    }

    function handoverOwnership(address nextOwner) external onlyOwner {
        require(nextOwner != address(0), "ZERO_OWNER");
        address old = owner;
        owner = nextOwner;
        pendingOwner = address(0);
        emit OwnershipTransferred(old, nextOwner);
    }
}

/// @notice Per-token registry for Auron Auronhood launch state. This does not create the Auronhood token.
/// It records the behind-the-scenes vault, airdrop, burn, vesting, and liquidity activation state.
contract AuronhoodVaultRegistry is AuronOwnable {
    mapping(address => bool) public operators;

    event OperatorUpdated(address indexed operator, bool allowed);

    modifier onlyOwnerOrOperator() {
        require(msg.sender == owner || operators[msg.sender], "NOT_OPERATOR");
        _;
    }

    function setOperator(address operator, bool allowed) external onlyOwner {
        require(operator != address(0), "ZERO_OPERATOR");
        operators[operator] = allowed;
        emit OperatorUpdated(operator, allowed);
    }

    struct VaultSet {
        address liquidityVault;
        address airdropVault;
        address vestingVault;
        address burnVault;
    }

    struct AllocationPlan {
        uint16 liquidityBps;
        uint16 airdropBps;
        uint16 vestingBps;
        uint16 burnBps;
        uint16 vaultBps;
        bool airdropEnabled;
        bool treasuryEnabled;
    }

    struct AirdropSchedule {
        uint64 startsAt;
        uint32 epochLength;
        uint16 epochCount;
        uint8 currentEpoch;
        bool active;
    }

    struct BurnSchedule {
        uint64 launchTime;
        uint32 epochLength;
        uint16 firstBurnBps;
        uint16 scheduledBurnBps;
        uint16 maxEpoch;
        uint16 finalEpoch;
        uint32 executedEpochs;
        bool active;
    }

    struct LiquidityState {
        bool active;
        address quoteToken;
        address poolManager;
        address positionManager;
        address hook;
        bytes32 poolId;
        uint256 positionId;
        uint24 fee;
        int24 tickSpacing;
        uint64 activatedAt;
    }

    mapping(address => VaultSet) public vaultsOf;
    mapping(address => AllocationPlan) public allocationOf;
    mapping(address => LiquidityState) public liquidityOf;
    mapping(address => AirdropSchedule) public airdropScheduleOf;
    mapping(address => BurnSchedule) public burnScheduleOf;
    mapping(address => bool) public isAuronhood;

    event TokenRegistered(address indexed token, address indexed creator);
    event VaultsUpdated(address indexed token, address liquidityVault, address airdropVault, address vestingVault, address burnVault);
    event AllocationUpdated(address indexed token, uint16 liquidityBps, uint16 airdropBps, uint16 vestingBps, uint16 burnBps, uint16 vaultBps, bool airdropEnabled, bool treasuryEnabled);
    event LiquidityReserved(address indexed token, address indexed quoteToken, address poolManager, address positionManager, address hook, uint24 fee, int24 tickSpacing);
    event LiquidityActivated(address indexed token, bytes32 indexed poolId, uint256 positionId);
    event AirdropScheduleUpdated(address indexed token, uint64 startsAt, uint32 epochLength, uint16 epochCount, bool active);
    event BurnScheduleUpdated(address indexed token, uint64 launchTime, uint32 epochLength, uint16 firstBurnBps, uint16 scheduledBurnBps, uint16 finalEpoch, bool active);

    constructor(address initialOwner) AuronOwnable(initialOwner) {}

    function registerToken(address token, address creator) external onlyOwnerOrOperator {
        require(token != address(0), "ZERO_TOKEN");
        isAuronhood[token] = true;
        emit TokenRegistered(token, creator);
    }

    function setVaults(address token, VaultSet calldata vaults) external onlyOwnerOrOperator {
        require(token != address(0), "ZERO_TOKEN");
        vaultsOf[token] = vaults;
        emit VaultsUpdated(token, vaults.liquidityVault, vaults.airdropVault, vaults.vestingVault, vaults.burnVault);
    }

    function getVaults(address token) external view returns (VaultSet memory) {
        return vaultsOf[token];
    }

    function setAllocation(address token, AllocationPlan calldata plan) external onlyOwnerOrOperator {
        require(token != address(0), "ZERO_TOKEN");
        require(plan.treasuryEnabled == false, "TREASURY_DISABLED");
        require(uint256(plan.airdropBps) + uint256(plan.burnBps) == uint256(plan.vaultBps), "VAULT_MISMATCH");
        require(uint256(plan.liquidityBps) + uint256(plan.airdropBps) + uint256(plan.vestingBps) + uint256(plan.burnBps) == 10000, "BPS_MISMATCH");
        allocationOf[token] = plan;
        emit AllocationUpdated(token, plan.liquidityBps, plan.airdropBps, plan.vestingBps, plan.burnBps, plan.vaultBps, plan.airdropEnabled, plan.treasuryEnabled);
    }

    function setAirdropSchedule(address token, uint64 startsAt, uint32 epochLength, uint16 epochCount, bool active) external onlyOwnerOrOperator {
        require(token != address(0), "ZERO_TOKEN");
        require(epochLength > 0, "BAD_EPOCH_LENGTH");
        require(epochCount > 0, "BAD_EPOCH_COUNT");
        airdropScheduleOf[token] = AirdropSchedule({
            startsAt: startsAt,
            epochLength: epochLength,
            epochCount: epochCount,
            currentEpoch: 0,
            active: active
        });
        emit AirdropScheduleUpdated(token, startsAt, epochLength, epochCount, active);
    }

    function setBurnSchedule(
        address token,
        uint64 launchTime,
        uint32 epochLength,
        uint16 firstBurnBps,
        uint16,
        uint16,
        uint16 scheduledBurnBps,
        bool active
    ) external onlyOwnerOrOperator {
        require(token != address(0), "ZERO_TOKEN");
        require(epochLength > 0, "BAD_EPOCH_LENGTH");
        require(firstBurnBps <= 10000 && scheduledBurnBps <= 10000, "BAD_BPS");
        burnScheduleOf[token] = BurnSchedule({
            launchTime: launchTime,
            epochLength: epochLength,
            firstBurnBps: firstBurnBps,
            scheduledBurnBps: scheduledBurnBps,
            maxEpoch: 10,
            finalEpoch: 10,
            executedEpochs: 0,
            active: active
        });
        emit BurnScheduleUpdated(token, launchTime, epochLength, firstBurnBps, scheduledBurnBps, 10, active);
    }


    function reserveSingleSidedLiquidity(
        address token,
        address quoteToken,
        address poolManager,
        address positionManager,
        address hook,
        uint24 fee,
        int24 tickSpacing
    ) external onlyOwnerOrOperator {
        require(token != address(0), "ZERO_TOKEN");
        liquidityOf[token] = LiquidityState({
            active: false,
            quoteToken: quoteToken,
            poolManager: poolManager,
            positionManager: positionManager,
            hook: hook,
            poolId: bytes32(0),
            positionId: 0,
            fee: fee,
            tickSpacing: tickSpacing,
            activatedAt: 0
        });
        emit LiquidityReserved(token, quoteToken, poolManager, positionManager, hook, fee, tickSpacing);
    }

    function markLiquidityActive(address token, bytes32 poolId, uint256 positionId) external onlyOwnerOrOperator {
        require(token != address(0), "ZERO_TOKEN");
        LiquidityState storage s = liquidityOf[token];
        s.active = true;
        s.poolId = poolId;
        s.positionId = positionId;
        s.activatedAt = uint64(block.timestamp);
        emit LiquidityActivated(token, poolId, positionId);
    }
}

/// @notice Holds the Auronhood allocation that will be used for initial Auronhood/WETH liquidity.
/// The first production version should let an audited liquidity manager pull tokens only when creating the position.
contract AuronhoodLiquidityVault is AuronOwnable {
    IERC20Minimal public immutable token;
    address public liquidityManager;
    bool public activated;

    event LiquidityManagerUpdated(address indexed manager);
    event LiquidityPulled(address indexed to, uint256 amount);

    constructor(address token_, address initialOwner) AuronOwnable(initialOwner) {
        require(token_ != address(0), "ZERO_TOKEN");
        token = IERC20Minimal(token_);
    }

    modifier onlyManagerOrOwner() {
        require(msg.sender == owner || msg.sender == liquidityManager, "NOT_AUTHORIZED");
        _;
    }

    function setLiquidityManager(address manager) external onlyOwner {
        liquidityManager = manager;
        emit LiquidityManagerUpdated(manager);
    }

    function pullForLiquidity(address to, uint256 amount) external onlyManagerOrOwner {
        require(!activated, "ALREADY_ACTIVATED");
        require(to != address(0), "ZERO_TO");
        activated = true;
        require(token.transfer(to, amount), "TRANSFER_FAILED");
        emit LiquidityPulled(to, amount);
    }
}

/// @notice Behind-the-scenes claim vault for community airdrops. UI should call it as normal airdrop eligibility.
contract AuronhoodAirdropVault is AuronOwnable {
    using AuronMerkleProof for bytes32[];

    IERC20Minimal public immutable token;
    address public claimsPublisher;
    bytes32 public claimRoot;
    string public claimsURI;
    bool public claimsOpen;
    uint64 public claimsStart;
    uint32 public epochLength = 10 days;
    uint16 public epochCount = 10;
    uint8 public currentEpoch;
    mapping(uint8 => bytes32) public epochRoots;
    mapping(uint8 => string) public epochURIs;
    mapping(uint256 => uint256) private claimedBitMap;
    mapping(address => uint256) private claimedByAccount;

    event ClaimScheduleUpdated(uint64 claimsStart, uint32 epochLength, uint16 epochCount);
    event ClaimEpochRootUpdated(uint8 indexed epoch, bytes32 indexed root, string claimsURI);
    event ClaimRootUpdated(bytes32 indexed root, string claimsURI);
    event ClaimsOpenUpdated(bool open);
    event ClaimsPublisherUpdated(address indexed publisher);
    event Claimed(uint256 indexed index, address indexed account, uint256 amount);

    constructor(address token_, address initialOwner) AuronOwnable(initialOwner) {
        require(token_ != address(0), "ZERO_TOKEN");
        token = IERC20Minimal(token_);
    }

    modifier onlyOwnerOrPublisher() {
        require(msg.sender == owner || msg.sender == claimsPublisher, "NOT_PUBLISHER");
        _;
    }

    function setClaimsPublisher(address publisher) external onlyOwner {
        claimsPublisher = publisher;
        emit ClaimsPublisherUpdated(publisher);
    }

    function setClaimSchedule(uint64 start_, uint32 epochLength_, uint16 epochCount_) external onlyOwner {
        require(epochLength_ > 0, "BAD_EPOCH_LENGTH");
        require(epochCount_ > 0, "BAD_EPOCH_COUNT");
        claimsStart = start_;
        epochLength = epochLength_;
        epochCount = epochCount_;
        emit ClaimScheduleUpdated(start_, epochLength_, epochCount_);
    }

    function setEpochClaimRoot(uint8 epoch, bytes32 root, string calldata uri) external onlyOwnerOrPublisher {
        require(epoch > 0 && epoch <= epochCount, "BAD_EPOCH");
        epochRoots[epoch] = root;
        epochURIs[epoch] = uri;
        currentEpoch = epoch;
        claimRoot = root;
        claimsURI = uri;
        emit ClaimEpochRootUpdated(epoch, root, uri);
        emit ClaimRootUpdated(root, uri);
    }

    function setClaimRoot(bytes32 root, string calldata uri) external onlyOwnerOrPublisher {
        claimRoot = root;
        claimsURI = uri;
        if (currentEpoch == 0) currentEpoch = 1;
        epochRoots[currentEpoch] = root;
        epochURIs[currentEpoch] = uri;
        emit ClaimRootUpdated(root, uri);
    }

    function setClaimsOpen(bool open) external onlyOwnerOrPublisher {
        claimsOpen = open;
        emit ClaimsOpenUpdated(open);
    }

    function isClaimed(uint256 index) public view returns (bool) {
        uint256 wordIndex = index / 256;
        uint256 bitIndex = index % 256;
        uint256 word = claimedBitMap[wordIndex];
        uint256 mask = (uint256(1) << bitIndex);
        return (word & mask) == mask;
    }

    function _setClaimed(uint256 index) private {
        uint256 wordIndex = index / 256;
        uint256 bitIndex = index % 256;
        claimedBitMap[wordIndex] = claimedBitMap[wordIndex] | (uint256(1) << bitIndex);
    }

    function currentClaimEpoch() public view returns (uint8) {
        if (claimsStart == 0 || block.timestamp < claimsStart) return 0;
        uint256 e = ((block.timestamp - claimsStart) / epochLength) + 1;
        if (e > epochCount) e = epochCount;
        return uint8(e);
    }

    function merkleRoot() external view returns (bytes32) {
        return claimRoot;
    }

    function claimed(address account) external view returns (uint256) {
        return claimedByAccount[account];
    }

    function claimable(address account, uint256 amount) external view returns (uint256) {
        if (!claimsOpen || (claimsStart != 0 && block.timestamp < claimsStart) || claimedByAccount[account] >= amount) return 0;
        return amount - claimedByAccount[account];
    }

    function claimIndexed(uint256 index, address account, uint256 amount, bytes32[] calldata proof) external {
        require(claimsOpen, "CLAIMS_CLOSED");
        require(claimsStart == 0 || block.timestamp >= claimsStart, "CLAIMS_NOT_STARTED");
        require(account == msg.sender, "NOT_ACCOUNT");
        require(claimedByAccount[account] < amount, "ALREADY_CLAIMED");
        bytes32 leaf = keccak256(abi.encodePacked(index, account, amount));
        require(proof.verify(claimRoot, leaf), "INVALID_CLAIM");
        uint256 payout = amount - claimedByAccount[account];
        claimedByAccount[account] = amount;
        require(token.transfer(account, payout), "TRANSFER_FAILED");
        emit Claimed(index, account, payout);
    }

    function claim(address account, uint256 amount, bytes32[] calldata proof) external {
        require(claimsOpen, "CLAIMS_CLOSED");
        require(claimsStart == 0 || block.timestamp >= claimsStart, "CLAIMS_NOT_STARTED");
        require(account == msg.sender, "NOT_ACCOUNT");
        require(claimedByAccount[account] < amount, "ALREADY_CLAIMED");
        bytes32 leaf = keccak256(abi.encodePacked(account, amount));
        require(proof.verify(claimRoot, leaf), "INVALID_CLAIM");
        uint256 payout = amount - claimedByAccount[account];
        claimedByAccount[account] = amount;
        require(token.transfer(account, payout), "TRANSFER_FAILED");
        emit Claimed(type(uint256).max, account, payout);
    }
}

contract AuronhoodBurnVault is AuronOwnable {
    IERC20Minimal public immutable token;
    bool public reserved = true;

    uint64 public launchTime;
    uint32 public epochLength = 10 days;
    uint16 public firstBurnBps = 1000;      // 10% of initial Burn Vault
    uint16 public scheduledBurnBps = 1000;  // 10% of remaining Burn Vault for epochs 2-9
    uint16 public finalEpoch = 10;
    uint32 public executedEpochs;
    uint256 public initialBurnVault;
    uint256 public totalBurned;

    event BurnScheduleUpdated(uint64 launchTime, uint32 epochLength, uint16 firstBurnBps, uint16 scheduledBurnBps, uint16 finalEpoch);
    event ScheduledBurnExecuted(uint32 indexed epoch, uint256 amount, uint16 appliedBps, uint256 remainingBurnVault);

    constructor(address token_, address initialOwner) AuronOwnable(initialOwner) {
        require(token_ != address(0), "ZERO_TOKEN");
        token = IERC20Minimal(token_);
    }

    /// @notice Sets the locked on-chain burn schedule. launchTime is the Auronhood launch/trading timestamp.
    /// Epoch 1 is due at launch + 24h. Epochs 2-9 follow the 10-day schedule. Epoch 10 burns all remaining vault balance.
    function setBurnSchedule(
        uint64 launchTime_,
        uint32 epochLength_,
        uint16 firstBurnBps_,
        uint16,
        uint16,
        uint16 scheduledBurnBps_
    ) external onlyOwner {
        require(epochLength_ > 0, "BAD_EPOCH_LENGTH");
        require(firstBurnBps_ <= 10000 && scheduledBurnBps_ <= 10000, "BAD_BPS");
        launchTime = launchTime_;
        epochLength = epochLength_;
        firstBurnBps = firstBurnBps_;
        scheduledBurnBps = scheduledBurnBps_;
        finalEpoch = 10;
        emit BurnScheduleUpdated(launchTime_, epochLength_, firstBurnBps_, scheduledBurnBps_, finalEpoch);
    }

    function startsAt() external view returns (uint64) {
        return launchTime;
    }

    function minVoteBps() external view returns (uint16) {
        return scheduledBurnBps;
    }

    function maxVoteBps() external view returns (uint16) {
        return scheduledBurnBps;
    }

    function defaultVoteBps() external view returns (uint16) {
        return scheduledBurnBps;
    }

    function dueTimestamp(uint32 epoch) public view returns (uint256) {
        if (epoch == 0 || launchTime == 0) return 0;
        if (epoch == 1) return uint256(launchTime) + 24 hours;
        if (epoch >= finalEpoch) return uint256(launchTime) + 100 days;
        return uint256(launchTime) + (uint256(epoch) * uint256(epochLength));
    }

    function currentBurnEpoch() public view returns (uint32) {
        if (launchTime == 0) return 0;
        for (uint32 e = finalEpoch; e >= 1; e--) {
            if (block.timestamp >= dueTimestamp(e)) return e;
            if (e == 1) break;
        }
        return 0;
    }

    function nextBurnEpoch() public view returns (uint32) {
        if (executedEpochs >= finalEpoch) return 0;
        return executedEpochs + 1;
    }

    function nextBurnAt() public view returns (uint256) {
        return dueTimestamp(nextBurnEpoch());
    }

    function remainingBurnVault() public view returns (uint256) {
        return token.balanceOf(address(this));
    }

    function nextBurnAmount(uint16) public view returns (uint256 amount, uint16 appliedBps) {
        uint32 epoch = nextBurnEpoch();
        uint256 remaining = token.balanceOf(address(this));
        if (epoch == 0 || remaining == 0) return (0, 0);
        if (epoch == 1) {
            uint256 base = initialBurnVault == 0 ? remaining : initialBurnVault;
            appliedBps = firstBurnBps;
            amount = (base * appliedBps) / 10000;
            if (amount > remaining) amount = remaining;
        } else if (epoch >= finalEpoch) {
            appliedBps = 10000;
            amount = remaining;
        } else {
            appliedBps = scheduledBurnBps;
            amount = (remaining * appliedBps) / 10000;
        }
    }

    /// @notice Anyone may trigger the scheduled burn, but the contract enforces timing, epoch, and amount.
    /// The Auronhood token must grant BURN_ROLE to this vault so native Auronhood burn reduces totalSupply.
    function executeScheduledBurn() public returns (uint256 amount) {
        require(launchTime != 0, "BURN_NOT_CONFIGURED");
        uint32 epoch = nextBurnEpoch();
        require(epoch > 0, "BURN_COMPLETE");
        require(block.timestamp >= dueTimestamp(epoch), "EPOCH_NOT_READY");
        if (initialBurnVault == 0) initialBurnVault = token.balanceOf(address(this));
        uint16 appliedBps;
        (amount, appliedBps) = nextBurnAmount(0);
        require(amount > 0, "NOTHING_TO_BURN");
        executedEpochs = epoch;
        totalBurned += amount;
        IAuronhoodBurnable(address(token)).burn(amount);
        emit ScheduledBurnExecuted(epoch, amount, appliedBps, token.balanceOf(address(this)));
    }

    /// @dev Backward-compatible wrapper. It ignores vote bps and receiver because Auron Auronhood burn is schedule-only.
    function releaseForBurn(uint16, address) external returns (uint256 amount) {
        return executeScheduledBurn();
    }
}

contract AuronhoodVestingVault is AuronOwnable {
    IERC20Minimal public immutable token;
    address public immutable beneficiary;
    uint64 public immutable start;
    uint64 public immutable cliff;
    uint64 public immutable duration;
    uint256 public immutable totalAllocation;
    uint256 public released;

    event Released(address indexed beneficiary, uint256 amount);

    constructor(
        address token_,
        address beneficiary_,
        address initialOwner,
        uint64 start_,
        uint64 cliff_,
        uint64 duration_,
        uint256 totalAllocation_
    ) AuronOwnable(initialOwner) {
        require(token_ != address(0), "ZERO_TOKEN");
        require(beneficiary_ != address(0), "ZERO_BENEFICIARY");
        require(duration_ > 0 && cliff_ <= duration_, "BAD_SCHEDULE");
        token = IERC20Minimal(token_);
        beneficiary = beneficiary_;
        start = start_;
        cliff = cliff_;
        duration = duration_;
        totalAllocation = totalAllocation_;
    }

    function vestedAmount(uint64 timestamp) public view returns (uint256) {
        if (timestamp < start + cliff) return 0;
        if (timestamp >= start + duration) return totalAllocation;
        return (totalAllocation * (timestamp - start)) / duration;
    }

    function releasable() public view returns (uint256) {
        return vestedAmount(uint64(block.timestamp)) - released;
    }

    function release() external {
        uint256 amount = releasable();
        require(amount > 0, "NOTHING_TO_RELEASE");
        released += amount;
        require(token.transfer(beneficiary, amount), "TRANSFER_FAILED");
        emit Released(beneficiary, amount);
    }
}

/// @notice Phase 2C factory for creating one transparent 4-vault set per Auronhood token.
/// No treasury/protected vault is created here by design.
contract AuronhoodVaultFactory is AuronOwnable {
    AuronhoodVaultRegistry public registry;
    mapping(address => bool) public operators;

    event OperatorUpdated(address indexed operator, bool allowed);

    struct CreateVaultsInput {
        address token;
        address creator;
        uint16 liquidityBps;
        uint16 airdropBps;
        uint16 vestingBps;
        uint16 burnBps;
        uint16 vaultBps;
        bool airdropEnabled;
        uint256 liquidityAmount;
        uint256 airdropAmount;
        uint256 vestingAmount;
        uint256 burnAmount;
        uint64 vestingStart;
        uint64 vestingCliff;
        uint64 vestingDuration;
        uint64 airdropStartsAt;
        uint32 airdropEpochLength;
        uint16 airdropEpochCount;
        uint64 burnStartsAt;
        uint32 burnEpochLength;
        uint16 firstBurnBps;
        uint16 minVoteBps;
        uint16 maxVoteBps;
        uint16 defaultVoteBps;
        address quoteToken;
        address poolManager;
        address positionManager;
        address hook;
        address liquidityManager;
        address airdropPublisher;
        uint24 fee;
        int24 tickSpacing;
    }

    event RegistryUpdated(address indexed registry);
    event VaultSetCreated(
        address indexed token,
        address indexed creator,
        address liquidityVault,
        address airdropVault,
        address vestingVault,
        address burnVault
    );
    event VaultFundingExpected(
        address indexed token,
        uint256 liquidityAmount,
        uint256 airdropAmount,
        uint256 vestingAmount,
        uint256 burnAmount
    );

    constructor(address initialOwner, address registry_) AuronOwnable(initialOwner) {
        if (registry_ != address(0)) registry = AuronhoodVaultRegistry(registry_);
    }

    function setRegistry(address registry_) external onlyOwner {
        registry = AuronhoodVaultRegistry(registry_);
        emit RegistryUpdated(registry_);
    }

    function setOperator(address operator, bool allowed) external onlyOwner {
        require(operator != address(0), "ZERO_OPERATOR");
        operators[operator] = allowed;
        emit OperatorUpdated(operator, allowed);
    }

    function createFourVaults(CreateVaultsInput calldata input) external returns (AuronhoodVaultRegistry.VaultSet memory vaultSet) {
        require(input.token != address(0), "ZERO_TOKEN");
        require(input.creator != address(0), "ZERO_CREATOR");
        require(msg.sender == input.creator || msg.sender == owner || operators[msg.sender], "NOT_CREATOR");
        require(input.vestingDuration > 0 && input.vestingCliff <= input.vestingDuration, "BAD_VESTING");
        require(uint256(input.airdropBps) + uint256(input.burnBps) == uint256(input.vaultBps), "VAULT_MISMATCH");
        require(uint256(input.liquidityBps) + uint256(input.airdropBps) + uint256(input.vestingBps) + uint256(input.burnBps) == 10000, "BPS_MISMATCH");

        AuronhoodLiquidityVault liquidityVault = new AuronhoodLiquidityVault(input.token, address(this));
        AuronhoodAirdropVault airdropVault = new AuronhoodAirdropVault(input.token, address(this));
        AuronhoodVestingVault vestingVault = new AuronhoodVestingVault(
            input.token,
            input.creator,
            address(this),
            input.vestingStart,
            input.vestingCliff,
            input.vestingDuration,
            input.vestingAmount
        );
        AuronhoodBurnVault burnVault = new AuronhoodBurnVault(input.token, address(this));

        if (input.airdropEpochLength > 0 && input.airdropEpochCount > 0) {
            airdropVault.setClaimSchedule(input.airdropStartsAt, input.airdropEpochLength, input.airdropEpochCount);
        }
        if (input.burnEpochLength > 0) {
            burnVault.setBurnSchedule(input.burnStartsAt, input.burnEpochLength, input.firstBurnBps, input.minVoteBps, input.maxVoteBps, input.defaultVoteBps);
        }
        if (input.liquidityManager != address(0)) {
            liquidityVault.setLiquidityManager(input.liquidityManager);
        }
        if (input.airdropPublisher != address(0)) {
            airdropVault.setClaimsPublisher(input.airdropPublisher);
        }

        vaultSet = AuronhoodVaultRegistry.VaultSet({
            liquidityVault: address(liquidityVault),
            airdropVault: address(airdropVault),
            vestingVault: address(vestingVault),
            burnVault: address(burnVault)
        });

        address airdropOwner = input.airdropPublisher == address(0) ? input.creator : input.airdropPublisher;
        liquidityVault.handoverOwnership(input.creator);
        airdropVault.handoverOwnership(airdropOwner);
        vestingVault.handoverOwnership(input.creator);
        burnVault.handoverOwnership(input.creator);

        AuronhoodVaultRegistry reg = registry;
        if (address(reg) != address(0)) {
            try reg.registerToken(input.token, input.creator) {} catch {}
            try reg.setVaults(input.token, vaultSet) {} catch {}
            try reg.setAllocation(input.token, AuronhoodVaultRegistry.AllocationPlan({
                liquidityBps: input.liquidityBps,
                airdropBps: input.airdropBps,
                vestingBps: input.vestingBps,
                burnBps: input.burnBps,
                vaultBps: input.vaultBps,
                airdropEnabled: input.airdropEnabled,
                treasuryEnabled: false
            })) {} catch {}
            if (input.airdropEpochLength > 0 && input.airdropEpochCount > 0) {
                try reg.setAirdropSchedule(input.token, input.airdropStartsAt, input.airdropEpochLength, input.airdropEpochCount, input.airdropEnabled) {} catch {}
            }
            if (input.burnEpochLength > 0) {
                try reg.setBurnSchedule(input.token, input.burnStartsAt, input.burnEpochLength, input.firstBurnBps, input.minVoteBps, input.maxVoteBps, input.defaultVoteBps, true) {} catch {}
            }
            try reg.reserveSingleSidedLiquidity(input.token, input.quoteToken, input.poolManager, input.positionManager, input.hook, input.fee, input.tickSpacing) {} catch {}
        }

        emit VaultSetCreated(input.token, input.creator, address(liquidityVault), address(airdropVault), address(vestingVault), address(burnVault));
        emit VaultFundingExpected(input.token, input.liquidityAmount, input.airdropAmount, input.vestingAmount, input.burnAmount);
    }
}


/// @notice One-click launch helper: creates the Auronhood, creates the 4 vaults, and mints each allocation in one user signature.
/// The frontend must include initCalls that grant this orchestrator MINT_ROLE on the new Auronhood.
contract AuronhoodLaunchOrchestrator is AuronOwnable {
    IAuronhoodFactory public immutable auronhoodFactory;
    AuronhoodVaultFactory public vaultFactory;

    struct LaunchInput {
        uint8 variant;
        bytes32 salt;
        bytes params;
        bytes[] initCalls;
        AuronhoodVaultFactory.CreateVaultsInput vaultInput;
    }

    event VaultFactoryUpdated(address indexed vaultFactory);
    event AuronhoodOneClickLaunched(
        address indexed token,
        address indexed creator,
        bytes32 indexed salt,
        address liquidityVault,
        address airdropVault,
        address vestingVault,
        address burnVault,
        uint256 liquidityAmount,
        uint256 airdropAmount,
        uint256 vestingAmount,
        uint256 burnAmount
    );

    constructor(address initialOwner, address auronhoodFactory_, address vaultFactory_) AuronOwnable(initialOwner) {
        require(auronhoodFactory_ != address(0), "ZERO_Auronhood_FACTORY");
        auronhoodFactory = IAuronhoodFactory(auronhoodFactory_);
        if (vaultFactory_ != address(0)) vaultFactory = AuronhoodVaultFactory(vaultFactory_);
    }

    function setVaultFactory(address vaultFactory_) external onlyOwner {
        require(vaultFactory_ != address(0), "ZERO_VAULT_FACTORY");
        vaultFactory = AuronhoodVaultFactory(vaultFactory_);
        emit VaultFactoryUpdated(vaultFactory_);
    }

    function launchAuronhoodWithVaults(LaunchInput calldata input) external payable returns (address token, AuronhoodVaultRegistry.VaultSet memory vaults) {
        AuronhoodVaultFactory vf = vaultFactory;
        require(address(vf) != address(0), "VAULT_FACTORY_NOT_SET");
        require(input.vaultInput.creator == msg.sender, "CREATOR_MISMATCH");
        require(input.vaultInput.token == address(0), "TOKEN_SET_BY_ORCH");

        token = auronhoodFactory.createAuronhood{value: msg.value}(input.variant, input.salt, input.params, input.initCalls);

        AuronhoodVaultFactory.CreateVaultsInput memory v = input.vaultInput;
        v.token = token;
        vaults = vf.createFourVaults(v);

        if (v.liquidityAmount > 0) IAuronhoodMintable(token).mint(vaults.liquidityVault, v.liquidityAmount);
        if (v.airdropAmount > 0) IAuronhoodMintable(token).mint(vaults.airdropVault, v.airdropAmount);
        if (v.vestingAmount > 0) IAuronhoodMintable(token).mint(vaults.vestingVault, v.vestingAmount);
        if (v.burnAmount > 0) IAuronhoodMintable(token).mint(vaults.burnVault, v.burnAmount);

        emit AuronhoodOneClickLaunched(
            token,
            msg.sender,
            input.salt,
            vaults.liquidityVault,
            vaults.airdropVault,
            vaults.vestingVault,
            vaults.burnVault,
            v.liquidityAmount,
            v.airdropAmount,
            v.vestingAmount,
            v.burnAmount
        );
    }
}


interface IPermit2Minimal {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}

interface IUniswapV4PoolManagerMinimal {
    struct PoolKey {
        address currency0;
        address currency1;
        uint24 fee;
        int24 tickSpacing;
        address hooks;
    }

    function initialize(PoolKey calldata key, uint160 sqrtPriceX96) external returns (int24 tick);
}

interface IUniswapV4PositionManagerMinimal {
    function modifyLiquidities(bytes calldata unlockData, uint256 deadline) external payable;
    function nextTokenId() external view returns (uint256);
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// @notice Admin executor for the Auronhood/WETH v4 liquidity phase. It prepares the real
/// Liquidity Lock reserve, can initialize the Uniswap v4 pool, and only marks Auron
/// trading active after an actual external v4 position id is supplied.
contract AuronhoodV4LiquidityExecutor is AuronOwnable {
    AuronhoodVaultRegistry public registry;
    AuronhoodLiquidityActivationManager public activationManager;

    address public poolManager;
    address public positionManager;
    address public quoteToken;
    address public hook;
    address public permit2;
    uint24 public fee;
    int24 public tickSpacing;

    mapping(address => bool) public activators;

    uint8 private constant ACTION_MINT_POSITION = 0x02;
    uint8 private constant ACTION_SETTLE_PAIR = 0x0d;
    int24 private constant DEFAULT_START_TICK = -230000;

    struct PreparedLiquidity {
        bool prepared;
        bool poolInitialized;
        address liquidityVault;
        address token0;
        address token1;
        bytes32 poolId;
        uint256 amountAuronhood;
        uint64 preparedAt;
        uint160 sqrtPriceX96;
    }

    mapping(address => PreparedLiquidity) public preparedOf;

    event RegistryUpdated(address indexed registry);
    event ActivationManagerUpdated(address indexed activationManager);
    event V4ConfigUpdated(address indexed poolManager, address indexed positionManager, address indexed quoteToken, address hook, address permit2, uint24 fee, int24 tickSpacing);
    event ActivatorUpdated(address indexed activator, bool allowed);
    event PoolInitializeAttempt(address indexed token, bytes32 indexed poolId, uint160 sqrtPriceX96);
    event PoolInitializeSkipped(address indexed token, bytes reason);
    event LiquidityPrepared(address indexed token, address indexed liquidityVault, bytes32 indexed poolId, uint256 amountAuronhood, bool poolInitialized);
    event PositionManagerExecuted(address indexed token, bytes32 indexed poolId, uint256 positionId, bool markedActive);
    event LiquidityActivationRecorded(address indexed token, bytes32 indexed poolId, uint256 positionId);

    modifier onlyOwnerOrActivator() {
        require(msg.sender == owner || activators[msg.sender], "NOT_ACTIVATOR");
        _;
    }

    constructor(
        address initialOwner,
        address registry_,
        address activationManager_,
        address poolManager_,
        address positionManager_,
        address quoteToken_,
        address hook_,
        address permit2_,
        uint24 fee_,
        int24 tickSpacing_
    ) AuronOwnable(initialOwner) {
        _setRegistry(registry_);
        _setActivationManager(activationManager_);
        _setV4Config(poolManager_, positionManager_, quoteToken_, hook_, permit2_, fee_, tickSpacing_);
    }

    function setRegistry(address registry_) external onlyOwner {
        _setRegistry(registry_);
    }

    function setActivationManager(address activationManager_) external onlyOwner {
        _setActivationManager(activationManager_);
    }

    function setV4Config(
        address poolManager_,
        address positionManager_,
        address quoteToken_,
        address hook_,
        address permit2_,
        uint24 fee_,
        int24 tickSpacing_
    ) external onlyOwner {
        _setV4Config(poolManager_, positionManager_, quoteToken_, hook_, permit2_, fee_, tickSpacing_);
    }

    function setActivator(address activator, bool allowed) external onlyOwner {
        require(activator != address(0), "ZERO_ACTIVATOR");
        activators[activator] = allowed;
        emit ActivatorUpdated(activator, allowed);
    }

    function _setRegistry(address registry_) internal {
        require(registry_ != address(0), "ZERO_REGISTRY");
        registry = AuronhoodVaultRegistry(registry_);
        emit RegistryUpdated(registry_);
    }

    function _setActivationManager(address activationManager_) internal {
        require(activationManager_ != address(0), "ZERO_MANAGER");
        activationManager = AuronhoodLiquidityActivationManager(activationManager_);
        emit ActivationManagerUpdated(activationManager_);
    }

    function _setV4Config(
        address poolManager_,
        address positionManager_,
        address quoteToken_,
        address hook_,
        address permit2_,
        uint24 fee_,
        int24 tickSpacing_
    ) internal {
        require(poolManager_ != address(0), "ZERO_POOL_MANAGER");
        require(positionManager_ != address(0), "ZERO_POSITION_MANAGER");
        require(quoteToken_ != address(0), "ZERO_QUOTE");
        require(tickSpacing_ > 0, "BAD_TICK_SPACING");
        poolManager = poolManager_;
        positionManager = positionManager_;
        quoteToken = quoteToken_;
        hook = hook_;
        permit2 = permit2_;
        fee = fee_;
        tickSpacing = tickSpacing_;
        emit V4ConfigUpdated(poolManager_, positionManager_, quoteToken_, hook_, permit2_, fee_, tickSpacing_);
    }

    function poolKeyFor(address token) public view returns (IUniswapV4PoolManagerMinimal.PoolKey memory key) {
        require(token != address(0), "ZERO_TOKEN");
        address q = quoteToken;
        require(token != q, "SAME_CURRENCY");
        (address c0, address c1) = uint160(token) < uint160(q) ? (token, q) : (q, token);
        key = IUniswapV4PoolManagerMinimal.PoolKey({
            currency0: c0,
            currency1: c1,
            fee: fee,
            tickSpacing: tickSpacing,
            hooks: hook
        });
    }

    function poolIdFor(address token) public view returns (bytes32) {
        return keccak256(abi.encode(poolKeyFor(token)));
    }

    function prepareSingleSidedLiquidity(
        address token,
        uint256 amountAuronhood,
        uint160 sqrtPriceX96,
        bool initializePool
    ) external onlyOwnerOrActivator returns (bytes32 poolId) {
        return _prepareSingleSidedLiquidity(token, amountAuronhood, sqrtPriceX96, initializePool);
    }

    function _prepareSingleSidedLiquidity(
        address token,
        uint256 amountAuronhood,
        uint160 sqrtPriceX96,
        bool initializePool
    ) internal returns (bytes32 poolId) {
        require(token != address(0), "ZERO_TOKEN");
        require(!preparedOf[token].prepared, "ALREADY_PREPARED");

        AuronhoodVaultRegistry.VaultSet memory vaults = registry.getVaults(token);
        require(vaults.liquidityVault != address(0), "NO_LIQUIDITY_VAULT");
        if (amountAuronhood == 0) amountAuronhood = IERC20Minimal(token).balanceOf(vaults.liquidityVault);
        require(amountAuronhood > 0, "NO_LIQUIDITY_AMOUNT");

        IUniswapV4PoolManagerMinimal.PoolKey memory key = poolKeyFor(token);
        poolId = keccak256(abi.encode(key));

        bool initialized = false;
        if (initializePool && sqrtPriceX96 > 0) {
            emit PoolInitializeAttempt(token, poolId, sqrtPriceX96);
            try IUniswapV4PoolManagerMinimal(poolManager).initialize(key, sqrtPriceX96) returns (int24) {
                initialized = true;
            } catch (bytes memory reason) {
                emit PoolInitializeSkipped(token, reason);
            }
        }

        AuronhoodLiquidityVault(vaults.liquidityVault).pullForLiquidity(address(this), amountAuronhood);
        require(IERC20Minimal(token).approve(positionManager, amountAuronhood), "APPROVE_FAILED");
        if (permit2 != address(0)) {
            require(amountAuronhood <= type(uint160).max, "AMOUNT_TOO_BIG");
            require(IERC20Minimal(token).approve(permit2, amountAuronhood), "PERMIT2_TOKEN_APPROVE_FAILED");
            IPermit2Minimal(permit2).approve(token, positionManager, uint160(amountAuronhood), uint48(block.timestamp + 30 days));
        }

        preparedOf[token] = PreparedLiquidity({
            prepared: true,
            poolInitialized: initialized,
            liquidityVault: vaults.liquidityVault,
            token0: key.currency0,
            token1: key.currency1,
            poolId: poolId,
            amountAuronhood: amountAuronhood,
            preparedAt: uint64(block.timestamp),
            sqrtPriceX96: sqrtPriceX96
        });

        emit LiquidityPrepared(token, vaults.liquidityVault, poolId, amountAuronhood, initialized);
    }

    function defaultSingleSidedTicks(address token) public view returns (int24 tickLower, int24 tickUpper) {
        require(token != address(0), "ZERO_TOKEN");
        int24 spacing = tickSpacing;
        require(spacing > 0, "BAD_TICK_SPACING");
        int24 maxTick = int24((int256(887272) / int256(spacing)) * int256(spacing));
        int24 startTick = int24((int256(DEFAULT_START_TICK) / int256(spacing)) * int256(spacing));
        IUniswapV4PoolManagerMinimal.PoolKey memory key = poolKeyFor(token);
        if (token == key.currency0) {
            // Auronhood is token0. Current launch price must be BELOW the range so the position is Auronhood-only.
            tickLower = startTick + spacing;
            tickUpper = maxTick;
        } else {
            // Auronhood is token1. Current launch price must be ABOVE the range so the position is Auronhood-only.
            tickLower = -maxTick;
            tickUpper = startTick - spacing;
        }
        require(tickLower < tickUpper, "BAD_SINGLE_SIDE_RANGE");
    }

    /// @notice One-button Auronhood/WETH activation for the Auron launch flow.
    /// It pulls the Auronhood allocation from Liquidity Lock when needed, initializes the v4 pool when requested,
    /// mints a real Uniswap v4 position through PositionManager, then marks trading active in the registry.
    /// The position NFT is held by this executor so the platform can later expose controlled admin actions.
    function activateSingleSidedLiquidity(
        address token,
        uint256 amountAuronhood,
        uint160 sqrtPriceX96,
        int24 tickLower,
        int24 tickUpper,
        uint256 liquidity
    ) external payable onlyOwnerOrActivator returns (bytes32 poolId, uint256 positionId) {
        require(token != address(0), "ZERO_TOKEN");
        require(liquidity > 0, "ZERO_LIQUIDITY");

        PreparedLiquidity memory prep = preparedOf[token];
        if (!prep.prepared) {
            poolId = _prepareSingleSidedLiquidity(token, amountAuronhood, sqrtPriceX96, true);
            prep = preparedOf[token];
        } else {
            poolId = prep.poolId;
        }

        if (tickLower == 0 && tickUpper == 0) {
            (tickLower, tickUpper) = defaultSingleSidedTicks(token);
        }
        require(tickLower < tickUpper, "BAD_TICKS");
        require(tickLower % tickSpacing == 0 && tickUpper % tickSpacing == 0, "TICK_SPACING");
        require(prep.amountAuronhood > 0, "NO_PREPARED_AMOUNT");
        require(prep.amountAuronhood <= type(uint128).max, "AMOUNT_TOO_BIG");

        IUniswapV4PoolManagerMinimal.PoolKey memory key = poolKeyFor(token);
        require(prep.token0 == key.currency0 && prep.token1 == key.currency1, "POOL_KEY_CHANGED");

        uint128 amount0Max = token == key.currency0 ? uint128(prep.amountAuronhood) : uint128(0);
        uint128 amount1Max = token == key.currency1 ? uint128(prep.amountAuronhood) : uint128(0);
        require(amount0Max > 0 || amount1Max > 0, "TOKEN_NOT_IN_PAIR");

        bytes memory actions = abi.encodePacked(ACTION_MINT_POSITION, ACTION_SETTLE_PAIR);
        bytes[] memory params = new bytes[](2);
        // Official v4 flow: mint an ERC721 liquidity position, then settle token debts via Permit2.
        // The frontend computes liquidity from the single Auronhood-side amount and the one-sided tick range.
        params[0] = abi.encode(key, tickLower, tickUpper, liquidity, amount0Max, amount1Max, address(this), bytes(""));
        params[1] = abi.encode(key.currency0, key.currency1);

        IUniswapV4PositionManagerMinimal posm = IUniswapV4PositionManagerMinimal(positionManager);
        positionId = posm.nextTokenId();
        uint256 deadline = block.timestamp + 20 minutes;
        posm.modifyLiquidities{value: msg.value}(abi.encode(actions, params), deadline);
        require(posm.ownerOf(positionId) == address(this), "POSITION_NOT_MINTED");

        uint256 leftover = IERC20Minimal(token).balanceOf(address(this));
        if (leftover > 0) {
            require(IERC20Minimal(token).transfer(prep.liquidityVault, leftover), "RETURN_DUST_FAILED");
        }

        activationManager.activateLiquidity(token, poolId, positionId);
        emit PositionManagerExecuted(token, poolId, positionId, true);
    }

    function executePositionManagerCalldata(
        address token,
        bytes calldata positionManagerCalldata,
        uint256 positionId,
        bool markActive
    ) external payable onlyOwnerOrActivator returns (bytes memory result) {
        PreparedLiquidity memory prep = preparedOf[token];
        require(prep.prepared, "NOT_PREPARED");
        require(positionManagerCalldata.length >= 4, "EMPTY_CALLDATA");

        (bool ok, bytes memory data) = positionManager.call{value: msg.value}(positionManagerCalldata);
        if (!ok) {
            assembly {
                revert(add(data, 32), mload(data))
            }
        }

        if (markActive) {
            require(positionId != 0, "POSITION_REQUIRED");
            activationManager.activateLiquidity(token, prep.poolId, positionId);
        }

        emit PositionManagerExecuted(token, prep.poolId, positionId, markActive);
        return data;
    }

    function recordActivatedPosition(address token, bytes32 poolId, uint256 positionId) external onlyOwnerOrActivator {
        require(token != address(0), "ZERO_TOKEN");
        if (poolId == bytes32(0)) {
            PreparedLiquidity memory prep = preparedOf[token];
            require(prep.poolId != bytes32(0), "ZERO_POOL");
            poolId = prep.poolId;
        }
        require(positionId != 0, "POSITION_REQUIRED");
        activationManager.activateLiquidity(token, poolId, positionId);
        emit LiquidityActivationRecorded(token, poolId, positionId);
    }

    function rescueToken(address token, address to, uint256 amount) external onlyOwner {
        require(to != address(0), "ZERO_TO");
        require(IERC20Minimal(token).transfer(to, amount), "TRANSFER_FAILED");
    }
}

/// @notice Small admin/ops helper for the liquidity phase.
/// It does NOT create a Uniswap v4 position by itself. The audited v4 position flow
/// can be executed separately, then this manager marks the token liquidity as active
/// in the Auron registry using the resulting poolId/positionId.
contract AuronhoodLiquidityActivationManager is AuronOwnable {
    AuronhoodVaultRegistry public registry;
    mapping(address => bool) public activators;

    event RegistryUpdated(address indexed registry);
    event ActivatorUpdated(address indexed activator, bool allowed);
    event LiquidityActivationRecorded(address indexed token, bytes32 indexed poolId, uint256 positionId, address indexed activator);

    modifier onlyOwnerOrActivator() {
        require(msg.sender == owner || activators[msg.sender], "NOT_ACTIVATOR");
        _;
    }

    constructor(address initialOwner, address registry_) AuronOwnable(initialOwner) {
        require(registry_ != address(0), "ZERO_REGISTRY");
        registry = AuronhoodVaultRegistry(registry_);
        emit RegistryUpdated(registry_);
    }

    function setRegistry(address registry_) external onlyOwner {
        require(registry_ != address(0), "ZERO_REGISTRY");
        registry = AuronhoodVaultRegistry(registry_);
        emit RegistryUpdated(registry_);
    }

    function setActivator(address activator, bool allowed) external onlyOwner {
        require(activator != address(0), "ZERO_ACTIVATOR");
        activators[activator] = allowed;
        emit ActivatorUpdated(activator, allowed);
    }

    function activateLiquidity(address token, bytes32 poolId, uint256 positionId) external onlyOwnerOrActivator {
        require(token != address(0), "ZERO_TOKEN");
        require(poolId != bytes32(0), "ZERO_POOL");
        registry.markLiquidityActive(token, poolId, positionId);
        emit LiquidityActivationRecorded(token, poolId, positionId, msg.sender);
    }
}
