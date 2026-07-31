/* ============================================================
   Auron FAIR STOCKS — trade engine (Uniswap v4 UniversalRouter)
   - Stocks (GME, AAPL, ...) are bought with native ETH through the
     chain's UniversalRouter; routes come from stockTokens.json and are
     re-quoted live so the cheapest live pool always wins.
   - Stock-paired coins (AuronStockLaunchpad launches) are bought with
     ETH via one extra hop (ETH -> ... -> stock -> coin) and sold back
     to native ETH the same way in reverse.
   - createStockCoin() is the one-signature fair launch on the
     AuronStockLaunchpad (60% locked LP + 5/10/25% V20 vaults).

   IMPORTANT: Robinhood Chain's UniversalRouter is a MODIFIED fork —
   ExactInputParams carries an extra `uint256[] minHopPriceX36` field
   between `path` and `amountIn`. Omitting it reverts with empty 0x.
   The V4Quoter is NOT modified (standard structs).
   Exposed as window.AuronStockTrade.
   ============================================================ */
import {
  createPublicClient, createWalletClient, custom, http,
  parseEther, formatUnits, parseAbi, parseEventLogs,
  encodeAbiParameters, encodeFunctionData
} from '/assets/js/vendor/viem-2.js?v=2260716';
import { defineChain } from '/assets/js/vendor/viem-2.js?v=2260716';
import { AURON_CFG } from './config.js?v=20260730mainnet2';
import { requireSession, getProvider as getSharedProvider, subscribe as subscribeWalletSession } from '../core/wallet-session.js?v=20260730mainnet2';

const chain = defineChain({ id: Number(AURON_CFG.chainId), name: AURON_CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [AURON_CFG.rpc] } }, blockExplorers: { default: { name: 'Explorer', url: AURON_CFG.explorer } } });
const V4 = AURON_CFG.uniswapV4;
const ZERO = '0x0000000000000000000000000000000000000000';
const UR = V4.universalRouter;
const PERMIT2 = V4.permit2;
const QUOTER = V4.quoter;

// AuronStockLaunchpad pool shape (LOCKED constants in the contract)
const COIN_FEE = 10000;
const COIN_TICK_SPACING = 200;

const publicClient = createPublicClient({ chain, transport: http(AURON_CFG.rpc) });
let walletClient = null;
let account = null;

const SESSION_CHAIN = { id: chain.id, hex: `0x${chain.id.toString(16)}`, name: AURON_CFG.chainName, rpc: AURON_CFG.rpc, explorer: AURON_CFG.explorer };

async function connect() {
  const { provider, address } = await requireSession(SESSION_CHAIN);
  walletClient = createWalletClient({ chain, transport: custom(provider) });
  account = address;
  return account;
}
subscribeWalletSession(({ address, provider }) => {
  account = address || null;
  if (provider) walletClient = createWalletClient({ chain, transport: custom(provider) });
});
const _initialProvider = getSharedProvider();
if (_initialProvider) walletClient = createWalletClient({ chain, transport: custom(_initialProvider) });

