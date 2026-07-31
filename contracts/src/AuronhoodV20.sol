// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

library AuronMerkleProof {
    function verify(bytes32[] calldata proof, bytes32 root, bytes32 leaf) internal pure returns (bool) {
        return processProof(proof, leaf) == root;
    }

    function processProof(bytes32[] calldata proof, bytes32 leaf) internal pure returns (bytes32 computedHash) {
        computedHash = leaf;
        for (uint256 i; i < proof.length; i++) {
            bytes32 proofElement = proof[i];
            if (computedHash <= proofElement) {
                computedHash = keccak256(abi.encodePacked(computedHash, proofElement));
            } else {
                computedHash = keccak256(abi.encodePacked(proofElement, computedHash));
            }
        }
    }
}

interface IERC20Minimal {
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

contract AuronOwnable {
    address public owner;
    address public pendingOwner;

    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() { require(msg.sender == owner, "NOT_OWNER"); _; }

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
}

interface IAuronhoodVaultRegistryV20 {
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

    function registerToken(address token, address creator) external;
    function setVaults(address token, VaultSet calldata vaults) external;
    function getVaults(address token) external view returns (VaultSet memory);
    function setAllocation(address token, AllocationPlan calldata plan) external;
    function setAirdropSchedule(address token, uint64 startsAt, uint32 epochLength, uint16 epochCount, bool active) external;
    function setBurnSchedule(
        address token, uint64 launchTime, uint32 epochLength, uint16 firstBurnBps,
        uint16 minVoteBps, uint16 maxVoteBps, uint16 scheduledBurnBps, bool active
    ) external;
    function reserveSingleSidedLiquidity(
        address token, address quoteToken, address poolManager, address positionManager,
        address hook, uint24 fee, int24 tickSpacing
    ) external;
    function isAuronhood(address token) external view returns (bool);
    function liquidityOf(address token) external view returns (
        bool active, address quoteToken, address poolManager, address positionManager,
        address hook, bytes32 poolId, uint256 positionId, uint24 fee,
        int24 tickSpacing, uint64 activatedAt
    );
}

interface IAuronhoodFactoryV20 {
    function createAuronhood(uint8 variant, bytes32 salt, bytes calldata params, bytes[] calldata initCalls)
        external
        payable
        returns (address token);
    function getAuronhoodAddress(uint8 variant, address sender, bytes32 salt) external view returns (address token);
}

interface IAuronhoodTokenV20 {
    function mint(address to, uint256 amount) external;
    function burn(uint256 amount) external;
    function totalSupply() external view returns (uint256);
    function renounceRole(bytes32 role, address account) external;
    function renounceLastAdmin() external;
}

interface IAuronCreatorFeeHookV20 {
    function configureToken(address token, address receiver, uint16 feeBps) external;
    function creatorConfig(address token) external view returns (address receiver, uint16 feeBps, bool configured);
}

interface IAuronLiquidityExecutorV20 {
    function poolManager() external view returns (address);
    function positionManager() external view returns (address);
    function quoteToken() external view returns (address);
    function hook() external view returns (address);
    function fee() external view returns (uint24);
    function tickSpacing() external view returns (int24);
    function activateSingleSidedLiquidity(
        address token,
        uint256 amountAuronhood,
        uint160 sqrtPriceX96,
        int24 tickLower,
        int24 tickUpper,
        uint256 liquidity
    ) external payable returns (bytes32 poolId, uint256 positionId);
}

interface IAuronNFTBondingCollectionV20 {
    function owner() external view returns (address);
    function graduationReady() external view returns (bool);
    function graduated() external view returns (bool);
    function recordAuronhoodGraduation(
        address token,
        address liquidityVault,
        address vestingVault,
        address airdropVault,
        address burnVault
    ) external;
}

/// @notice V20 liquidity vault. The creator is deliberately not an owner.
/// Only the configured liquidity executor can pull the allocation, one time,
/// and it must pull it to itself for position creation.
contract AuronhoodLiquidityVaultV20 {
    IERC20Minimal public immutable token;
    address public immutable liquidityManager;
    bool public activated;

    event LiquidityPulled(address indexed manager, uint256 amount);

    constructor(address token_, address liquidityManager_) {
        require(token_ != address(0), "ZERO_TOKEN");
        require(liquidityManager_ != address(0), "ZERO_MANAGER");
        token = IERC20Minimal(token_);
        liquidityManager = liquidityManager_;
    }

    function pullForLiquidity(address to, uint256 amount) external {
        require(msg.sender == liquidityManager, "NOT_MANAGER");
        require(to == liquidityManager, "BAD_RECEIVER");
        require(!activated, "ALREADY_ACTIVATED");
        require(amount > 0 && amount == token.balanceOf(address(this)), "MUST_PULL_FULL_BALANCE");
        activated = true;
        require(token.transfer(to, amount), "TRANSFER_FAILED");
        emit LiquidityPulled(msg.sender, amount);
    }
}

/// @notice V20 airdrop vault. Epoch publication belongs to the platform publisher,
/// never to the token creator. Claims are cumulative.
contract AuronhoodAirdropVaultV20 {
    using AuronMerkleProof for bytes32[];

    IERC20Minimal public immutable token;
    address public immutable claimsPublisher;
    uint64 public immutable claimsStart;
    uint32 public immutable epochLength;
    uint16 public immutable epochCount;

    bytes32 public claimRoot;
    string public claimsURI;
    bool public claimsOpen;
    uint8 public currentEpoch;
    mapping(uint8 => bytes32) public epochRoots;
    mapping(uint8 => string) public epochURIs;
    mapping(address => uint256) private _claimed;

    event ClaimEpochRootUpdated(uint8 indexed epoch, bytes32 indexed root, string claimsURI);
    event ClaimsOpenUpdated(bool open);
    event Claimed(uint256 indexed index, address indexed account, uint256 amount);

    constructor(address token_, address publisher_, uint64 start_, uint32 epochLength_, uint16 epochCount_) {
        require(token_ != address(0), "ZERO_TOKEN");
        require(publisher_ != address(0), "ZERO_PUBLISHER");
        require(epochLength_ > 0 && epochCount_ > 0, "BAD_SCHEDULE");
        token = IERC20Minimal(token_);
        claimsPublisher = publisher_;
        claimsStart = start_;
        epochLength = epochLength_;
        epochCount = epochCount_;
    }

    modifier onlyPublisher() {
        require(msg.sender == claimsPublisher, "NOT_PUBLISHER");
        _;
    }

    function setEpochClaimRoot(uint8 epoch, bytes32 root, string calldata uri) external onlyPublisher {
        require(epoch > 0 && epoch <= epochCount, "BAD_EPOCH");
        require(epoch <= currentClaimEpoch(), "EPOCH_NOT_READY");
        require(epoch == currentEpoch + 1, "EPOCH_NOT_SEQUENTIAL");
        require(root != bytes32(0), "ZERO_ROOT");
        epochRoots[epoch] = root;
        epochURIs[epoch] = uri;
        if (epoch >= currentEpoch) {
            currentEpoch = epoch;
            claimRoot = root;
            claimsURI = uri;
        }
        claimsOpen = true;
        emit ClaimEpochRootUpdated(epoch, root, uri);
        emit ClaimsOpenUpdated(true);
    }

    function setClaimsOpen(bool open) external onlyPublisher {
        claimsOpen = open;
        emit ClaimsOpenUpdated(open);
    }

    function currentClaimEpoch() public view returns (uint8) {
        if (block.timestamp < claimsStart) return 0;
        uint256 epoch = ((block.timestamp - claimsStart) / epochLength) + 1;
        if (epoch > epochCount) epoch = epochCount;
        return uint8(epoch);
    }

    function merkleRoot() external view returns (bytes32) {
        return claimRoot;
    }

    function claimed(address account) external view returns (uint256) {
        return _claimed[account];
    }

    function claimable(address account, uint256 cumulativeAmount) external view returns (uint256) {
        if (!claimsOpen || block.timestamp < claimsStart || _claimed[account] >= cumulativeAmount) return 0;
        return cumulativeAmount - _claimed[account];
    }

    function claimIndexed(uint256 index, address account, uint256 cumulativeAmount, bytes32[] calldata proof) external {
        require(account == msg.sender, "NOT_ACCOUNT");
        _claim(index, account, cumulativeAmount, keccak256(abi.encodePacked(index, account, cumulativeAmount)), proof);
    }

    function claim(address account, uint256 cumulativeAmount, bytes32[] calldata proof) external {
        require(account == msg.sender, "NOT_ACCOUNT");
        _claim(type(uint256).max, account, cumulativeAmount, keccak256(abi.encodePacked(account, cumulativeAmount)), proof);
    }

    function _claim(
        uint256 index,
        address account,
        uint256 cumulativeAmount,
        bytes32 leaf,
        bytes32[] calldata proof
    ) internal {
        require(claimsOpen, "CLAIMS_CLOSED");
        require(block.timestamp >= claimsStart, "CLAIMS_NOT_STARTED");
        require(claimRoot != bytes32(0), "ROOT_NOT_SET");
        require(_claimed[account] < cumulativeAmount, "ALREADY_CLAIMED");
        require(proof.verify(claimRoot, leaf), "INVALID_CLAIM");
        uint256 payout = cumulativeAmount - _claimed[account];
        _claimed[account] = cumulativeAmount;
        require(token.transfer(account, payout), "TRANSFER_FAILED");
        emit Claimed(index, account, payout);
    }
}

/// @notice V20 burn vault. Schedule is immutable after deployment and anyone can execute it.
contract AuronhoodBurnVaultV20 {
    IERC20Minimal public immutable token;
    uint64 public immutable launchTime;
    uint32 public immutable epochLength;
    uint16 public immutable firstBurnBps;
    uint16 public immutable scheduledBurnBps;
    uint16 public constant finalEpoch = 10;

    uint32 public executedEpochs;
    uint256 public initialBurnVault;
    uint256 public totalBurned;

    event ScheduledBurnExecuted(uint32 indexed epoch, uint256 amount, uint16 appliedBps, uint256 remainingBurnVault);

    constructor(
        address token_,
        uint64 launchTime_,
        uint32 epochLength_,
        uint16 firstBurnBps_,
        uint16 scheduledBurnBps_
    ) {
        require(token_ != address(0), "ZERO_TOKEN");
        require(launchTime_ > 0, "ZERO_LAUNCH_TIME");
        require(epochLength_ > 0, "BAD_EPOCH_LENGTH");
        require(firstBurnBps_ <= 10_000 && scheduledBurnBps_ <= 10_000, "BAD_BPS");
        token = IERC20Minimal(token_);
        launchTime = launchTime_;
        epochLength = epochLength_;
        firstBurnBps = firstBurnBps_;
        scheduledBurnBps = scheduledBurnBps_;
    }

    function startsAt() external view returns (uint64) { return launchTime; }
    function minVoteBps() external view returns (uint16) { return scheduledBurnBps; }
    function maxVoteBps() external view returns (uint16) { return scheduledBurnBps; }
    function defaultVoteBps() external view returns (uint16) { return scheduledBurnBps; }
    function remainingBurnVault() public view returns (uint256) { return token.balanceOf(address(this)); }

    function dueTimestamp(uint32 epoch) public view returns (uint256) {
        if (epoch == 0) return 0;
        if (epoch == 1) return uint256(launchTime) + 24 hours;
        if (epoch >= finalEpoch) return uint256(launchTime) + 100 days;
        return uint256(launchTime) + (uint256(epoch) * uint256(epochLength));
    }

    function currentBurnEpoch() public view returns (uint32) {
        for (uint32 epoch = finalEpoch; epoch >= 1; epoch--) {
            if (block.timestamp >= dueTimestamp(epoch)) return epoch;
            if (epoch == 1) break;
        }
        return 0;
    }

    function nextBurnEpoch() public view returns (uint32) {
        return executedEpochs >= finalEpoch ? 0 : executedEpochs + 1;
    }

    function nextBurnAt() public view returns (uint256) {
        return dueTimestamp(nextBurnEpoch());
    }

    function nextBurnAmount(uint16) public view returns (uint256 amount, uint16 appliedBps) {
        uint32 epoch = nextBurnEpoch();
        uint256 remaining = remainingBurnVault();
        if (epoch == 0 || remaining == 0) return (0, 0);
        if (epoch == 1) {
            uint256 base = initialBurnVault == 0 ? remaining : initialBurnVault;
            appliedBps = firstBurnBps;
            amount = (base * appliedBps) / 10_000;
            if (amount > remaining) amount = remaining;
        } else if (epoch >= finalEpoch) {
            appliedBps = 10_000;
            amount = remaining;
        } else {
            appliedBps = scheduledBurnBps;
            amount = (remaining * appliedBps) / 10_000;
        }
    }

    function executeScheduledBurn() public returns (uint256 amount) {
        uint32 epoch = nextBurnEpoch();
        require(epoch > 0, "BURN_COMPLETE");
        require(block.timestamp >= dueTimestamp(epoch), "EPOCH_NOT_READY");
        if (initialBurnVault == 0) initialBurnVault = remainingBurnVault();
        uint16 appliedBps;
        (amount, appliedBps) = nextBurnAmount(0);
        require(amount > 0, "NOTHING_TO_BURN");
        executedEpochs = epoch;
        totalBurned += amount;
        IAuronhoodTokenV20(address(token)).burn(amount);
        emit ScheduledBurnExecuted(epoch, amount, appliedBps, remainingBurnVault());
    }

    function releaseForBurn(uint16, address) external returns (uint256 amount) {
        return executeScheduledBurn();
    }
}

contract AuronhoodVestingVaultV20 {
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
        uint64 start_,
        uint64 cliff_,
        uint64 duration_,
        uint256 totalAllocation_
    ) {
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

/// @notice Strict deterministic V20 factory. Registry failures revert the whole launch.
contract AuronhoodVaultFactoryV20 is AuronOwnable {
    IAuronhoodVaultRegistryV20 public immutable registry;
    mapping(address => bool) public operators;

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

    event OperatorUpdated(address indexed operator, bool allowed);
    event VaultSetCreated(
        address indexed token,
        address indexed creator,
        address liquidityVault,
        address airdropVault,
        address vestingVault,
        address burnVault
    );

    constructor(address initialOwner, address registry_) AuronOwnable(initialOwner) {
        require(registry_ != address(0), "ZERO_REGISTRY");
        registry = IAuronhoodVaultRegistryV20(registry_);
    }

    modifier onlyOperator() {
        require(msg.sender == owner || operators[msg.sender], "NOT_OPERATOR");
        _;
    }

    function setOperator(address operator, bool allowed) external onlyOwner {
        require(operator != address(0), "ZERO_OPERATOR");
        operators[operator] = allowed;
        emit OperatorUpdated(operator, allowed);
    }

    function _salt(address token, bytes1 kind) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("AURON_V20_VAULT", token, kind));
    }

