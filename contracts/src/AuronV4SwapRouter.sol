// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IAuronV4RouterERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address owner) external view returns (uint256);
}

interface IAuronV4RouterWETH is IAuronV4RouterERC20 {
    function deposit() external payable;
    function withdraw(uint256) external;
}

interface IAuronhoodCreatorFeeHookMinimal {
    function creatorFeeBpsFor(address token) external view returns (uint16);
    function recordCreatorFee(address token, uint256 amount) external;
    function recordCreatorFeeToken(address token, uint256 amount) external;
}

struct AuronV4PoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

struct AuronV4SwapParams {
    bool zeroForOne;
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

interface IAuronV4PoolManager {
    function unlock(bytes calldata data) external returns (bytes memory);
    function swap(AuronV4PoolKey calldata key, AuronV4SwapParams calldata params, bytes calldata hookData) external returns (int256 delta);
    function sync(address currency) external;
    function settle() external payable returns (uint256 paid);
    function take(address currency, address to, uint256 amount) external;
}

/// @notice Minimal Auron Auronhood/WETH Uniswap v4 router for active pools.
/// buy(): ETH -> WETH -> Auronhood
/// sell(): Auronhood -> WETH -> ETH
contract AuronV4SwapRouter {
    uint24 public constant LP_FEE = 10000; // 1%
    int24 public constant TICK_SPACING = 200;
    uint16 public constant FEE_BPS = 150; // fixed 1.5% forever
    uint16 public constant MAX_CREATOR_FEE_BPS = 500;
    // Two-sided creator fee split (2026-07-15): creator keeps 65% (paid in token on sells),
    // treasury takes 35% (always settled in WETH). Mirrors the hook's split for buys.
    uint16 public constant CREATOR_SHARE_BPS = 6_500;

    uint160 private constant MIN_SQRT_PRICE_LIMIT = 4295128740;
    uint160 private constant MAX_SQRT_PRICE_LIMIT = 1461446703485210103287273052203988822378723970341;

    address public owner;
    address public treasury;
    address public immutable poolManager;
    address public immutable WETH;
    address public hook;
    
    uint256 public ethFeeCollected;
    uint256 public wethFeeCollected;
    uint256 public creatorFeeCollectedWeth;

    uint256 private locked;

    error NotOwner();
    error Locked();
    error InvalidAddress();
    error InvalidFee();
    error InvalidAmount();
    error Slippage();
    error NoOutput();
    error BadCallback();
    error TransferFailed();
    error EthTransferFailed();
    error EthNotAllowed();

    event RouterFeeCollected(address indexed payer, address indexed currency, uint256 amount);
    event CreatorFeeCollected(address indexed payer, address indexed token, address indexed hook, uint256 amount);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (locked != 0) revert Locked();
        locked = 1;
        _;
        locked = 0;
    }

    constructor(address _treasury, address _poolManager, address _weth, address _hook, uint16 _feeBps) {
        if (_treasury == address(0) || _poolManager == address(0) || _weth == address(0)) revert InvalidAddress();
        if (_feeBps != FEE_BPS) revert InvalidFee();
        owner = msg.sender;
        treasury = _treasury;
        poolManager = _poolManager;
        WETH = _weth;
        hook = _hook;
    }

    receive() external payable {
        if (msg.sender != WETH) revert EthNotAllowed();
    }

    function setTreasury(address _treasury) external onlyOwner {
        if (_treasury == address(0)) revert InvalidAddress();
        treasury = _treasury;
    }

    function setHook(address _hook) external onlyOwner {
        hook = _hook;
    }

    function feeBps() external pure returns (uint16) {
        return FEE_BPS;
    }

    function setFeeBps(uint16 _feeBps) external pure {
        _feeBps;
        revert InvalidFee();
    }

    function transferOwnership(address nextOwner) external onlyOwner {
        if (nextOwner == address(0)) revert InvalidAddress();
        owner = nextOwner;
    }