/* ---------------- ABIs ---------------- */
const ERC20_ABI = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address, address) view returns (uint256)',
  'function approve(address, uint256) returns (bool)',
  'function totalSupply() view returns (uint256)',
  'function decimals() view returns (uint8)'
]);
const STATE_VIEW_ABI = parseAbi([
  'function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96,int24 tick,uint24 protocolFee,uint24 lpFee)'
]);
const POSITION_VIEW_ABI = parseAbi([
  'function getPositionLiquidity(uint256 tokenId) view returns (uint128 liquidity)',
  'function positionInfo(uint256 tokenId) view returns (uint256 info)'
]);
const PERMIT2_ABI = parseAbi([
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
  'function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)'
]);
const LAUNCHPAD_ABI = parseAbi([
  'function createCoin(string name, string symbol, address quote) returns (address token)',
  'function coins(address token) view returns (address creator, address quote, bytes32 poolId, uint256 positionId, uint64 createdAt, bool tokenIsCurrency0)',
  'function vaultsOf(address token) view returns (address liquidityVault, address airdropVault, address vestingVault, address burnVault)',
  'function quoteConfig(address quote) view returns (bool allowed, bool configured, int24 startTick)',
  'function pendingFees(address token, address account) view returns (uint256 quoteAmount, uint256 tokenAmount)',
  'function collectAndClaim(address token) returns (uint256 quoteAmount, uint256 tokenAmount)',
  'function lpIsLocked(address token) view returns (bool)',
  'event CoinCreated(address indexed token, address indexed creator, address indexed quote, bytes32 poolId, uint256 positionId, uint160 sqrtPriceX96, string name, string symbol)'
]);
const PATHKEY_COMPONENTS = [
  { name: 'intermediateCurrency', type: 'address' },
  { name: 'fee', type: 'uint24' },
  { name: 'tickSpacing', type: 'int24' },
  { name: 'hooks', type: 'address' },
  { name: 'hookData', type: 'bytes' }
];
const QUOTER_ABI = [{
  name: 'quoteExactInput', type: 'function', stateMutability: 'nonpayable',
  inputs: [{ type: 'tuple', name: 'params', components: [
    { name: 'exactCurrency', type: 'address' },
    { name: 'path', type: 'tuple[]', components: PATHKEY_COMPONENTS },
    { name: 'exactAmount', type: 'uint128' }
  ] }],
  outputs: [{ name: 'amountOut', type: 'uint256' }, { name: 'gasEstimate', type: 'uint256' }]
}];

/* ---------------- helpers ---------------- */
const _lower = (a) => String(a || '').toLowerCase();
const _isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(String(a || ''));
const hop = (currency, fee, tickSpacing) => ({ intermediateCurrency: currency, fee, tickSpacing, hooks: ZERO, hookData: '0x' });

function stockLaunchpad() {
  const a = AURON_CFG.stockLaunchpad;
  return (_isAddr(a) && !/^0x0+$/.test(a)) ? a : null;
}

async function _stocksData() {
  if (!window.AuronStocks) throw new Error('AuronStocks loader missing (load /assets/js/data/stocks.js first)');
  return window.AuronStocks.load();
}
async function _stock(symbolOrAddr) {
  const key = _lower(symbolOrAddr);
  const d = await _stocksData();
  const s = d.tokens.find((t) => _lower(t.symbol) === key || _lower(t.address) === key);
  if (!s) throw new Error('Unknown stock: ' + symbolOrAddr);
  return s;
}

// candidate ETH -> stock paths from baked routes (best-first, all re-quoted live)
async function _ethToStockPaths(stock) {
  const d = await _stocksData();
  const usdg = d.swap && d.swap.usdg;
  const uHop = (d.swap && d.swap.usdgHop) || { fee: 500, tickSpacing: 10 };
  const out = [];
  for (const r of stock.routes || []) {
    if (r.kind === 'direct') out.push([hop(stock.address, r.fee, r.tickSpacing)]);
    else if (usdg) out.push([hop(usdg, uHop.fee, uHop.tickSpacing), hop(stock.address, r.fee, r.tickSpacing)]);
  }
  if (!out.length) out.push([hop(stock.address, 50000, 1000)]); // universal deep-liquidity fallback
  return out;
}
// reversed: stock -> ... -> native ETH
function _reversePathToEth(stock, forwardPath, usdg, uHop) {
  if (forwardPath.length === 1) return [hop(ZERO, forwardPath[0].fee, forwardPath[0].tickSpacing)];
  return [hop(usdg, forwardPath[1].fee, forwardPath[1].tickSpacing), hop(ZERO, uHop.fee, uHop.tickSpacing)];
}

async function _quotePath(currencyIn, path, amountIn) {
  try {
    const { result } = await publicClient.simulateContract({
      address: QUOTER, abi: QUOTER_ABI, functionName: 'quoteExactInput',
      args: [{ exactCurrency: currencyIn, path, exactAmount: amountIn }]
    });
    const out = Array.isArray(result) ? result[0] : (result.amountOut ?? 0n);
    return out > 0n ? out : 0n;
  } catch (_) { return 0n; }
}

