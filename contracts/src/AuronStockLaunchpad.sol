// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// ============================================================================
/// AURON FAIR STOCKS — stock-paired launchpad (Uniswap v4, Robinhood Chain)
///
/// Bankr-style "stock-paired token" launches: a creator launches a new token
/// whose Uniswap v4 pool is QUOTED in a whitelisted Robinhood Stock Token
/// (GME, AAPL, ...) instead of WETH. 60% of the fixed supply goes into a
/// single-sided, permanently locked v4 position; the remaining 40% uses the
/// same airdrop, vesting and burn vault split as the classic V20 launch path.
/// The creator pays only gas,
/// provides no quote asset, and can never pull the liquidity. LP fees are
/// split 65% creator / 35% treasury (the locked Auron fee model).
///
/// This contract is ADDITIVE: the WETH V20 launch path (factory/orchestrator/
/// vaults/hook) is untouched. Stock coins live entirely in this launchpad.
/// ============================================================================

interface IERC20Minimal {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}

interface IPermit2Minimal {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}

interface IAuronStockLiquidityVault {
    function pullForLiquidity(address to, uint256 amount) external;
}

interface IAuronStockVaultFactory {
    function createVaults(address token, address creator, address liquidityManager)
        external
        returns (address liquidityVault, address airdropVault, address vestingVault, address burnVault);
}

interface IV4PoolManagerMinimal {
    struct PoolKey {
        address currency0;
        address currency1;
        uint24 fee;
        int24 tickSpacing;
        address hooks;
    }

    function initialize(PoolKey calldata key, uint160 sqrtPriceX96) external returns (int24 tick);
}

interface IV4PositionManagerMinimal {
    function modifyLiquidities(bytes calldata unlockData, uint256 deadline) external payable;
    function nextTokenId() external view returns (uint256);
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// @notice Fixed-supply 18-decimal ERC20 minted entirely to the launchpad.
contract AuronStockCoin {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory name_, string memory symbol_, uint256 supply_) {
        name = name_;
        symbol = symbol_;
        totalSupply = supply_;
        balanceOf[msg.sender] = supply_;
        emit Transfer(address(0), msg.sender, supply_);
    }

    function transfer(address to, uint256 value) external returns (bool) {
        return _transfer(msg.sender, to, value);
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            require(allowed >= value, "ALLOWANCE");
            allowance[from][msg.sender] = allowed - value;
        }
        return _transfer(from, to, value);
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function burn(uint256 value) external {
        require(balanceOf[msg.sender] >= value, "BALANCE");
        unchecked {
            balanceOf[msg.sender] -= value;
            totalSupply -= value;
        }
        emit Transfer(msg.sender, address(0), value);
    }

    function _transfer(address from, address to, uint256 value) internal returns (bool) {
        require(to != address(0), "ZERO_TO");
        require(balanceOf[from] >= value, "BALANCE");
        unchecked {
            balanceOf[from] -= value;
            balanceOf[to] += value;
        }
        emit Transfer(from, to, value);
        return true;
    }
}

/// @dev Canonical Uniswap FullMath.mulDiv (v4-core), needed for liquidity math.
library StockFullMath {
    function mulDiv(uint256 a, uint256 b, uint256 denominator) internal pure returns (uint256 result) {
        unchecked {
            uint256 prod0;
            uint256 prod1;
            assembly ("memory-safe") {
                let mm := mulmod(a, b, not(0))
                prod0 := mul(a, b)
                prod1 := sub(sub(mm, prod0), lt(mm, prod0))
            }
            if (prod1 == 0) {
                return prod0 / denominator;
            }
            require(denominator > prod1, "MULDIV_OVERFLOW");
            uint256 remainder;
            assembly ("memory-safe") {
                remainder := mulmod(a, b, denominator)
                prod1 := sub(prod1, gt(remainder, prod0))
                prod0 := sub(prod0, remainder)
            }
            uint256 twos = (0 - denominator) & denominator;
            assembly ("memory-safe") {
                denominator := div(denominator, twos)
                prod0 := div(prod0, twos)
                twos := add(div(sub(0, twos), twos), 1)
            }
            prod0 |= prod1 * twos;
            uint256 inv = (3 * denominator) ^ 2;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            inv *= 2 - denominator * inv;
            result = prod0 * inv;
        }
    }

    function mulDivUp(uint256 a, uint256 b, uint256 denominator) internal pure returns (uint256 result) {
        result = mulDiv(a, b, denominator);
        if (mulmod(a, b, denominator) != 0) result += 1;
    }
}

