// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IAuronLaunchpadProtected {
    function tokenInitCodeHash(
        string calldata name_,
        string calldata symbol_,
        string calldata imageURI,
        string calldata metadataURI,
        address creator
    ) external view returns (bytes32);

    function predictToken(bytes32 initHash, bytes32 salt) external view returns (address);

    function createOfficialToken(
        string calldata name_,
        string calldata symbol_,
        string calldata imageURI,
        string calldata metadataURI,
        bytes32 salt,
        uint160 sqrtPriceX96,
        int24 tickLower,
        int24 tickUpper,
        address vault,
        address vesting,
        uint256 vaultAmount,
        uint256 vestingAmount
    ) external returns (address token, uint128 liquidity);
}

interface IAuronVaultProtected {
    function fundAirdrop(address distributor) external;
    function transferMultisig(address nextMultisig) external;
}

interface IAuronGovernanceBurnAdmin {
    function transferOracle(address next) external;
}

/// @notice Permissionless entry point for Auron's protected launch path.
/// The existing Launchpad remains the only component that creates the token
/// and locked v4 liquidity. This contract owns that Launchpad and enforces
/// the satellite contracts and allocations for every public creator.
///
/// FLEXIBLE TOKENOMICS (2026-07-08 rewrite):
///   - vaultBps    : share of TOTAL_SUPPLY held by the vault      (MIN..MAX)
///   - vestingBps  : share of TOTAL_SUPPLY for creator vesting     (0..MAX)
///   - airdropBps  : share OF THE VAULT sent to the airdrop        (0..MAX)
///   - burn        : whatever remains in the vault (vaultAmount - airdropAmount)
/// LP receives:  TOTAL_SUPPLY - vaultAmount - vestingAmount.
/// The creator picks these in the UI before launch; nothing is hardcoded.
contract AuronPublicLauncher {
    uint256 public constant TOTAL_SUPPLY = 1_000_000_000 ether;

    // --- Allocation bounds (basis points) ---------------------------------
    uint16 public constant MIN_VAULT_BPS = 1_000;   // 10%  (mirrors Create Token UI: 10/20/40/50)
    uint16 public constant MAX_VAULT_BPS = 5_000;   // 50%
    uint16 public constant MAX_VESTING_BPS = 2_000; // 20% of total supply (UI uses fixed 10%)
    uint16 public constant MAX_AIRDROP_BPS = 2_000; // 20% of the vault (UI uses fixed 10% of vault)

    // --- Vesting schedule (fixed; matches the Create Token UI) -------------
    // 50-day cliff + 15-month linear release.
    uint64 public constant VESTING_CLIFF = 50 days;
    uint64 public constant VESTING_DURATION = 450 days;

    address public immutable launchpad;
    address public owner;

    bytes32 public immutable governanceCreationHash;
    bytes32 public immutable vaultCreationHash;
    bytes32 public immutable vestingCreationHash;
    bytes32 public immutable airdropCreationHash;

    struct LaunchRequest {
        string name;
        string symbol;
        string imageURI;
        string metadataURI;
        bytes32 salt;
        uint160 sqrtPriceX96;
        int24 tickLower;
        int24 tickUpper;
        uint16 vaultBps;    // share of total supply held by the vault
        uint16 vestingBps;  // share of total supply for creator vesting
        uint16 airdropBps;  // share OF THE VAULT allocated to the airdrop
    }

    struct LaunchResult {
        address token;
        address vault;
        address vesting;
        address airdrop;
        address governanceBurn;
    }

    mapping(address => LaunchResult) public launchByToken;
    mapping(address => address) public creatorOf;
    address[] public allTokens;

    event ProtectedTokenLaunched(
        address indexed creator,
        address indexed token,
        address vault,
        address vesting,
        address airdrop,
        address governanceBurn,
        uint16 vaultBps,
        uint16 vestingBps,
        uint16 airdropBps,
        uint256 liquidityAllocation
    );
    event OwnershipTransferred(address indexed previousOwner, address indexed nextOwner);

    error Unauthorized();
    error InvalidAddress();
    error InvalidAllocation();
    error InvalidCreationCode();
    error DeploymentFailed();
    error PredictedTokenMismatch();

    constructor(
        address launchpad_,
        bytes32 governanceCreationHash_,
        bytes32 vaultCreationHash_,
        bytes32 vestingCreationHash_,
        bytes32 airdropCreationHash_
    ) {
        if (launchpad_ == address(0)) revert InvalidAddress();
        launchpad = launchpad_;
        owner = msg.sender;
        governanceCreationHash = governanceCreationHash_;
        vaultCreationHash = vaultCreationHash_;
        vestingCreationHash = vestingCreationHash_;
        airdropCreationHash = airdropCreationHash_;
    }

    function tokensCount() external view returns (uint256) {
        return allTokens.length;
    }

    function transferOwnership(address nextOwner) external {
        if (msg.sender != owner) revert Unauthorized();
        if (nextOwner == address(0)) revert InvalidAddress();
        emit OwnershipTransferred(owner, nextOwner);
        owner = nextOwner;
    }

    /// @dev Creation code is supplied as calldata to keep this contract small.
    /// Immutable hashes prevent callers from substituting altered satellites.
    function launch(
        LaunchRequest calldata request,
        bytes calldata governanceCreationCode,
        bytes calldata vaultCreationCode,
        bytes calldata vestingCreationCode,
        bytes calldata airdropCreationCode
    ) external returns (LaunchResult memory result) {
        // --- Validate allocations ----------------------------------------
        if (request.vaultBps < MIN_VAULT_BPS || request.vaultBps > MAX_VAULT_BPS) revert InvalidAllocation();
        if (request.vestingBps > MAX_VESTING_BPS) revert InvalidAllocation();
        if (request.airdropBps > MAX_AIRDROP_BPS) revert InvalidAllocation();
        if (uint256(request.vaultBps) + request.vestingBps >= 10_000) revert InvalidAllocation();

        if (
            keccak256(governanceCreationCode) != governanceCreationHash ||
            keccak256(vaultCreationCode) != vaultCreationHash ||
            keccak256(vestingCreationCode) != vestingCreationHash ||
            keccak256(airdropCreationCode) != airdropCreationHash
        ) revert InvalidCreationCode();

        IAuronLaunchpadProtected lp = IAuronLaunchpadProtected(launchpad);
        bytes32 initHash = lp.tokenInitCodeHash(
            request.name, request.symbol, request.imageURI, request.metadataURI, address(this)
        );
        address predictedToken = lp.predictToken(initHash, request.salt);

        // --- Compute allocations -----------------------------------------
        uint256 vaultAmount = TOTAL_SUPPLY * request.vaultBps / 10_000;
        uint256 vestingAmount = TOTAL_SUPPLY * request.vestingBps / 10_000;
        uint256 airdropAmount = vaultAmount * request.airdropBps / 10_000; // % OF the vault

        // --- Deploy satellites (hash-checked creation code) --------------
        address governanceBurn = _deploy(
            bytes.concat(governanceCreationCode, abi.encode(predictedToken))
        );
        address vault = _deploy(
            bytes.concat(
                vaultCreationCode,
                abi.encode(predictedToken, governanceBurn, address(this), airdropAmount)
            )
        );
        address vesting = _deploy(
            bytes.concat(
                vestingCreationCode,
                abi.encode(predictedToken, msg.sender, VESTING_CLIFF, VESTING_DURATION)
            )
        );
        address airdrop = _deploy(
            bytes.concat(airdropCreationCode, abi.encode(predictedToken, msg.sender))
        );

        // --- Create token + locked liquidity via the Launchpad -----------
        (address token,) = lp.createOfficialToken(
            request.name,
            request.symbol,
            request.imageURI,
            request.metadataURI,
            request.salt,
            request.sqrtPriceX96,
            request.tickLower,
            request.tickUpper,
            vault,
            vesting,
            vaultAmount,
            vestingAmount
        );
        if (token != predictedToken) revert PredictedTokenMismatch();

        // Airdrop allocation is funded exactly once by AuronVault. Remaining
        // vault balance follows its programmed governance burn epochs.
        IAuronVaultProtected(vault).fundAirdrop(airdrop);
        IAuronVaultProtected(vault).transferMultisig(msg.sender);
        // Hand burn-rate governance oracle to the creator/multisig.
        IAuronGovernanceBurnAdmin(governanceBurn).transferOracle(msg.sender);

        result = LaunchResult(token, vault, vesting, airdrop, governanceBurn);
        launchByToken[token] = result;
        creatorOf[token] = msg.sender;
        allTokens.push(token);
        emit ProtectedTokenLaunched(
            msg.sender,
            token,
            vault,
            vesting,
            airdrop,
            governanceBurn,
            request.vaultBps,
            request.vestingBps,
            request.airdropBps,
            TOTAL_SUPPLY - vaultAmount - vestingAmount
        );
    }

    /// @notice Allows the platform multisig to perform Launchpad owner-only
    /// maintenance after ownership is transferred to this contract.
    function executeLaunchpadAdmin(bytes calldata data) external returns (bytes memory result) {
        if (msg.sender != owner) revert Unauthorized();
        (bool ok, bytes memory out) = launchpad.call(data);
        if (!ok) assembly ("memory-safe") {
            revert(add(out, 32), mload(out))
        }
        return out;
    }

    function _deploy(bytes memory initCode) private returns (address deployed) {
        assembly ("memory-safe") {
            deployed := create(0, add(initCode, 32), mload(initCode))
        }
        if (deployed == address(0)) revert DeploymentFailed();
    }
}