async function _bestPath(currencyIn, paths, amountIn) {
  let best = null;
  for (const p of paths) {
    const out = await _quotePath(currencyIn, p, amountIn);
    if (out > 0n && (!best || out > best.out)) best = { path: p, out };
  }
  return best;
}

/* UR execute() calldata: V4_SWAP with the Robinhood minHopPriceX36 field */
function _encodeUrSwap(currencyIn, path, amountIn, minOut, currencyOut) {
  const swapParams = encodeAbiParameters(
    [{ type: 'tuple', components: [
      { name: 'currencyIn', type: 'address' },
      { name: 'path', type: 'tuple[]', components: PATHKEY_COMPONENTS },
      { name: 'minHopPriceX36', type: 'uint256[]' },
      { name: 'amountIn', type: 'uint128' },
      { name: 'amountOutMinimum', type: 'uint128' }
    ] }],
    [{ currencyIn, path, minHopPriceX36: [], amountIn, amountOutMinimum: minOut }]
  );
  const settleParams = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [currencyIn, amountIn]);
  const takeParams = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [currencyOut, minOut]);
  const actions = '0x070c0f'; // SWAP_EXACT_IN, SETTLE_ALL, TAKE_ALL
  const v4Input = encodeAbiParameters([{ type: 'bytes' }, { type: 'bytes[]' }], [actions, [swapParams, settleParams, takeParams]]);
  return encodeFunctionData({
    abi: parseAbi(['function execute(bytes commands, bytes[] inputs, uint256 deadline) payable']),
    functionName: 'execute',
    args: ['0x10', [v4Input], BigInt(Math.floor(Date.now() / 1000) + 600)]
  });
}

const withSlippage = (x, pct) => x - (x * BigInt(Math.round(Number(pct) * 100)) / 10000n);

async function _sendUrSwap({ currencyIn, path, amountIn, minOut, currencyOut, value }) {
  if (!account) await connect();
  const data = _encodeUrSwap(currencyIn, path, amountIn, minOut, currencyOut);
  const hash = await walletClient.sendTransaction({ account, chain, to: UR, data, value: value || 0n, gas: 2000000n });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Swap reverted');
  return { hash, receipt };
}

// ERC20 input through the UR needs Permit2 (token -> Permit2 -> router)
async function _ensurePermit2(token, amount) {
  const allow = await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'allowance', args: [account, PERMIT2] });
  if (allow < amount) {
    const h = await walletClient.writeContract({ account, chain, address: token, abi: ERC20_ABI, functionName: 'approve', args: [PERMIT2, 2n ** 256n - 1n] });
    await publicClient.waitForTransactionReceipt({ hash: h });
  }
  const [p2amt, p2exp] = await publicClient.readContract({ address: PERMIT2, abi: PERMIT2_ABI, functionName: 'allowance', args: [account, token, UR] });
  if (p2amt < amount || p2exp <= Math.floor(Date.now() / 1000)) {
    const h = await walletClient.writeContract({ account, chain, address: PERMIT2, abi: PERMIT2_ABI, functionName: 'approve', args: [token, UR, 2n ** 160n - 1n, 281474976710655n] });
    await publicClient.waitForTransactionReceipt({ hash: h });
  }
}

/* ================= PUBLIC API ================= */

// --- stocks (ETH -> stock) ---
async function quoteStockBuy(stockKey, ethAmount) {
  const s = await _stock(stockKey);
  const amountIn = parseEther(String(ethAmount));
  const best = await _bestPath(ZERO, await _ethToStockPaths(s), amountIn);
  return best ? { amountOut: best.out, path: best.path, stock: s } : { amountOut: 0n, path: null, stock: s };
}

async function buyStock({ stock, ethAmount, slippagePct = 3 }) {
  const q = await quoteStockBuy(stock, ethAmount);
  if (!q.path || q.amountOut === 0n) throw new Error('No live route for ' + (q.stock && q.stock.symbol));
  const amountIn = parseEther(String(ethAmount));
  const minOut = withSlippage(q.amountOut, slippagePct);
  const r = await _sendUrSwap({ currencyIn: ZERO, path: q.path, amountIn, minOut, currencyOut: q.stock.address, value: amountIn });
  return { ...r, estOut: q.amountOut, stock: q.stock };
}