/// @dev getSqrtPriceAtTick from canonical Uniswap v4-core TickMath (only piece needed:
/// start ticks come whitelisted from config, so the inverse function is unnecessary).
library StockTickMath {
    int24 internal constant MIN_TICK = -887272;
    int24 internal constant MAX_TICK = 887272;

    function getSqrtPriceAtTick(int24 tick) internal pure returns (uint160 sqrtPriceX96) {
        unchecked {
            uint256 absTick = tick < 0 ? uint256(-int256(tick)) : uint256(int256(tick));
            require(absTick <= uint256(int256(MAX_TICK)), "TICK_RANGE");

            uint256 price = absTick & 0x1 != 0 ? 0xfffcb933bd6fad37aa2d162d1a594001 : 0x100000000000000000000000000000000;
            if (absTick & 0x2 != 0) price = (price * 0xfff97272373d413259a46990580e213a) >> 128;
            if (absTick & 0x4 != 0) price = (price * 0xfff2e50f5f656932ef12357cf3c7fdcc) >> 128;
            if (absTick & 0x8 != 0) price = (price * 0xffe5caca7e10e4e61c3624eaa0941cd0) >> 128;
            if (absTick & 0x10 != 0) price = (price * 0xffcb9843d60f6159c9db58835c926644) >> 128;
            if (absTick & 0x20 != 0) price = (price * 0xff973b41fa98c081472e6896dfb254c0) >> 128;
            if (absTick & 0x40 != 0) price = (price * 0xff2ea16466c96a3843ec78b326b52861) >> 128;
            if (absTick & 0x80 != 0) price = (price * 0xfe5dee046a99a2a811c461f1969c3053) >> 128;
            if (absTick & 0x100 != 0) price = (price * 0xfcbe86c7900a88aedcffc83b479aa3a4) >> 128;
            if (absTick & 0x200 != 0) price = (price * 0xf987a7253ac413176f2b074cf7815e54) >> 128;
            if (absTick & 0x400 != 0) price = (price * 0xf3392b0822b70005940c7a398e4b70f3) >> 128;
            if (absTick & 0x800 != 0) price = (price * 0xe7159475a2c29b7443b29c7fa6e889d9) >> 128;
            if (absTick & 0x1000 != 0) price = (price * 0xd097f3bdfd2022b8845ad8f792aa5825) >> 128;
            if (absTick & 0x2000 != 0) price = (price * 0xa9f746462d870fdf8a65dc1f90e061e5) >> 128;
            if (absTick & 0x4000 != 0) price = (price * 0x70d869a156d2a1b890bb3df62baf32f7) >> 128;
            if (absTick & 0x8000 != 0) price = (price * 0x31be135f97d08fd981231505542fcfa6) >> 128;
            if (absTick & 0x10000 != 0) price = (price * 0x9aa508b5b7a84e1c677de54f3e99bc9) >> 128;
            if (absTick & 0x20000 != 0) price = (price * 0x5d6af8dedb81196699c329225ee604) >> 128;
            if (absTick & 0x40000 != 0) price = (price * 0x2216e584f5fa1ea926041bedfe98) >> 128;
            if (absTick & 0x80000 != 0) price = (price * 0x48a170391f7dc42444e8fa2) >> 128;

            if (tick > 0) price = type(uint256).max / price;

            sqrtPriceX96 = uint160((price >> 32) + (price & 0xffffffff == 0 ? 0 : 1));
        }
    }
}