    function _compute(bytes32 salt, bytes32 initCodeHash) internal view returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, initCodeHash)))));
    }

    function predictFourVaults(CreateVaultsInput calldata input)
        external
        view
        returns (IAuronhoodVaultRegistryV20.VaultSet memory vaultSet)
    {
        vaultSet = _predict(input);
    }

    function _predict(CreateVaultsInput calldata input)
        internal
        view
        returns (IAuronhoodVaultRegistryV20.VaultSet memory vaultSet)
    {
        vaultSet.liquidityVault = _compute(
            _salt(input.token, 0x01),
            keccak256(abi.encodePacked(type(AuronhoodLiquidityVaultV20).creationCode, abi.encode(input.token, input.liquidityManager)))
        );
        vaultSet.airdropVault = _compute(
            _salt(input.token, 0x02),
            keccak256(abi.encodePacked(type(AuronhoodAirdropVaultV20).creationCode, abi.encode(
                input.token,
                input.airdropPublisher,
                input.airdropStartsAt,
                input.airdropEpochLength,
                input.airdropEpochCount
            )))
        );
        vaultSet.vestingVault = _compute(
            _salt(input.token, 0x03),
            keccak256(abi.encodePacked(type(AuronhoodVestingVaultV20).creationCode, abi.encode(
                input.token,
                input.creator,
                input.vestingStart,
                input.vestingCliff,
                input.vestingDuration,
                input.vestingAmount
            )))
        );
        vaultSet.burnVault = _compute(
            _salt(input.token, 0x04),
            keccak256(abi.encodePacked(type(AuronhoodBurnVaultV20).creationCode, abi.encode(
                input.token,
                input.burnStartsAt,
                input.burnEpochLength,
                input.firstBurnBps,
                input.defaultVoteBps
            )))
        );
    }

    function createFourVaults(CreateVaultsInput calldata input)
        external
        onlyOperator
        returns (IAuronhoodVaultRegistryV20.VaultSet memory vaultSet)
    {
        _validate(input);
        IAuronhoodVaultRegistryV20.VaultSet memory existing = registry.getVaults(input.token);
        require(existing.liquidityVault == address(0), "VAULTS_ALREADY_EXIST");

        AuronhoodLiquidityVaultV20 liquidityVault = new AuronhoodLiquidityVaultV20{salt: _salt(input.token, 0x01)}(
            input.token,
            input.liquidityManager
        );
        AuronhoodAirdropVaultV20 airdropVault = new AuronhoodAirdropVaultV20{salt: _salt(input.token, 0x02)}(
            input.token,
            input.airdropPublisher,
            input.airdropStartsAt,
            input.airdropEpochLength,
            input.airdropEpochCount
        );
        AuronhoodVestingVaultV20 vestingVault = new AuronhoodVestingVaultV20{salt: _salt(input.token, 0x03)}(
            input.token,
            input.creator,
            input.vestingStart,
            input.vestingCliff,
            input.vestingDuration,
            input.vestingAmount
        );
        AuronhoodBurnVaultV20 burnVault = new AuronhoodBurnVaultV20{salt: _salt(input.token, 0x04)}(
            input.token,
            input.burnStartsAt,
            input.burnEpochLength,
            input.firstBurnBps,
            input.defaultVoteBps
        );

        vaultSet = IAuronhoodVaultRegistryV20.VaultSet({
            liquidityVault: address(liquidityVault),
            airdropVault: address(airdropVault),
            vestingVault: address(vestingVault),
            burnVault: address(burnVault)
        });

        registry.registerToken(input.token, input.creator);
        registry.setVaults(input.token, vaultSet);
        registry.setAllocation(input.token, IAuronhoodVaultRegistryV20.AllocationPlan({
            liquidityBps: input.liquidityBps,
            airdropBps: input.airdropBps,
            vestingBps: input.vestingBps,
            burnBps: input.burnBps,
            vaultBps: input.vaultBps,
            airdropEnabled: input.airdropEnabled,
            treasuryEnabled: false
        }));
        registry.setAirdropSchedule(
            input.token,
            input.airdropStartsAt,
            input.airdropEpochLength,
            input.airdropEpochCount,
            input.airdropEnabled
        );
        registry.setBurnSchedule(
            input.token,
            input.burnStartsAt,
            input.burnEpochLength,
            input.firstBurnBps,
            input.minVoteBps,
            input.maxVoteBps,
            input.defaultVoteBps,
            true
        );
        registry.reserveSingleSidedLiquidity(
            input.token,
            input.quoteToken,
            input.poolManager,
            input.positionManager,
            input.hook,
            input.fee,
            input.tickSpacing
        );

        IAuronhoodVaultRegistryV20.VaultSet memory recorded = registry.getVaults(input.token);
        require(recorded.liquidityVault == vaultSet.liquidityVault, "REGISTRY_LIQUIDITY_MISMATCH");
        require(recorded.airdropVault == vaultSet.airdropVault, "REGISTRY_AIRDROP_MISMATCH");
        require(recorded.vestingVault == vaultSet.vestingVault, "REGISTRY_VESTING_MISMATCH");
        require(recorded.burnVault == vaultSet.burnVault, "REGISTRY_BURN_MISMATCH");

        emit VaultSetCreated(
            input.token,
            input.creator,
            vaultSet.liquidityVault,
            vaultSet.airdropVault,
            vaultSet.vestingVault,
            vaultSet.burnVault
        );
    }

    function _validate(CreateVaultsInput calldata input) internal pure {
        require(input.token != address(0) && input.creator != address(0), "ZERO_ADDRESS");
        require(input.liquidityManager != address(0), "ZERO_LIQUIDITY_MANAGER");
        require(input.airdropPublisher != address(0), "ZERO_AIRDROP_PUBLISHER");
        require(input.quoteToken != address(0) && input.poolManager != address(0) && input.positionManager != address(0), "BAD_POOL_CONFIG");
        require(input.hook != address(0), "ZERO_HOOK");
        require(input.tickSpacing > 0 && input.fee > 0, "BAD_POOL_PARAMS");
        require(input.vestingDuration > 0 && input.vestingCliff <= input.vestingDuration, "BAD_VESTING");
        require(input.airdropEpochLength > 0 && input.airdropEpochCount == 10, "BAD_AIRDROP_SCHEDULE");
        require(input.burnEpochLength > 0, "BAD_BURN_SCHEDULE");
        require(uint256(input.airdropBps) + uint256(input.burnBps) == uint256(input.vaultBps), "VAULT_MISMATCH");
        require(uint256(input.liquidityBps) + input.airdropBps + input.vestingBps + input.burnBps == 10_000, "BPS_MISMATCH");
    }
}

