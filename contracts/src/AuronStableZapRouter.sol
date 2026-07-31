// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IZapERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address owner) external view returns (uint256);
}

interface IZapWETH is IZapERC20 {
    function withdraw(uint256) external;
}

interface IZapMainRouter {
    function buy(address token, uint256 minOut, address to) external payable returns (uint256);
}

struct ZapPoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

struct ZapSwapParams {
    bool zeroForOne;
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

interface IZapPoolManager {
    function unlock(bytes calldata data) external returns (bytes memory);
    function swap(ZapPoolKey calldata key, ZapSwapParams calldata params, bytes calldata hookData) external returns (int256 delta);
    function sync(address currency) external;
    function settle() external payable returns (uint256 paid);
    function take(address currency, address to, uint256 amount) external;
}

/// @notice Single-call stablecoin pay-in for the Auron app.
/// Flow: pull stable (e.g. USDG) -> swap stable->WETH via a hookless Uniswap v4
/// pool -> unwrap WETH->ETH -> AuronV4SwapRouter.buy() delivers the Auronhood token to
/// the buyer. The main router still charges its fixed 1.5% + creator fee; this
/// zapper takes no fee of its own. Fork + mainnet compatible.
contract AuronStableZapRouter {
    uint24 public constant LP_FEE = 10000; // 1% (USDG/WETH pool tier)
    int24 public constant TICK_SPACING = 200;

    uint160 private constant MIN_SQRT_PRICE_LIMIT = 4295128740;
    uint160 private constant MAX_SQRT_PRICE_LIMIT = 1461446703485210103287273052203988822378723970341;

    address public owner;
    address public immutable poolManager;
    address public immutable WETH;
    address public immutable mainRouter;

    uint256 private locked;

    error NotOwner();
    error Locked();
    error InvalidAddress();
    error InvalidAmount();
    error Slippage();
    error NoOutput();
    error BadCallback();
    error TransferFailed();

    event StableBuy(address indexed payer, address indexed stable, address indexed token, uint256 stableIn, uint256 ethMid, uint256 tokenOut);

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

    constructor(address _poolManager, address _weth, address _mainRouter) {
        if (_poolManager == address(0) || _weth == address(0) || _mainRouter == address(0)) revert InvalidAddress();
        owner = msg.sender;
        poolManager = _poolManager;
        WETH = _weth;
        mainRouter = _mainRouter;
    }

    receive() external payable {}

    /// @notice stable -> WETH (hookless v4) -> ETH -> mainRouter.buy(token) -> `to`.
    /// @param stable       the stablecoin paid in (native decimals, e.g. USDG has 6)
    /// @param token        the Auronhood token to buy
    /// @param stableAmount amount of stable to spend (raw units)
    /// @param minTokenOut  minimum Auronhood tokens out (slippage guard, enforced by mainRouter)
    /// @param to           recipient of the Auronhood tokens
    function buyWithStable(address stable, address token, uint256 stableAmount, uint256 minTokenOut, address to)
        external
        nonReentrant
        returns (uint256 tokenOut)
    {
        if (stable == address(0) || token == address(0) || to == address(0)) revert InvalidAddress();
        if (stableAmount == 0) revert InvalidAmount();

        _safeTransferFrom(stable, msg.sender, address(this), stableAmount);

        // 1) stable -> WETH via the hookless USDG/WETH v4 pool
        ZapPoolKey memory key = _poolKey(stable);
        bool zeroForOne = key.currency0 == stable;
        uint256 wethOut = _swapExactInput(key, zeroForOne, stableAmount, 0, address(this));
        if (wethOut == 0) revert NoOutput();

        // 2) WETH -> ETH
        IZapWETH(WETH).withdraw(wethOut);

        // 3) ETH -> Auronhood via the proven Auron router; tokens delivered straight to `to`
        tokenOut = IZapMainRouter(mainRouter).buy{value: wethOut}(token, minTokenOut, to);
        if (tokenOut < minTokenOut) revert Slippage();

        emit StableBuy(msg.sender, stable, token, stableAmount, wethOut, tokenOut);
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != poolManager) revert BadCallback();

        (ZapPoolKey memory key, bool zeroForOne, uint256 amountIn, uint256 minOut, address recipient) =
            abi.decode(data, (ZapPoolKey, bool, uint256, uint256, address));

        ZapSwapParams memory params = ZapSwapParams({
            zeroForOne: zeroForOne,
            amountSpecified: -int256(amountIn),
            sqrtPriceLimitX96: zeroForOne ? MIN_SQRT_PRICE_LIMIT : MAX_SQRT_PRICE_LIMIT
        });

        int256 delta = IZapPoolManager(poolManager).swap(key, params, "");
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
        IZapPoolManager(poolManager).take(outputCurrency, recipient, out);

        return abi.encode(out);
    }

    function _swapExactInput(
        ZapPoolKey memory key,
        bool zeroForOne,
        uint256 amountIn,
        uint256 minOut,
        address recipient
    ) internal returns (uint256 out) {
        bytes memory ret = IZapPoolManager(poolManager).unlock(
            abi.encode(key, zeroForOne, amountIn, minOut, recipient)
        );
        out = abi.decode(ret, (uint256));
    }

    function _poolKey(address stable) internal view returns (ZapPoolKey memory key) {
        if (uint160(stable) < uint160(WETH)) {
            key = ZapPoolKey(stable, WETH, LP_FEE, TICK_SPACING, address(0));
        } else {
            key = ZapPoolKey(WETH, stable, LP_FEE, TICK_SPACING, address(0));
        }
    }

    function _settle(address currency, uint256 amount) internal {
        IZapPoolManager(poolManager).sync(currency);
        _safeTransfer(currency, poolManager, amount);
        // L-2 audit fix (2026-07-14): verify the PoolManager credited exactly what we transferred.
        uint256 paid = IZapPoolManager(poolManager).settle();
        require(paid == amount, "SETTLE_MISMATCH");
    }

    function _safeTransfer(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IZapERC20.transfer.selector, to, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _safeTransferFrom(address token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IZapERC20.transferFrom.selector, from, to, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function transferOwnership(address nextOwner) external onlyOwner {
        if (nextOwner == address(0)) revert InvalidAddress();
        owner = nextOwner;
    }

    function rescueToken(address token, address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert InvalidAddress();
        _safeTransfer(token, to, amount);
    }

    function rescueETH(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert InvalidAddress();
        (bool ok, ) = payable(to).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