contract AuronStockLaunchpad {
    using StockFullMath for uint256;

    // ---- Fair-launch tokenomics (LOCKED) -----------------------------------
    uint256 public constant TOTAL_SUPPLY = 1_000_000_000e18;
    uint16 public constant LIQUIDITY_BPS = 6_000;
    uint16 public constant AIRDROP_BPS = 500;
    uint16 public constant VESTING_BPS = 1_000;
    uint16 public constant BURN_BPS = 2_500;
    uint256 public constant LIQUIDITY_SUPPLY = (TOTAL_SUPPLY * LIQUIDITY_BPS) / 10_000;
    uint256 public constant AIRDROP_SUPPLY = (TOTAL_SUPPLY * AIRDROP_BPS) / 10_000;
    uint256 public constant VESTING_SUPPLY = (TOTAL_SUPPLY * VESTING_BPS) / 10_000;
    uint256 public constant BURN_SUPPLY = (TOTAL_SUPPLY * BURN_BPS) / 10_000;
    uint16 public constant CREATOR_FEE_SHARE_BPS = 6_500;    // Auron creator fee model 65/35
    uint16 public constant BPS = 10_000;

    // ---- Pool shape (matches AURON_CFG.uniswapV4) --------------------------
    uint24 public constant POOL_FEE = 10_000; // 1%
    int24 public constant TICK_SPACING = 200;
    uint256 private constant Q96 = 1 << 96;

    // ---- v4 PositionManager actions ----------------------------------------
    uint8 private constant ACTION_DECREASE_LIQUIDITY = 0x01;
    uint8 private constant ACTION_MINT_POSITION = 0x02;
    uint8 private constant ACTION_SETTLE_PAIR = 0x0d;
    uint8 private constant ACTION_TAKE_PAIR = 0x11;

    address public immutable poolManager;
    address public immutable positionManager;
    address public immutable permit2;
    address public immutable vaultFactory;

    address public owner;
    address public treasury;

    /// @notice Whitelisted stock quote. `startTick` is the launch price of the
    /// new token expressed as a tick of (quote per token): price = 1.0001^startTick.
    /// Must be a multiple of TICK_SPACING. Deeply negative = token starts cheap.
    struct QuoteConfig {
        bool allowed;
        bool configured; // ever set — keeps allQuotes duplicate-free even for startTick 0
        int24 startTick;
    }

    struct Coin {
        address creator;
        address quote;
        bytes32 poolId;
        uint256 positionId;
        uint64 createdAt;
        bool tokenIsCurrency0;
    }

    struct VaultSet {
        address liquidityVault;
        address airdropVault;
        address vestingVault;
        address burnVault;
    }

    mapping(address => QuoteConfig) public quoteConfig;
    address[] public allQuotes;

    mapping(address => Coin) public coins;
    mapping(address => VaultSet) public vaultsOf;
    address[] public allCoins;

    // claimable LP fees per coin, in (quote, coin-token) units
    mapping(address => mapping(address => uint256)) public claimableQuote;
    mapping(address => mapping(address => uint256)) public claimableToken;

    event QuoteConfigured(address indexed quote, bool allowed, int24 startTick);
    event CoinCreated(
        address indexed token,
        address indexed creator,
        address indexed quote,
        bytes32 poolId,
        uint256 positionId,
        uint160 sqrtPriceX96,
        string name,
        string symbol
    );
    event StockVaultsCreated(
        address indexed token,
        address liquidityVault,
        address airdropVault,
        address vestingVault,
        address burnVault
    );
    event PoolFeesCollected(address indexed token, uint256 quoteAmount, uint256 tokenAmount);
    event FeesClaimed(address indexed token, address indexed account, uint256 quoteAmount, uint256 tokenAmount);
    event TreasuryUpdated(address treasury);
    event OwnershipTransferred(address indexed previousOwner, address indexed nextOwner);

    // simple reentrancy lock
    uint256 private _entered = 1;
    modifier nonReentrant() {
        require(_entered == 1, "REENTRANT");
        _entered = 2;
        _;
        _entered = 1;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "NOT_OWNER");
        _;
    }

    constructor(
        address poolManager_,
        address positionManager_,
        address permit2_,
        address treasury_,
        address vaultFactory_
    ) {
        require(poolManager_ != address(0) && positionManager_ != address(0), "ZERO_V4");
        require(permit2_ != address(0) && treasury_ != address(0) && vaultFactory_ != address(0), "ZERO_ADDR");
        poolManager = poolManager_;
        positionManager = positionManager_;
        permit2 = permit2_;
        vaultFactory = vaultFactory_;
        treasury = treasury_;
        owner = msg.sender;
    }

    // ---- Admin --------------------------------------------------------------

    function setQuote(address quote, bool allowed, int24 startTick) external onlyOwner {
        require(quote != address(0), "ZERO_QUOTE");
        require(startTick % TICK_SPACING == 0, "TICK_SPACING");
        require(startTick > StockTickMath.MIN_TICK + 2 * TICK_SPACING, "TICK_LOW");
        require(startTick < StockTickMath.MAX_TICK - 2 * TICK_SPACING, "TICK_HIGH");
        QuoteConfig storage cfg = quoteConfig[quote];
        if (!cfg.configured) allQuotes.push(quote);
        cfg.configured = true;
        cfg.allowed = allowed;
        cfg.startTick = startTick;
        emit QuoteConfigured(quote, allowed, startTick);
    }

    function setTreasury(address treasury_) external onlyOwner {
        require(treasury_ != address(0), "ZERO_TREASURY");
        treasury = treasury_;
        emit TreasuryUpdated(treasury_);
    }

    function transferOwnership(address next) external onlyOwner {
        require(next != address(0), "ZERO_OWNER");
        emit OwnershipTransferred(owner, next);
        owner = next;
    }

    // ---- Views ---------------------------------------------------------------

    function quoteCount() external view returns (uint256) {
        return allQuotes.length;
    }

    function coinCount() external view returns (uint256) {
        return allCoins.length;
    }

    function poolKeyFor(address token, address quote) public pure returns (IV4PoolManagerMinimal.PoolKey memory key) {
        (address c0, address c1) = uint160(token) < uint160(quote) ? (token, quote) : (quote, token);
        key = IV4PoolManagerMinimal.PoolKey({
            currency0: c0,
            currency1: c1,
            fee: POOL_FEE,
            tickSpacing: TICK_SPACING,
            hooks: address(0)
        });
    }

    // ---- Launch ---------------------------------------------------------------

    /// @notice One-signature fair launch: deploys the token, initializes the
    /// token/stock v4 pool at the configured start price, puts 60% into locked
    /// single-sided liquidity and allocates 5/10/25% to airdrop/vesting/burn.
    function createCoin(
        string calldata name,
        string calldata symbol,
        address quote
    ) external nonReentrant returns (address token) {
        QuoteConfig memory cfg = quoteConfig[quote];
        require(cfg.allowed, "QUOTE_NOT_ALLOWED");

        token = address(new AuronStockCoin(name, symbol, TOTAL_SUPPLY));

        (address liquidityVault, address airdropVault, address vestingVault, address burnVault) =
            IAuronStockVaultFactory(vaultFactory).createVaults(token, msg.sender, address(this));
        vaultsOf[token] = VaultSet(liquidityVault, airdropVault, vestingVault, burnVault);

        require(IERC20Minimal(token).transfer(liquidityVault, LIQUIDITY_SUPPLY), "LIQUIDITY_FUNDING");
        require(IERC20Minimal(token).transfer(airdropVault, AIRDROP_SUPPLY), "AIRDROP_FUNDING");
        require(IERC20Minimal(token).transfer(vestingVault, VESTING_SUPPLY), "VESTING_FUNDING");
        require(IERC20Minimal(token).transfer(burnVault, BURN_SUPPLY), "BURN_FUNDING");
        IAuronStockLiquidityVault(liquidityVault).pullForLiquidity(address(this), LIQUIDITY_SUPPLY);

        IV4PoolManagerMinimal.PoolKey memory key = poolKeyFor(token, quote);
        bool tokenIs0 = key.currency0 == token;

        // Pool tick space prices currency1 in currency0. cfg.startTick prices the
        // TOKEN in the QUOTE, so it flips sign when the token sorts as currency1.
        int24 startTick = tokenIs0 ? cfg.startTick : -cfg.startTick;
        uint160 sqrtPriceX96 = StockTickMath.getSqrtPriceAtTick(startTick);
        IV4PoolManagerMinimal(poolManager).initialize(key, sqrtPriceX96);

        // Single-sided range on the token side of the start price.
        int24 maxTick = (StockTickMath.MAX_TICK / TICK_SPACING) * TICK_SPACING;
        (int24 tickLower, int24 tickUpper) = tokenIs0
            ? (startTick + TICK_SPACING, maxTick)
            : (-maxTick, startTick - TICK_SPACING);

        uint128 liquidity = _singleSidedLiquidity(tokenIs0, tickLower, tickUpper, LIQUIDITY_SUPPLY);
        require(liquidity > 0, "ZERO_LIQUIDITY");

        uint256 positionId = _mintLockedPosition(token, key, tokenIs0, tickLower, tickUpper, liquidity);

        bytes32 poolId = keccak256(abi.encode(key));
        coins[token] = Coin({
            creator: msg.sender,
            quote: quote,
            poolId: poolId,
            positionId: positionId,
            createdAt: uint64(block.timestamp),
            tokenIsCurrency0: tokenIs0
        });
        allCoins.push(token);

        // v4 mint rounding can leave a few wei of supply behind: burn, never sweep.
        uint256 dust = IERC20Minimal(token).balanceOf(address(this));
        if (dust > 0) AuronStockCoin(token).burn(dust);

        emit StockVaultsCreated(token, liquidityVault, airdropVault, vestingVault, burnVault);
        emit CoinCreated(token, msg.sender, quote, poolId, positionId, sqrtPriceX96, name, symbol);
    }

    function _singleSidedLiquidity(
        bool tokenIs0,
        int24 tickLower,
        int24 tickUpper,
        uint256 tokenAmount
    ) private pure returns (uint128 liquidity) {
        uint160 sqrtA = StockTickMath.getSqrtPriceAtTick(tickLower);
        uint160 sqrtB = StockTickMath.getSqrtPriceAtTick(tickUpper);
        uint256 l;
        if (tokenIs0) {
            // LiquidityAmounts.getLiquidityForAmount0
            uint256 intermediate = uint256(sqrtA).mulDiv(sqrtB, Q96);
            l = tokenAmount.mulDiv(intermediate, sqrtB - sqrtA);
        } else {
            // LiquidityAmounts.getLiquidityForAmount1
            l = tokenAmount.mulDiv(Q96, sqrtB - sqrtA);
        }
        require(l <= type(uint128).max, "LIQUIDITY_OVERFLOW");

        // The mint pulls the up-rounded amount for `l`; if that lands 1-2 wei above
        // the allocation, shave liquidity until the requirement fits it.
        while (l > 0 && _amountForLiquidity(tokenIs0, sqrtA, sqrtB, l) > tokenAmount) {
            l -= 1;
        }
        liquidity = uint128(l);
    }

    /// @dev SqrtPriceMath.getAmount0Delta / getAmount1Delta with roundUp=true.
    function _amountForLiquidity(
        bool tokenIs0,
        uint160 sqrtA,
        uint160 sqrtB,
        uint256 l
    ) private pure returns (uint256 amount) {
        if (tokenIs0) {
            uint256 numerator = StockFullMath.mulDivUp(l << 96, sqrtB - sqrtA, sqrtB);
            amount = numerator / sqrtA + (numerator % sqrtA == 0 ? 0 : 1);
        } else {
            amount = StockFullMath.mulDivUp(l, sqrtB - sqrtA, Q96);
        }
    }

    function _mintLockedPosition(
        address token,
        IV4PoolManagerMinimal.PoolKey memory key,
        bool tokenIs0,
        int24 tickLower,
        int24 tickUpper,
        uint128 liquidity
    ) private returns (uint256 positionId) {
        // PositionManager settles through Permit2 (same flow as the audited WETH executor).
        require(IERC20Minimal(token).approve(permit2, LIQUIDITY_SUPPLY), "PERMIT2_APPROVE");
        IPermit2Minimal(permit2).approve(token, positionManager, uint160(LIQUIDITY_SUPPLY), uint48(block.timestamp + 1 hours));

        uint128 amount0Max = tokenIs0 ? uint128(LIQUIDITY_SUPPLY) : 0;
        uint128 amount1Max = tokenIs0 ? 0 : uint128(LIQUIDITY_SUPPLY);

        bytes memory actions = abi.encodePacked(ACTION_MINT_POSITION, ACTION_SETTLE_PAIR);
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(key, tickLower, tickUpper, liquidity, amount0Max, amount1Max, address(this), bytes(""));
        params[1] = abi.encode(key.currency0, key.currency1);

        IV4PositionManagerMinimal posm = IV4PositionManagerMinimal(positionManager);
        positionId = posm.nextTokenId();
        posm.modifyLiquidities(abi.encode(actions, params), block.timestamp + 20 minutes);
        require(posm.ownerOf(positionId) == address(this), "POSITION_NOT_MINTED");

        // The position NFT stays in this contract forever: there is no code path
        // that transfers it out or decreases liquidity beyond fee collection.
    }

    // ---- LP fees (65% creator / 35% treasury, both assets) --------------------

    function collectPoolFees(address token) public nonReentrant returns (uint256 quoteAmount, uint256 tokenAmount) {
        Coin memory c = coins[token];
        require(c.creator != address(0), "UNKNOWN_COIN");

        IV4PoolManagerMinimal.PoolKey memory key = poolKeyFor(token, c.quote);

        uint256 quoteBefore = IERC20Minimal(c.quote).balanceOf(address(this));
        uint256 tokenBefore = IERC20Minimal(token).balanceOf(address(this));

        // Decrease 0 liquidity = collect accrued fees, then take both currencies here.
        bytes memory actions = abi.encodePacked(ACTION_DECREASE_LIQUIDITY, ACTION_TAKE_PAIR);
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(c.positionId, uint256(0), uint128(0), uint128(0), bytes(""));
        params[1] = abi.encode(key.currency0, key.currency1, address(this));
        IV4PositionManagerMinimal(positionManager).modifyLiquidities(abi.encode(actions, params), block.timestamp + 20 minutes);

        quoteAmount = IERC20Minimal(c.quote).balanceOf(address(this)) - quoteBefore;
        tokenAmount = IERC20Minimal(token).balanceOf(address(this)) - tokenBefore;

        if (quoteAmount > 0) {
            uint256 creatorQ = (quoteAmount * CREATOR_FEE_SHARE_BPS) / BPS;
            claimableQuote[token][c.creator] += creatorQ;
            claimableQuote[token][treasury] += quoteAmount - creatorQ;
        }
        if (tokenAmount > 0) {
            uint256 creatorT = (tokenAmount * CREATOR_FEE_SHARE_BPS) / BPS;
            claimableToken[token][c.creator] += creatorT;
            claimableToken[token][treasury] += tokenAmount - creatorT;
        }
        emit PoolFeesCollected(token, quoteAmount, tokenAmount);
    }

    function claimFees(address token) public nonReentrant returns (uint256 quoteAmount, uint256 tokenAmount) {
        Coin memory c = coins[token];
        require(c.creator != address(0), "UNKNOWN_COIN");
        quoteAmount = claimableQuote[token][msg.sender];
        tokenAmount = claimableToken[token][msg.sender];
        require(quoteAmount > 0 || tokenAmount > 0, "NOTHING_TO_CLAIM");
        claimableQuote[token][msg.sender] = 0;
        claimableToken[token][msg.sender] = 0;
        if (quoteAmount > 0) require(IERC20Minimal(c.quote).transfer(msg.sender, quoteAmount), "QUOTE_TRANSFER");
        if (tokenAmount > 0) require(IERC20Minimal(token).transfer(msg.sender, tokenAmount), "TOKEN_TRANSFER");
        emit FeesClaimed(token, msg.sender, quoteAmount, tokenAmount);
    }

    /// @notice Creator convenience: harvest the LP and claim in one signature.
    function collectAndClaim(address token) external returns (uint256 quoteAmount, uint256 tokenAmount) {
        collectPoolFees(token);
        return claimFees(token);
    }

    function pendingFees(address token, address account) external view returns (uint256 quoteAmount, uint256 tokenAmount) {
        return (claimableQuote[token][account], claimableToken[token][account]);
    }

    function lpIsLocked(address token) external view returns (bool) {
        Coin memory c = coins[token];
        if (c.creator == address(0) || c.positionId == 0) return false;
        return IV4PositionManagerMinimal(positionManager).ownerOf(c.positionId) == address(this);
    }
}