    function buy(address token, uint256 minOut, address to) external payable nonReentrant returns (uint256 out) {
        if (token == address(0) || to == address(0)) revert InvalidAddress();
        if (msg.value == 0) revert InvalidAmount();

        uint256 fee = (msg.value * FEE_BPS) / 10000;
        uint256 netValue = msg.value - fee;
        if (netValue == 0) revert InvalidAmount();

        if (fee > 0) {
            ethFeeCollected += fee;
            _safeTransferETH(treasury, fee);
            emit RouterFeeCollected(msg.sender, address(0), fee);
        }

        uint256 creatorFee = _creatorFeeAmount(token, netValue);
        uint256 amountIn = netValue - creatorFee;
        if (amountIn == 0) revert InvalidAmount();

        IAuronV4RouterWETH(WETH).deposit{value: netValue}();
        if (creatorFee > 0) _recordCreatorFee(token, creatorFee);

        AuronV4PoolKey memory key = _poolKey(token);
        bool zeroForOne = key.currency0 == WETH;
        out = _swapExactInput(key, zeroForOne, amountIn, minOut, to);
    }

    function sell(address token, uint256 amountInGross, uint256 minOut, address to) external nonReentrant returns (uint256 out) {
        if (token == address(0) || to == address(0)) revert InvalidAddress();
        if (amountInGross == 0) revert InvalidAmount();

        _safeTransferFrom(token, msg.sender, address(this), amountInGross);

        AuronV4PoolKey memory key = _poolKey(token);
        bool zeroForOne = key.currency0 == token;

        // ---- Two-sided creator fee (2026-07-15) ----
        // Take the creator fee from the TOKEN up front (before swapping), so the creator's
        // share stays denominated in the token. Split it: 65% -> creator (token, via hook),
        // 35% -> treasury (swapped to WETH below). The user's remaining tokens swap normally.
        uint256 creatorFeeToken = _creatorFeeAmount(token, amountInGross);
        uint256 creatorPortionToken = 0;
        uint256 treasuryPortionToken = 0;
        if (creatorFeeToken > 0) {
            creatorPortionToken = (creatorFeeToken * CREATOR_SHARE_BPS) / 10000;
            treasuryPortionToken = creatorFeeToken - creatorPortionToken;
        }
        if (creatorPortionToken > 0) _recordCreatorFeeToken(token, creatorPortionToken);

        // Swap the user's tokens (net of the whole creator fee) -> WETH.
        uint256 tokenToSwap = amountInGross - creatorFeeToken;
        uint256 grossOut = _swapExactInput(key, zeroForOne, tokenToSwap, 0, address(this));
        if (grossOut == 0) revert NoOutput();

        // Router fee (1.5%, WETH) from the user's proceeds -> treasury.
        uint256 fee = (grossOut * FEE_BPS) / 10000;
        out = grossOut - fee;
        if (out < minOut) revert Slippage();
        if (out == 0) revert InvalidAmount();

        // Swap the treasury's token portion of the creator fee -> WETH -> treasury.
        if (treasuryPortionToken > 0) {
            uint256 treasuryOut = _swapExactInput(key, zeroForOne, treasuryPortionToken, 0, address(this));
            if (treasuryOut > 0) {
                wethFeeCollected += treasuryOut;
                _safeTransfer(WETH, treasury, treasuryOut);
            }
        }

        if (fee > 0) {
            wethFeeCollected += fee;
            _safeTransfer(WETH, treasury, fee);
            emit RouterFeeCollected(msg.sender, WETH, fee);
        }
        IAuronV4RouterWETH(WETH).withdraw(out);
        _safeTransferETH(to, out);
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != poolManager) revert BadCallback();

        (AuronV4PoolKey memory key, bool zeroForOne, uint256 amountIn, uint256 minOut, address recipient) =
            abi.decode(data, (AuronV4PoolKey, bool, uint256, uint256, address));

        AuronV4SwapParams memory params = AuronV4SwapParams({
            zeroForOne: zeroForOne,
            amountSpecified: -int256(amountIn),
            sqrtPriceLimitX96: zeroForOne ? MIN_SQRT_PRICE_LIMIT : MAX_SQRT_PRICE_LIMIT
        });

        int256 delta = IAuronV4PoolManager(poolManager).swap(key, params, "");
        int128 amount0 = int128(delta >> 128);
        int128 amount1 = int128(delta);

