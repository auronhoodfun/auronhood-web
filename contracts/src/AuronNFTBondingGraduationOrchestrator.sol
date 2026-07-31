// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IAuronhoodFactoryV10 {
    function createAuronhood(uint8 variant, bytes32 salt, bytes calldata params, bytes[] calldata initCalls) external payable returns (address token);
}

interface IAuronhoodMintableV10 { function mint(address to, uint256 amount) external; }

interface IAuronNFTBondingCollectionV10 {
    function owner() external view returns (address);
    function graduationReady() external view returns (bool);
    function graduated() external view returns (bool);
    function recordAuronhoodGraduation(address token, address liquidityVault, address vestingVault, address airdropVault, address burnVault) external;
}

interface IAuronhoodVaultFactoryV10 {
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
    struct VaultSet { address liquidityVault; address airdropVault; address vestingVault; address burnVault; }
    function createFourVaults(CreateVaultsInput calldata input) external returns (VaultSet memory vaultSet);
}

interface IAuronhoodV4LiquidityExecutorV10 {
    function activateSingleSidedLiquidity(address token, uint256 amountAuronhood, uint160 sqrtPriceX96, int24 tickLower, int24 tickUpper, uint256 liquidity) external payable returns (bytes32 poolId, uint256 positionId);
}

contract AuronNFTBondingGraduationOrchestrator {
    address public owner;
    IAuronhoodFactoryV10 public immutable auronhoodFactory;
    IAuronhoodVaultFactoryV10 public vaultFactory;
    IAuronhoodV4LiquidityExecutorV10 public liquidityExecutor;

    struct GraduateInput {
        address collection;
        uint8 variant;
        bytes32 salt;
        bytes params;
        bytes[] initCalls;
        IAuronhoodVaultFactoryV10.CreateVaultsInput vaultInput;
        bool activateLiquidity;
        uint256 amountAuronhood;
        uint160 sqrtPriceX96;
        int24 tickLower;
        int24 tickUpper;
        uint256 liquidity;
    }

    event OwnerUpdated(address indexed owner);
    event VaultFactoryUpdated(address indexed vaultFactory);
    event LiquidityExecutorUpdated(address indexed liquidityExecutor);
    event NFTBondingGraduatedOneClick(address indexed collection, address indexed creator, address indexed token, address liquidityVault, address airdropVault, address vestingVault, address burnVault, bytes32 poolId, uint256 positionId);

    modifier onlyOwner() { require(msg.sender == owner, "NOT_OWNER"); _; }

    constructor(address initialOwner, address auronhoodFactory_, address vaultFactory_, address liquidityExecutor_) {
        require(initialOwner != address(0), "ZERO_OWNER");
        require(auronhoodFactory_ != address(0), "ZERO_Auronhood_FACTORY");
        owner = initialOwner;
        auronhoodFactory = IAuronhoodFactoryV10(auronhoodFactory_);
        vaultFactory = IAuronhoodVaultFactoryV10(vaultFactory_);
        liquidityExecutor = IAuronhoodV4LiquidityExecutorV10(liquidityExecutor_);
    }

    function setOwner(address nextOwner) external onlyOwner { require(nextOwner != address(0), "ZERO_OWNER"); owner = nextOwner; emit OwnerUpdated(nextOwner); }
    function setVaultFactory(address nextVaultFactory) external onlyOwner { require(nextVaultFactory != address(0), "ZERO_VAULT_FACTORY"); vaultFactory = IAuronhoodVaultFactoryV10(nextVaultFactory); emit VaultFactoryUpdated(nextVaultFactory); }
    function setLiquidityExecutor(address nextExecutor) external onlyOwner { liquidityExecutor = IAuronhoodV4LiquidityExecutorV10(nextExecutor); emit LiquidityExecutorUpdated(nextExecutor); }

    function graduate(GraduateInput calldata input) external payable returns (address token, IAuronhoodVaultFactoryV10.VaultSet memory vaults, bytes32 poolId, uint256 positionId) {
        IAuronNFTBondingCollectionV10 collection = IAuronNFTBondingCollectionV10(input.collection);
        require(collection.owner() == msg.sender, "NOT_COLLECTION_OWNER");
        require(collection.graduationReady(), "NOT_READY");
        require(!collection.graduated(), "ALREADY_GRADUATED");
        require(address(vaultFactory) != address(0), "VAULT_FACTORY_NOT_SET");
        require(input.vaultInput.creator == msg.sender, "CREATOR_MISMATCH");
        require(input.vaultInput.token == address(0), "TOKEN_SET_BY_ORCH");

        token = auronhoodFactory.createAuronhood{value: msg.value}(input.variant, input.salt, input.params, input.initCalls);

        IAuronhoodVaultFactoryV10.CreateVaultsInput memory v = input.vaultInput;
        v.token = token;
        vaults = vaultFactory.createFourVaults(v);

        if (v.liquidityAmount > 0) IAuronhoodMintableV10(token).mint(vaults.liquidityVault, v.liquidityAmount);
        if (v.airdropAmount > 0) IAuronhoodMintableV10(token).mint(vaults.airdropVault, v.airdropAmount);
        if (v.vestingAmount > 0) IAuronhoodMintableV10(token).mint(vaults.vestingVault, v.vestingAmount);
        if (v.burnAmount > 0) IAuronhoodMintableV10(token).mint(vaults.burnVault, v.burnAmount);

        collection.recordAuronhoodGraduation(token, vaults.liquidityVault, vaults.vestingVault, vaults.airdropVault, vaults.burnVault);

        if (input.activateLiquidity) {
            require(address(liquidityExecutor) != address(0), "LIQUIDITY_EXECUTOR_NOT_SET");
            (poolId, positionId) = liquidityExecutor.activateSingleSidedLiquidity(token, input.amountAuronhood, input.sqrtPriceX96, input.tickLower, input.tickUpper, input.liquidity);
        }

        emit NFTBondingGraduatedOneClick(input.collection, msg.sender, token, vaults.liquidityVault, vaults.airdropVault, vaults.vestingVault, vaults.burnVault, poolId, positionId);
    }
}
