// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @notice Minimal ERC20 interface used for WETH creator-fee accounting.
interface IAuronCreatorFeeERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address owner) external view returns (uint256);
}

/// @notice PoolKey shape used by Uniswap v4 hooks.
struct AuronhoodHookPoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

/// @notice SwapParams shape used by Uniswap v4 hooks.
struct AuronhoodHookSwapParams {
    bool zeroForOne;
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

/// @notice Auronhood creator fee hook / ledger for Auron v4 pools.
/// @dev Public UI should show only the configured creator fee. Internally, each
/// fee is split 65% to the creator claim balance and 35% to Auron treasury.
/// The actual WETH fee is transferred by the AuronV4SwapRouter, then recorded
/// here so creators can claim without exposing the internal split to public UI.
contract AuronhoodCreatorFeeHook {
    uint16 public constant BPS_DENOM = 10_000;
    uint16 public constant CREATOR_SHARE_BPS = 6_500;
    uint16 public constant TREASURY_SHARE_BPS = 3_500;
    uint16 public constant MAX_CREATOR_FEE_BPS = 500;

    address public owner;
    address public immutable poolManager;
    address public immutable WETH;
    address public treasury;

    struct CreatorConfig {
        address receiver;
        uint16 feeBps;
        bool configured;
    }

    mapping(address => bool) public routers;
    mapping(address => CreatorConfig) private _creatorConfig;
    mapping(address => mapping(address => uint256)) public pendingCreatorFees;
    mapping(address => uint256) public totalCreatorFeesRecorded;
    mapping(address => uint256) public totalTreasuryFeesRecorded;

    // Two-sided creator fee (2026-07-15): a creator also accrues fee in the TOKEN itself
    // (charged on sells). WETH fee comes from buys; token fee comes from sells. Treasury's
    // 35% share is always settled in WETH by the router before calling recordCreatorFeeToken.
    mapping(address => mapping(address => uint256)) public pendingCreatorFeesToken;
    mapping(address => uint256) public totalCreatorFeesTokenRecorded;

    error NotOwner();
    error NotRouter();
    error NotPoolManager();
    error InvalidAddress();
    error InvalidFee();
    error NothingToClaim();
    error TransferFailed();

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event TreasuryUpdated(address indexed treasury);
    event RouterUpdated(address indexed router, bool allowed);
    event CreatorConfigured(address indexed token, address indexed receiver, uint16 feeBps);
    event CreatorFeeRecorded(address indexed token, address indexed receiver, uint256 creatorShare, uint256 treasuryShare);
    event CreatorFeesClaimed(address indexed token, address indexed receiver, uint256 amount);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyRouter() {
        if (!routers[msg.sender]) revert NotRouter();
        _;
    }

    constructor(address poolManager_, address weth_, address treasury_, address owner_) {
        if (poolManager_ == address(0) || weth_ == address(0) || treasury_ == address(0) || owner_ == address(0)) {
            revert InvalidAddress();
        }
        owner = owner_;
        poolManager = poolManager_;
        WETH = weth_;
        treasury = treasury_;
        emit OwnershipTransferred(address(0), owner_);
        emit TreasuryUpdated(treasury_);
    }

    function transferOwnership(address nextOwner) external onlyOwner {
        if (nextOwner == address(0)) revert InvalidAddress();
        emit OwnershipTransferred(owner, nextOwner);
        owner = nextOwner;
    }

    function setTreasury(address nextTreasury) external onlyOwner {
        if (nextTreasury == address(0)) revert InvalidAddress();
        treasury = nextTreasury;
        emit TreasuryUpdated(nextTreasury);
    }

    function setRouter(address router, bool allowed) external onlyOwner {
        if (router == address(0)) revert InvalidAddress();
        routers[router] = allowed;
        emit RouterUpdated(router, allowed);
    }

    /// @notice Configure a token's public creator fee. Public UI shows this full bps.
    /// @dev The first configuration can be done by the creator receiver. Later changes
    /// are limited to owner or the existing receiver.
    function configureToken(address token, address receiver, uint16 feeBps) external {
        if (token == address(0) || receiver == address(0)) revert InvalidAddress();
        if (feeBps > MAX_CREATOR_FEE_BPS) revert InvalidFee();
        CreatorConfig memory cur = _creatorConfig[token];
        if (cur.configured && msg.sender != owner && msg.sender != cur.receiver) revert NotOwner();
        if (!cur.configured && msg.sender != owner && msg.sender != receiver) revert NotOwner();
        _creatorConfig[token] = CreatorConfig({ receiver: receiver, feeBps: feeBps, configured: true });
        emit CreatorConfigured(token, receiver, feeBps);
    }

    function creatorConfig(address token) external view returns (address receiver, uint16 feeBps, bool configured) {
        CreatorConfig memory c = _creatorConfig[token];
        return (c.receiver, c.feeBps, c.configured);
    }

    function creatorReceiver(address token) external view returns (address) {
        return _creatorConfig[token].receiver;
    }

    function creatorFeeBps(address token) external view returns (uint16) {
        return _creatorConfig[token].feeBps;
    }

    function creatorFeeBpsFor(address token) external view returns (uint16) {
        return _creatorConfig[token].feeBps;
    }

    function pendingCreatorFeesFor(address token, address receiver) external view returns (uint256) {
        return pendingCreatorFees[token][receiver];
    }

    function pendingCreatorFeesOf(address token, address receiver) external view returns (uint256) {
        return pendingCreatorFees[token][receiver];
    }

    /// @notice Called by the Auron router after it transfers WETH fee into this hook.
    function recordCreatorFee(address token, uint256 amount) external onlyRouter {
        if (token == address(0)) revert InvalidAddress();
        if (amount == 0) return;
        CreatorConfig memory c = _creatorConfig[token];
        if (!c.configured || c.receiver == address(0) || c.feeBps == 0) {
            _safeTransfer(WETH, treasury, amount);
            totalTreasuryFeesRecorded[token] += amount;
            emit CreatorFeeRecorded(token, address(0), 0, amount);
            return;
        }
        uint256 creatorShare = (amount * CREATOR_SHARE_BPS) / BPS_DENOM;
        uint256 treasuryShare = amount - creatorShare;
        pendingCreatorFees[token][c.receiver] += creatorShare;
        totalCreatorFeesRecorded[token] += creatorShare;
        totalTreasuryFeesRecorded[token] += treasuryShare;
        if (treasuryShare > 0) _safeTransfer(WETH, treasury, treasuryShare);
        emit CreatorFeeRecorded(token, c.receiver, creatorShare, treasuryShare);
    }

    /// @notice Called by the Auron router after it transfers the creator's TOKEN fee share
    /// (already net of treasury) into this hook. Credits 100% to the creator's token balance.
    function recordCreatorFeeToken(address token, uint256 amount) external onlyRouter {
        if (token == address(0)) revert InvalidAddress();
        if (amount == 0) return;
        CreatorConfig memory c = _creatorConfig[token];
        if (!c.configured || c.receiver == address(0) || c.feeBps == 0) {
            // Unconfigured: forward to treasury so nothing is stranded.
            _safeTransfer(token, treasury, amount);
            emit CreatorFeeRecorded(token, address(0), 0, amount);
            return;
        }
        pendingCreatorFeesToken[token][c.receiver] += amount;
        totalCreatorFeesTokenRecorded[token] += amount;
        emit CreatorFeeRecorded(token, c.receiver, amount, 0);
    }

    function pendingCreatorFeesTokenFor(address token, address receiver) external view returns (uint256) {
        return pendingCreatorFeesToken[token][receiver];
    }

    /// @notice Claim both the accrued WETH (from buys) and the accrued TOKEN (from sells).
    /// Return value stays uint256 (WETH amount) for backward compatibility with existing callers.
    function claimCreatorFees(address token) external returns (uint256 amount) {
        amount = pendingCreatorFees[token][msg.sender];
        uint256 tokenAmount = pendingCreatorFeesToken[token][msg.sender];
        if (amount == 0 && tokenAmount == 0) revert NothingToClaim();
        if (amount > 0) {
            pendingCreatorFees[token][msg.sender] = 0;
            _safeTransfer(WETH, msg.sender, amount);
        }
        if (tokenAmount > 0) {
            pendingCreatorFeesToken[token][msg.sender] = 0;
            _safeTransfer(token, msg.sender, tokenAmount);
        }
        emit CreatorFeesClaimed(token, msg.sender, amount);
    }

    /// @dev Hook address is mined with beforeSwap + beforeSwapReturnDelta flags.
    /// The swap fee accounting is executed by the Auron router; this callback is kept
    /// no-op to preserve pool compatibility with the v4 hook flag address.
    function beforeSwap(
        address,
        AuronhoodHookPoolKey calldata,
        AuronhoodHookSwapParams calldata,
        bytes calldata
    ) external returns (bytes4, int256, uint24) {
        if (msg.sender != poolManager) revert NotPoolManager();
        return (this.beforeSwap.selector, int256(0), uint24(0));
    }

    function afterSwap(
        address,
        AuronhoodHookPoolKey calldata,
        AuronhoodHookSwapParams calldata,
        int256,
        bytes calldata
    ) external pure returns (bytes4, int128) {
        return (this.afterSwap.selector, int128(0));
    }

    function _safeTransfer(address token, address to, uint256 amount) internal {
        if (amount == 0) return;
        bool ok = IAuronCreatorFeeERC20(token).transfer(to, amount);
        if (!ok) revert TransferFailed();
    }
}