abstract contract AuronhoodAtomicBaseV20 is AuronOwnable {
    bytes32 internal constant DEFAULT_ADMIN_ROLE = bytes32(0);
    bytes32 internal constant MINT_ROLE = keccak256("MINT_ROLE");
    bytes32 internal constant BURN_ROLE = keccak256("BURN_ROLE");
    bytes32 internal constant METADATA_ROLE = keccak256("METADATA_ROLE");
    bytes4 internal constant UPDATE_CONTRACT_URI_SELECTOR = bytes4(keccak256("updateContractURI(string)"));
    bytes4 internal constant UPDATE_EXTRA_METADATA_SELECTOR = bytes4(keccak256("updateExtraMetadata(string,string)"));

    struct AssetParamsV1 {
        uint8 version;
        string name;
        string symbol;
        address initialAdmin;
        uint8 decimals;
    }
    uint16 internal constant MIN_CREATOR_FEE_BPS = 150;
    uint16 internal constant MAX_CREATOR_FEE_BPS = 500;

    IAuronhoodFactoryV20 public immutable auronhoodFactory;
    AuronhoodVaultFactoryV20 public immutable vaultFactory;
    IAuronhoodVaultRegistryV20 public immutable registry;
    IAuronCreatorFeeHookV20 public immutable creatorFeeHook;
    IAuronLiquidityExecutorV20 public immutable liquidityExecutor;
    address public immutable airdropPublisher;

    uint256 private _locked;

    modifier nonReentrant() {
        require(_locked == 0, "REENTRANT");
        _locked = 1;
        _;
        _locked = 0;
    }

    constructor(
        address initialOwner,
        address auronhoodFactory_,
        address vaultFactory_,
        address registry_,
        address creatorFeeHook_,
        address liquidityExecutor_,
        address airdropPublisher_
    ) AuronOwnable(initialOwner) {
        require(
            auronhoodFactory_ != address(0) && vaultFactory_ != address(0) && registry_ != address(0)
                && creatorFeeHook_ != address(0) && liquidityExecutor_ != address(0)
                && airdropPublisher_ != address(0),
            "ZERO_INFRA"
        );
        auronhoodFactory = IAuronhoodFactoryV20(auronhoodFactory_);
        vaultFactory = AuronhoodVaultFactoryV20(vaultFactory_);
        registry = IAuronhoodVaultRegistryV20(registry_);
        creatorFeeHook = IAuronCreatorFeeHookV20(creatorFeeHook_);
        liquidityExecutor = IAuronLiquidityExecutorV20(liquidityExecutor_);
        airdropPublisher = airdropPublisher_;
    }

    function _selector(bytes calldata data) internal pure returns (bytes4 selector) {
        require(data.length >= 4, "BAD_INIT_CALL");
        assembly { selector := calldataload(data.offset) }
    }

    function _validateAssetParams(bytes calldata encoded) internal view returns (uint8 decimals) {
        AssetParamsV1 memory asset = abi.decode(encoded, (AssetParamsV1));
        require(asset.version == 1, "BAD_ASSET_VERSION");
        require(bytes(asset.name).length > 0 && bytes(asset.name).length <= 120, "BAD_ASSET_NAME");
        require(bytes(asset.symbol).length > 0 && bytes(asset.symbol).length <= 24, "BAD_ASSET_SYMBOL");
        require(asset.initialAdmin == address(this), "ADMIN_MUST_BE_ORCHESTRATOR");
        require(asset.decimals >= 6 && asset.decimals <= 18, "BAD_DECIMALS");
        return asset.decimals;
    }

    function _withRequiredRoles(
        bytes[] calldata supplied,
        address predictedBurnVault,
        address creator,
        uint256 totalSupply
    ) internal view returns (bytes[] memory calls) {
        // User-controlled initialization is metadata-only. Role and supply changes
        // are built by this contract so a creator cannot retain an unlimited minter.
        for (uint256 i; i < supplied.length; i++) {
            bytes4 selector = _selector(supplied[i]);
            require(
                selector == UPDATE_CONTRACT_URI_SELECTOR || selector == UPDATE_EXTRA_METADATA_SELECTOR,
                "UNSAFE_INIT_CALL"
            );
        }
        calls = new bytes[](supplied.length + 4);
        for (uint256 i; i < supplied.length; i++) calls[i] = supplied[i];
        calls[supplied.length] = abi.encodeWithSignature("updateSupplyCap(uint256)", totalSupply);
        calls[supplied.length + 1] = abi.encodeWithSignature("grantRole(bytes32,address)", MINT_ROLE, address(this));
        calls[supplied.length + 2] = abi.encodeWithSignature("grantRole(bytes32,address)", BURN_ROLE, predictedBurnVault);
        calls[supplied.length + 3] = abi.encodeWithSignature("grantRole(bytes32,address)", METADATA_ROLE, creator);
    }

    function _validateFee(uint16 feeBps) internal pure {
        require(feeBps >= MIN_CREATOR_FEE_BPS && feeBps <= MAX_CREATOR_FEE_BPS, "BAD_CREATOR_FEE");
    }

    function _validateAmounts(AuronhoodVaultFactoryV20.CreateVaultsInput calldata input) internal pure returns (uint256 total) {
        total = input.liquidityAmount + input.airdropAmount + input.vestingAmount + input.burnAmount;
        require(total > 0, "ZERO_SUPPLY");
        require(input.liquidityAmount == (total * input.liquidityBps) / 10_000, "BAD_LIQUIDITY_AMOUNT");
        require(input.airdropAmount == (total * input.airdropBps) / 10_000, "BAD_AIRDROP_AMOUNT");
        require(input.vestingAmount == (total * input.vestingBps) / 10_000, "BAD_VESTING_AMOUNT");
        require(input.burnAmount == total - input.liquidityAmount - input.airdropAmount - input.vestingAmount, "BAD_BURN_AMOUNT");
    }

    function _validateOneBillionSupply(uint256 total, uint8 decimals) internal pure {
        require(total == 1_000_000_000 * (10 ** uint256(decimals)), "SUPPLY_MUST_BE_ONE_BILLION");
    }

    function _lockSchedule(AuronhoodVaultFactoryV20.CreateVaultsInput memory input)
        internal
        view
        returns (AuronhoodVaultFactoryV20.CreateVaultsInput memory)
    {
        input.vestingStart = uint64(block.timestamp);
        input.airdropStartsAt = uint64(block.timestamp + 24 hours);
        input.burnStartsAt = uint64(block.timestamp);
        input.airdropPublisher = airdropPublisher;
        return input;
    }

    function _validatePoolConfig(AuronhoodVaultFactoryV20.CreateVaultsInput calldata input) internal view {
        require(input.liquidityManager == address(liquidityExecutor), "BAD_LIQUIDITY_MANAGER");
        require(input.airdropPublisher == airdropPublisher, "BAD_AIRDROP_PUBLISHER");
        require(input.poolManager == liquidityExecutor.poolManager(), "BAD_POOL_MANAGER");
        require(input.positionManager == liquidityExecutor.positionManager(), "BAD_POSITION_MANAGER");
        require(input.quoteToken == liquidityExecutor.quoteToken(), "BAD_QUOTE_TOKEN");
        require(input.hook == liquidityExecutor.hook(), "BAD_EXECUTOR_HOOK");
        require(input.hook == address(creatorFeeHook), "BAD_CREATOR_FEE_HOOK");
        require(input.fee == liquidityExecutor.fee(), "BAD_POOL_FEE");
        require(input.tickSpacing == liquidityExecutor.tickSpacing(), "BAD_TICK_SPACING");
    }

    /// Existing hook allows first configuration by receiver. The two calls below
    /// temporarily use this orchestrator as receiver and immediately hand it to creator,
    /// keeping the whole operation atomic without a manual second signature.
    function _configureCreatorFee(address token, address creator, uint16 feeBps) internal {
        creatorFeeHook.configureToken(token, address(this), feeBps);
        creatorFeeHook.configureToken(token, creator, feeBps);
        (address receiver, uint16 configuredFee, bool configured) = creatorFeeHook.creatorConfig(token);
        require(configured && receiver == creator && configuredFee == feeBps, "FEE_CONFIG_FAILED");
    }

    function _mintAllocations(
        address token,
        IAuronhoodVaultRegistryV20.VaultSet memory vaults,
        AuronhoodVaultFactoryV20.CreateVaultsInput calldata input,
        uint256 expectedSupply
    ) internal {
        IAuronhoodTokenV20 auronhood = IAuronhoodTokenV20(token);
        auronhood.mint(vaults.liquidityVault, input.liquidityAmount);
        auronhood.mint(vaults.airdropVault, input.airdropAmount);
        auronhood.mint(vaults.vestingVault, input.vestingAmount);
        auronhood.mint(vaults.burnVault, input.burnAmount);
        require(auronhood.totalSupply() == expectedSupply, "SUPPLY_MISMATCH");
    }

    function _verifyRegistry(
        address token,
        IAuronhoodVaultRegistryV20.VaultSet memory vaults,
        bytes32 poolId,
        uint256 positionId
    ) internal view {
        require(registry.isAuronhood(token), "TOKEN_NOT_REGISTERED");
        IAuronhoodVaultRegistryV20.VaultSet memory recorded = registry.getVaults(token);
        require(recorded.liquidityVault == vaults.liquidityVault, "BAD_REGISTERED_LIQUIDITY");
        require(recorded.airdropVault == vaults.airdropVault, "BAD_REGISTERED_AIRDROP");
        require(recorded.vestingVault == vaults.vestingVault, "BAD_REGISTERED_VESTING");
        require(recorded.burnVault == vaults.burnVault, "BAD_REGISTERED_BURN");
        (
            bool active,,,,, bytes32 registeredPoolId, uint256 registeredPositionId,,,
        ) = registry.liquidityOf(token);
        require(active, "TRADING_NOT_ACTIVE");
        require(registeredPoolId == poolId && registeredPositionId == positionId, "LIQUIDITY_STATE_MISMATCH");
    }

    function _activate(
        address token,
        uint256 amountAuronhood,
        uint160 sqrtPriceX96,
        int24 tickLower,
        int24 tickUpper,
        uint256 liquidity,
        uint256 value
    ) internal returns (bytes32 poolId, uint256 positionId) {
        require(liquidity > 0 && amountAuronhood > 0 && sqrtPriceX96 > 0, "BAD_LIQUIDITY_INPUT");
        return liquidityExecutor.activateSingleSidedLiquidity{value: value}(
            token,
            amountAuronhood,
            sqrtPriceX96,
            tickLower,
            tickUpper,
            liquidity
        );
    }
}