        int128 inputDelta = zeroForOne ? amount0 : amount1;
        int128 outputDelta = zeroForOne ? amount1 : amount0;
        if (inputDelta >= 0) revert InvalidAmount();
        if (outputDelta <= 0) revert NoOutput();

        uint256 owed = uint256(uint128(-inputDelta));
        uint256 out = uint256(uint128(outputDelta));
        if (out < minOut) revert Slippage();

        address inputCurrency = zeroForOne ? key.currency0 : key.currency1;
        address outputCurrency = zeroForOne ? key.currency1 : key.currency0;

        _settle(inputCurrency, owed);
        IAuronV4PoolManager(poolManager).take(outputCurrency, recipient, out);

        return abi.encode(out);
    }

    function _swapExactInput(
        AuronV4PoolKey memory key,
        bool zeroForOne,
        uint256 amountIn,
        uint256 minOut,
        address recipient
    ) internal returns (uint256 out) {
        bytes memory ret = IAuronV4PoolManager(poolManager).unlock(
            abi.encode(key, zeroForOne, amountIn, minOut, recipient)
        );
        out = abi.decode(ret, (uint256));
    }

    function _creatorFeeAmount(address token, uint256 basis) internal view returns (uint256) {
        address h = hook;
        if (h == address(0) || basis == 0) return 0;
        try IAuronhoodCreatorFeeHookMinimal(h).creatorFeeBpsFor(token) returns (uint16 bps) {
            if (bps == 0) return 0;
            if (bps > MAX_CREATOR_FEE_BPS) bps = MAX_CREATOR_FEE_BPS;
            return (basis * bps) / 10000;
        } catch {
            return 0;
        }
    }

    function _recordCreatorFee(address token, uint256 amount) internal {
        if (amount == 0) return;
        address h = hook;
        if (h == address(0)) return;
        _safeTransfer(WETH, h, amount);
        IAuronhoodCreatorFeeHookMinimal(h).recordCreatorFee(token, amount);
        creatorFeeCollectedWeth += amount;
        emit CreatorFeeCollected(msg.sender, token, h, amount);
    }

    // Record the creator's TOKEN-denominated fee share (charged on sells). The 65% creator
    // portion is transferred to the hook here; the 35% treasury portion is swapped to WETH
    // by sell() before this is called, so the treasury is always paid in WETH.
    function _recordCreatorFeeToken(address token, uint256 amount) internal {
        if (amount == 0) return;
        address h = hook;
        if (h == address(0)) return;
        _safeTransfer(token, h, amount);
        IAuronhoodCreatorFeeHookMinimal(h).recordCreatorFeeToken(token, amount);
        emit CreatorFeeCollected(msg.sender, token, h, amount);
    }

    function _poolKey(address token) internal view returns (AuronV4PoolKey memory key) {
        if (uint160(token) < uint160(WETH)) {
            key = AuronV4PoolKey(token, WETH, LP_FEE, TICK_SPACING, hook);
        } else {
            key = AuronV4PoolKey(WETH, token, LP_FEE, TICK_SPACING, hook);
        }
    }

    function _settle(address currency, uint256 amount) internal {
        IAuronV4PoolManager(poolManager).sync(currency);
        _safeTransfer(currency, poolManager, amount);
        // L-2 audit fix (2026-07-14): verify the PoolManager credited exactly what we transferred.
        uint256 paid = IAuronV4PoolManager(poolManager).settle();
        require(paid == amount, "SETTLE_MISMATCH");
    }

    function _safeTransfer(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IAuronV4RouterERC20.transfer.selector, to, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _safeTransferFrom(address token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IAuronV4RouterERC20.transferFrom.selector, from, to, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _safeTransferETH(address to, uint256 amount) internal {
        (bool ok, ) = payable(to).call{value: amount}("");
        if (!ok) revert EthTransferFailed();
    }

    function rescueToken(address token, address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert InvalidAddress();
        _safeTransfer(token, to, amount);
    }

    function rescueETH(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert InvalidAddress();
        _safeTransferETH(to, amount);
    }
}