// --- stock-paired coins (AuronStockLaunchpad) ---
async function quoteCoinBuy(coin, quoteStockKey, ethAmount) {
  const s = await _stock(quoteStockKey);
  const amountIn = parseEther(String(ethAmount));
  const stockPaths = await _ethToStockPaths(s);
  const paths = stockPaths.map((p) => [...p, hop(coin, COIN_FEE, COIN_TICK_SPACING)]);
  const best = await _bestPath(ZERO, paths, amountIn);
  return best ? { amountOut: best.out, path: best.path, stock: s } : { amountOut: 0n, path: null, stock: s };
}

async function buyCoin({ coin, quoteStock, ethAmount, slippagePct = 5 }) {
  const q = await quoteCoinBuy(coin, quoteStock, ethAmount);
  if (!q.path || q.amountOut === 0n) throw new Error('No live route for this coin');
  const amountIn = parseEther(String(ethAmount));
  const minOut = withSlippage(q.amountOut, slippagePct);
  const r = await _sendUrSwap({ currencyIn: ZERO, path: q.path, amountIn, minOut, currencyOut: coin, value: amountIn });
  return { ...r, estOut: q.amountOut };
}

async function quoteCoinSell(coin, quoteStockKey, tokenAmount) {
  const s = await _stock(quoteStockKey);
  const d = await _stocksData();
  const amountIn = parseEther(String(tokenAmount));
  const stockPaths = await _ethToStockPaths(s);
  const paths = stockPaths.map((p) => [hop(s.address, COIN_FEE, COIN_TICK_SPACING), ..._reversePathToEth(s, p, d.swap && d.swap.usdg, (d.swap && d.swap.usdgHop) || { fee: 500, tickSpacing: 10 })]);
  const best = await _bestPath(coin, paths, amountIn);
  return best ? { amountOut: best.out, path: best.path, stock: s } : { amountOut: 0n, path: null, stock: s };
}

async function sellCoin({ coin, quoteStock, tokenAmount, slippagePct = 5 }) {
  if (!account) await connect();
  const q = await quoteCoinSell(coin, quoteStock, tokenAmount);
  if (!q.path || q.amountOut === 0n) throw new Error('No live route for this coin');
  const amountIn = parseEther(String(tokenAmount));
  await _ensurePermit2(coin, amountIn);
  const minOut = withSlippage(q.amountOut, slippagePct);
  const r = await _sendUrSwap({ currencyIn: coin, path: q.path, amountIn, minOut, currencyOut: ZERO });
  return { ...r, estOut: q.amountOut };
}