contract AuronhoodLaunchOrchestratorV20 is AuronhoodAtomicBaseV20 {
    struct LaunchInput {
        uint8 variant;
        bytes32 salt;
        bytes params;
        bytes[] initCalls;
        AuronhoodVaultFactoryV20.CreateVaultsInput vaultInput;
        uint16 creatorFeeBps;
        uint256 factoryValue;
        uint256 amountAuronhood;
        uint160 sqrtPriceX96;
        int24 tickLower;
        int24 tickUpper;
        uint256 liquidity;
    }

    event AuronhoodLaunchedV20(
        address indexed token,
        address indexed creator,
        bytes32 indexed salt,
        address liquidityVault,
        address airdropVault,
        address vestingVault,
        address burnVault,
        uint16 creatorFeeBps,
        bytes32 poolId,
        uint256 positionId
    );

    constructor(
        address initialOwner,
        address auronhoodFactory_,
        address vaultFactory_,
        address registry_,
        address creatorFeeHook_,
        address liquidityExecutor_,
        address airdropPublisher_
    ) AuronhoodAtomicBaseV20(
        initialOwner,
        auronhoodFactory_,
        vaultFactory_,
        registry_,
        creatorFeeHook_,
        liquidityExecutor_,
        airdropPublisher_
    ) {}

    function launch(LaunchInput calldata input)
        external
        payable
        nonReentrant
        returns (
            address token,
            IAuronhoodVaultRegistryV20.VaultSet memory vaults,
            bytes32 poolId,
            uint256 positionId
        )
    {
        require(input.variant == 0, "ASSET_ONLY");
        uint8 tokenDecimals = _validateAssetParams(input.params);
        require(input.vaultInput.creator == msg.sender, "CREATOR_MISMATCH");
        require(input.vaultInput.token == address(0), "TOKEN_SET_BY_ORCHESTRATOR");
        require(input.factoryValue <= msg.value, "BAD_FACTORY_VALUE");
        _validateFee(input.creatorFeeBps);
        _validateCreateTokenRules(input.vaultInput);
        uint256 total = _validateAmounts(input.vaultInput);
        _validateOneBillionSupply(total, tokenDecimals);

        address predictedToken = auronhoodFactory.getAuronhoodAddress(input.variant, address(this), input.salt);
        AuronhoodVaultFactoryV20.CreateVaultsInput memory vaultInput = _lockSchedule(input.vaultInput);
        vaultInput.token = predictedToken;
        IAuronhoodVaultRegistryV20.VaultSet memory predictedVaults = vaultFactory.predictFourVaults(vaultInput);
        bytes[] memory initCalls = _withRequiredRoles(input.initCalls, predictedVaults.burnVault, msg.sender, total);

        token = auronhoodFactory.createAuronhood{value: input.factoryValue}(input.variant, input.salt, input.params, initCalls);
        require(token == predictedToken, "TOKEN_PREDICTION_MISMATCH");

        vaults = vaultFactory.createFourVaults(vaultInput);
        require(vaults.burnVault == predictedVaults.burnVault, "VAULT_PREDICTION_MISMATCH");
        _mintAllocations(token, vaults, input.vaultInput, total);
        _configureCreatorFee(token, msg.sender, input.creatorFeeBps);
        (poolId, positionId) = _activate(
            token,
            input.amountAuronhood,
            input.sqrtPriceX96,
            input.tickLower,
            input.tickUpper,
            input.liquidity,
            msg.value - input.factoryValue
        );
        _verifyRegistry(token, vaults, poolId, positionId);
        IAuronhoodTokenV20(token).renounceRole(MINT_ROLE, address(this));
        IAuronhoodTokenV20(token).renounceLastAdmin();

        emit AuronhoodLaunchedV20(
            token,
            msg.sender,
            input.salt,
            vaults.liquidityVault,
            vaults.airdropVault,
            vaults.vestingVault,
            vaults.burnVault,
            input.creatorFeeBps,
            poolId,
            positionId
        );
    }

    function _validateCreateTokenRules(AuronhoodVaultFactoryV20.CreateVaultsInput calldata input) internal view {
        require(input.liquidityBps == 6000, "CREATE_LIQUIDITY_MUST_BE_60");
        require(input.airdropBps == 500, "CREATE_AIRDROP_MUST_BE_5");
        require(input.vestingBps == 1000, "CREATE_VESTING_MUST_BE_10");
        require(input.burnBps == 2500, "CREATE_BURN_MUST_BE_25");
        require(input.vaultBps == 3000 && input.airdropEnabled, "CREATE_VAULT_MUST_BE_30");
        require(input.vestingCliff == 60 days && input.vestingDuration == 540 days, "CREATE_BAD_VESTING_SCHEDULE");
        require(input.airdropEpochLength == 10 days && input.airdropEpochCount == 10, "CREATE_BAD_AIRDROP_SCHEDULE");
        require(input.burnEpochLength == 10 days && input.firstBurnBps == 1000 && input.defaultVoteBps == 1000, "CREATE_BAD_BURN_SCHEDULE");
        _validatePoolConfig(input);
    }
}