// --- fair launch (one signature, gas only) ---
async function createStockCoin({ name, symbol, quote }) {
  const lp = stockLaunchpad();
  if (!lp) throw new Error('Stock launchpad address is not set (run bring-up / deploy-stock-launchpad).');
  const s = await _stock(quote);
  if (!account) await connect();
  const hash = await walletClient.writeContract({
    account, chain, address: lp, abi: LAUNCHPAD_ABI,
    functionName: 'createCoin', args: [name, symbol, s.address], gas: 8000000n
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('createCoin reverted');
  const [ev] = parseEventLogs({ abi: LAUNCHPAD_ABI, logs: receipt.logs, eventName: 'CoinCreated' });
  const token = ev && ev.args.token;
  const v = token ? await publicClient.readContract({ address: lp, abi: LAUNCHPAD_ABI, functionName: 'vaultsOf', args: [token] }) : [];
  return { hash, receipt, token, positionId: ev && ev.args.positionId, quote: s, vaults: {
    liquidityVault: v[0] || null, airdropVault: v[1] || null, vestingVault: v[2] || null, burnVault: v[3] || null
  } };
}

async function coinInfo(token) {
  const lp = stockLaunchpad();
  if (!lp || !_isAddr(token)) return null;
  try {
    const c = await publicClient.readContract({ address: lp, abi: LAUNCHPAD_ABI, functionName: 'coins', args: [token] });
    const creator = c[0];
    if (!creator || /^0x0+$/.test(creator)) return null;
    const v = await publicClient.readContract({ address: lp, abi: LAUNCHPAD_ABI, functionName: 'vaultsOf', args: [token] });
    return { creator, quote: c[1], poolId: c[2], positionId: c[3], createdAt: Number(c[4]), tokenIsCurrency0: c[5],
      vaults: { liquidityVault: v[0], airdropVault: v[1], vestingVault: v[2], burnVault: v[3] } };
  } catch (_) { return null; }
}

// Live valuation for Fair Stock coins. The coin/stock pool price comes from v4
// slot0, while the paired stock's USD value is derived from its live ETH route.
async function coinStats(token, quoteStockKey) {
  const out = { priceEth: 0, priceUsd: 0, quoteUsd: 0, supply: 0, mcUsd: 0, fdvUsd: 0, liquidityUsd: 0, source: 'fair-stock-v4', ok: false };
  try {
    const info = await coinInfo(token);
    if (!info) return out;
    const stock = await _stock(quoteStockKey || info.quote);
    const sampleEth = parseEther('0.0001');
    const stockRoute = await _bestPath(ZERO, await _ethToStockPaths(stock), sampleEth);
    if (!stockRoute || stockRoute.out <= 0n) return out;

    const [slot, coinDecimalsRaw, quoteDecimalsRaw, supplyRaw, positionLiquidity, packedInfo] = await Promise.all([
      publicClient.readContract({ address: V4.stateView, abi: STATE_VIEW_ABI, functionName: 'getSlot0', args: [info.poolId] }),
      publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'decimals' }),
      publicClient.readContract({ address: info.quote, abi: ERC20_ABI, functionName: 'decimals' }),
      publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'totalSupply' }),
      publicClient.readContract({ address: V4.positionManager, abi: POSITION_VIEW_ABI, functionName: 'getPositionLiquidity', args: [BigInt(info.positionId)] }),
      publicClient.readContract({ address: V4.positionManager, abi: POSITION_VIEW_ABI, functionName: 'positionInfo', args: [BigInt(info.positionId)] })
    ]);

    const coinDecimals = Number(coinDecimalsRaw);
    const quoteDecimals = Number(quoteDecimalsRaw);
    const stockPerEth = Number(formatUnits(stockRoute.out, quoteDecimals)) / 0.0001;
    const ethUsd = (typeof window !== 'undefined' && window.AuronEthUsd) ? (+window.AuronEthUsd() || 0) : 0;
    if (!(stockPerEth > 0) || !(ethUsd > 0)) return out;
    out.quoteUsd = ethUsd / stockPerEth;

    const sqrtX96 = BigInt(slot.sqrtPriceX96 ?? slot[0] ?? 0n);
    if (sqrtX96 <= 0n) return out;
    const sqrtPrice = Number(sqrtX96) / (2 ** 96);
    const currency0Decimals = info.tokenIsCurrency0 ? coinDecimals : quoteDecimals;
    const currency1Decimals = info.tokenIsCurrency0 ? quoteDecimals : coinDecimals;
    const humanCurrency1Per0 = (sqrtPrice * sqrtPrice) * Math.pow(10, currency0Decimals - currency1Decimals);
    const quotePerCoin = info.tokenIsCurrency0 ? humanCurrency1Per0 : (humanCurrency1Per0 > 0 ? 1 / humanCurrency1Per0 : 0);

    out.priceUsd = quotePerCoin * out.quoteUsd;
    out.priceEth = out.priceUsd / ethUsd;
    out.supply = Number(formatUnits(supplyRaw, coinDecimals));
    out.fdvUsd = out.priceUsd * out.supply;
    out.mcUsd = out.fdvUsd;

    const packed = BigInt(packedInfo || 0n);
    const signed24 = (value) => { const n = Number(value & 0xffffffn); return (n & 0x800000) ? n - 0x1000000 : n; };
    const tickLower = signed24(packed >> 8n);
    const tickUpper = signed24(packed >> 32n);
    const sqrtA = Math.pow(1.0001, tickLower / 2);
    const sqrtB = Math.pow(1.0001, tickUpper / 2);
    const L = Number(positionLiquidity || 0n);
    let amount0 = 0;
    let amount1 = 0;
    if (sqrtPrice <= sqrtA) amount0 = L * (sqrtB - sqrtA) / (sqrtA * sqrtB);
    else if (sqrtPrice < sqrtB) {
      amount0 = L * (sqrtB - sqrtPrice) / (sqrtPrice * sqrtB);
      amount1 = L * (sqrtPrice - sqrtA);
    } else amount1 = L * (sqrtB - sqrtA);
    amount0 /= Math.pow(10, currency0Decimals);
    amount1 /= Math.pow(10, currency1Decimals);
    const coinAmount = info.tokenIsCurrency0 ? amount0 : amount1;
    const quoteAmount = info.tokenIsCurrency0 ? amount1 : amount0;
    out.liquidityUsd = Math.max(0, coinAmount * out.priceUsd + quoteAmount * out.quoteUsd);
    out.ok = Number.isFinite(out.priceUsd) && out.priceUsd > 0;
    return out;
  } catch (error) {
    console.warn('[AuronStockTrade] coinStats failed', error && (error.shortMessage || error.message) || error);
    return out;
  }
}

async function isStockQuoteAllowed(stockKey) {
  const lp = stockLaunchpad();
  if (!lp) return false;
  try {
    const s = await _stock(stockKey);
    const cfg = await publicClient.readContract({ address: lp, abi: LAUNCHPAD_ABI, functionName: 'quoteConfig', args: [s.address] });
    return !!cfg[0];
  } catch (_) { return false; }
}

async function pendingFees(token, who) {
  const lp = stockLaunchpad();
  if (!lp) return { quoteAmount: 0n, tokenAmount: 0n };
  const [q, t] = await publicClient.readContract({ address: lp, abi: LAUNCHPAD_ABI, functionName: 'pendingFees', args: [token, who || account] });
  return { quoteAmount: q, tokenAmount: t };
}

// What collectAndClaim would pay `who` right now (harvests fresh LP fees + already-split
// share, in one simulated tx). Zeros when there is nothing to claim.
async function previewCollectAndClaim(token, who) {
  const lp = stockLaunchpad();
  const from = who || account;
  if (!lp || !_isAddr(from)) return { quoteAmount: 0n, tokenAmount: 0n };
  try {
    const { result } = await publicClient.simulateContract({
      account: from, address: lp, abi: LAUNCHPAD_ABI, functionName: 'collectAndClaim', args: [token]
    });
    return { quoteAmount: result[0], tokenAmount: result[1] };
  } catch (_) { return { quoteAmount: 0n, tokenAmount: 0n }; }
}

async function lpIsLocked(token) {
  const lp = stockLaunchpad();
  if (!lp || !_isAddr(token)) return false;
  try { return await publicClient.readContract({ address: lp, abi: LAUNCHPAD_ABI, functionName: 'lpIsLocked', args: [token] }); }
  catch (_) { return false; }
}

async function collectAndClaim(token) {
  const lp = stockLaunchpad();
  if (!lp) throw new Error('Stock launchpad address is not set.');
  if (!account) await connect();
  const hash = await walletClient.writeContract({ account, chain, address: lp, abi: LAUNCHPAD_ABI, functionName: 'collectAndClaim', args: [token], gas: 2000000n });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { hash, receipt };
}

window.AuronStockTrade = {
  ready: () => !!stockLaunchpad(),
  connect,
  getAccount: () => account,
  listStocks: () => _stocksData().then((d) => d.tokens.slice()),
  quoteStockBuy, buyStock,
  quoteCoinBuy, buyCoin,
  quoteCoinSell, sellCoin,
  createStockCoin, coinInfo, coinStats, isStockQuoteAllowed,
  pendingFees, previewCollectAndClaim, collectAndClaim, lpIsLocked,
  format: (x, dec = 18) => formatUnits(x, dec)
};
console.log('[AuronStockTrade] ready. launchpad:', stockLaunchpad() || '(not set)');