contract AuronNFTBondingGraduationOrchestratorV20 is AuronhoodAtomicBaseV20 {
    struct GraduateInput {
        address collection;
        uint8 variant;
        bytes32 salt;
        bytes params;
        bytes[] initCalls;
        AuronhoodVaultFactoryV20.CreateVaultsInput vaultInput;
        uint16 creatorFeeBps;
        uint256 factoryValue;
        uint256 amountAuronhood;
        uint160 sqrtPriceX96;
        int24 tickLower;
        int24 tickUpper;
        uint256 liquidity;
    }

    event NFTBondingGraduatedV20(
        address indexed collection,
        address indexed creator,
        address indexed token,
        address liquidityVault,
        address airdropVault,
        address vestingVault,
        address burnVault,
        uint16 creatorFeeBps,
        bytes32 poolId,
        uint256 positionId
    );

    constructor(
        address initialOwner,
        address auronhoodFactory_,
        address vaultFactory_,
        address registry_,
        address creatorFeeHook_,
        address liquidityExecutor_,
        address airdropPublisher_
    ) AuronhoodAtomicBaseV20(
        initialOwner,
        auronhoodFactory_,
        vaultFactory_,
        registry_,
        creatorFeeHook_,
        liquidityExecutor_,
        airdropPublisher_
    ) {}

    function graduate(GraduateInput calldata input)
        external
        payable
        nonReentrant
        returns (
            address token,
            IAuronhoodVaultRegistryV20.VaultSet memory vaults,
            bytes32 poolId,
            uint256 positionId
        )
    {
        require(input.variant == 0, "ASSET_ONLY");
        uint8 tokenDecimals = _validateAssetParams(input.params);
        IAuronNFTBondingCollectionV20 collection = IAuronNFTBondingCollectionV20(input.collection);
        require(collection.owner() == msg.sender, "NOT_COLLECTION_OWNER");
        require(collection.graduationReady(), "NOT_READY");
        require(!collection.graduated(), "ALREADY_GRADUATED");
        require(input.vaultInput.creator == msg.sender, "CREATOR_MISMATCH");
        require(input.vaultInput.token == address(0), "TOKEN_SET_BY_ORCHESTRATOR");
        require(input.factoryValue <= msg.value, "BAD_FACTORY_VALUE");
        _validateFee(input.creatorFeeBps);
        _validateBondingRules(input.vaultInput);
        uint256 total = _validateAmounts(input.vaultInput);
        _validateOneBillionSupply(total, tokenDecimals);

        address predictedToken = auronhoodFactory.getAuronhoodAddress(input.variant, address(this), input.salt);
        AuronhoodVaultFactoryV20.CreateVaultsInput memory vaultInput = _lockSchedule(input.vaultInput);
        vaultInput.token = predictedToken;
        IAuronhoodVaultRegistryV20.VaultSet memory predictedVaults = vaultFactory.predictFourVaults(vaultInput);
        bytes[] memory initCalls = _withRequiredRoles(input.initCalls, predictedVaults.burnVault, msg.sender, total);

        token = auronhoodFactory.createAuronhood{value: input.factoryValue}(input.variant, input.salt, input.params, initCalls);
        require(token == predictedToken, "TOKEN_PREDICTION_MISMATCH");
        vaults = vaultFactory.createFourVaults(vaultInput);
        require(vaults.burnVault == predictedVaults.burnVault, "VAULT_PREDICTION_MISMATCH");
        _mintAllocations(token, vaults, input.vaultInput, total);
        collection.recordAuronhoodGraduation(
            token,
            vaults.liquidityVault,
            vaults.vestingVault,
            vaults.airdropVault,
            vaults.burnVault
        );
        _configureCreatorFee(token, msg.sender, input.creatorFeeBps);
        (poolId, positionId) = _activate(
            token,
            input.amountAuronhood,
            input.sqrtPriceX96,
            input.tickLower,
            input.tickUpper,
            input.liquidity,
            msg.value - input.factoryValue
        );
        _verifyRegistry(token, vaults, poolId, positionId);
        IAuronhoodTokenV20(token).renounceRole(MINT_ROLE, address(this));
        IAuronhoodTokenV20(token).renounceLastAdmin();

        emit NFTBondingGraduatedV20(
            input.collection,
            msg.sender,
            token,
            vaults.liquidityVault,
            vaults.airdropVault,
            vaults.vestingVault,
            vaults.burnVault,
            input.creatorFeeBps,
            poolId,
            positionId
        );
    }

    function _validateBondingRules(AuronhoodVaultFactoryV20.CreateVaultsInput calldata input) internal view {
        require(input.liquidityBps == 6000, "BONDING_LIQUIDITY_MUST_BE_60");
        require(input.airdropBps == 1000, "BONDING_AIRDROP_MUST_BE_10");
        require(input.vestingBps == 1000, "BONDING_VESTING_MUST_BE_10");
        require(input.burnBps == 2000, "BONDING_BURN_MUST_BE_20");
        require(input.vaultBps == 3000 && input.airdropEnabled, "BONDING_VAULT_MUST_BE_30");
        require(input.vestingCliff == 60 days && input.vestingDuration == 540 days, "BONDING_BAD_VESTING_SCHEDULE");
        require(input.airdropEpochLength == 10 days && input.airdropEpochCount == 10, "BONDING_BAD_AIRDROP_SCHEDULE");
        require(input.burnEpochLength == 10 days && input.firstBurnBps == 1000 && input.defaultVoteBps == 1000, "BONDING_BAD_BURN_SCHEDULE");
        _validatePoolConfig(input);
    }
}
