/* ============================================================
   Auron Web3 - Uniswap v4 + AuronHook (fee enforced), LP LOCK PERMANEN.
   - buy / sell  : via AuronV4SwapRouter (native v4 swap)
   Token creation runs through the atomic V20 orchestrator in auronhood.js.
   Used by modals.js via window.AuronWeb3. Wallet: injected (MetaMask).
   ============================================================ */
import {
  createPublicClient, createWalletClient, custom, http,
  parseEther, formatEther, parseUnits, parseAbi
} from '/assets/js/vendor/viem-2.js?v=2260716';
import { defineChain } from '/assets/js/vendor/viem-2.js?v=2260716';
import { AURON_CFG } from './config.js?v=20260730mainnet2';
import { requireSession, getProvider as getSharedProvider, subscribe as subscribeWalletSession } from '../core/wallet-session.js?v=20260730mainnet2';

const baseSepolia = defineChain({ id: Number(AURON_CFG.chainId), name: AURON_CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [AURON_CFG.rpc] } }, blockExplorers: { default: { name: 'Explorer', url: AURON_CFG.explorer } } });

const V4 = AURON_CFG.uniswapV4;

const ERC20_ABI = parseAbi([
  'function approve(address spender, uint256 value) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address account) view returns (uint256)',
  'function totalSupply() view returns (uint256)',
  'function transfer(address to, uint256 value) returns (bool)',
  'function decimals() view returns (uint8)'
]);
const ROUTER_ABI = parseAbi([
  'function buy(address token, uint256 minOut, address to) payable returns (uint256)',
  'function sell(address token, uint256 amountIn, uint256 minOut, address to) returns (uint256)'
]);
const AIRDROP_ABI = parseAbi([
  'function claim(address account, uint256 cumulativeAmount, bytes32[] proof)',
  'function claimIndexed(uint256 index, address account, uint256 amount, bytes32[] proof)',
  'function claimable(address account, uint256 cumulativeAmount) view returns (uint256)',
  'function claimed(address account) view returns (uint256)',
  'function merkleRoot() view returns (bytes32)',
  'function claimRoot() view returns (bytes32)',
  'function token() view returns (address)',
  'function claimsOpen() view returns (bool)',
  'function claimsStart() view returns (uint64)',
  'function claimsURI() view returns (string)',
  'function setClaimRoot(bytes32 root, string uri)',
  'function setRoot(bytes32 root)',
  'function owner() view returns (address)'
]);
// v4 Quoter (nested tuple -> use ABI JSON, not parseAbi)
const QUOTER_ABI = [{
  type: 'function', name: 'quoteExactInputSingle', stateMutability: 'nonpayable',
  inputs: [{ name: 'params', type: 'tuple', components: [
    { name: 'poolKey', type: 'tuple', components: [
      { name: 'currency0', type: 'address' },
      { name: 'currency1', type: 'address' },
      { name: 'fee', type: 'uint24' },
      { name: 'tickSpacing', type: 'int24' },
      { name: 'hooks', type: 'address' }
    ] },
    { name: 'zeroForOne', type: 'bool' },
    { name: 'exactAmount', type: 'uint128' },
    { name: 'hookData', type: 'bytes' }
  ] }],
  outputs: [
    { name: 'amountOut', type: 'uint256' },
    { name: 'gasEstimate', type: 'uint256' }
  ]
}];
const STATE_VIEW_ABI = parseAbi([
  'function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96,int24 tick,uint24 protocolFee,uint24 lpFee)'
]);
const POSITION_VIEW_ABI = parseAbi([
  'function getPositionLiquidity(uint256 tokenId) view returns (uint128 liquidity)',
  'function positionInfo(uint256 tokenId) view returns (uint256 info)'
]);

const VAULT_REGISTRY_ABI = parseAbi([
  'function liquidityOf(address token) view returns ((bool active,address quoteToken,address poolManager,address positionManager,address hook,bytes32 poolId,uint256 positionId,uint24 fee,int24 tickSpacing,uint64 activatedAt))'
]);

const Auronhood_VAULT_REGISTRY_FULL_ABI = parseAbi([
  'function vaultsOf(address token) view returns ((address liquidityVault,address airdropVault,address vestingVault,address burnVault))'
]);
const Auronhood_BURN_VAULT_ABI = parseAbi([
  'function token() view returns (address)',
  'function startsAt() view returns (uint64)',
  'function epochLength() view returns (uint32)',
  'function firstBurnBps() view returns (uint16)',
  'function scheduledBurnBps() view returns (uint16)',
  'function finalEpoch() view returns (uint16)',
  'function nextBurnAt() view returns (uint256)',
  'function currentBurnEpoch() view returns (uint32)',
  'function executedEpochs() view returns (uint32)',
  'function totalBurned() view returns (uint256)',
  'function remainingBurnVault() view returns (uint256)',
  'function nextBurnAmount(uint16 ignored) view returns (uint256 amount,uint16 appliedBps)',
  'function executeScheduledBurn() returns (uint256 amount)'
]);
const BONDING_GRADUATION_ABI = parseAbi([
  'function graduationReady() view returns (bool)',
  'function graduated() view returns (bool)',
  'function graduatedToken() view returns (address)',
  'function owner() view returns (address)',
  'function recordAuronhoodGraduation(address token,address liquidityVault,address vestingVault,address airdropVault,address burnVault)'
]);
const ZERO_ADDR = '0x0000000000000000000000000000000000000000';
const _liqCache = new Map();
function _isAddr(v) { return /^0x[0-9a-fA-F]{40}$/.test(String(v || '')); }
function _lower(v) { return String(v || '').toLowerCase(); }
function _addrLt(a, b) { return BigInt(a) < BigInt(b); }
function _auronhoodRegistry() {
  return (AURON_CFG.auronhood && AURON_CFG.auronhood.phase2 && AURON_CFG.auronhood.phase2.vaults && AURON_CFG.auronhood.phase2.vaults.registry) || '';
}
function _auronhoodLiqCfg() {
  return (AURON_CFG.auronhood && AURON_CFG.auronhood.phase2 && AURON_CFG.auronhood.phase2.liquidity) || {};
}

const publicClient = createPublicClient({ chain: baseSepolia, transport: http(AURON_CFG.rpc) });
let walletClient = null;
let account = null;

const SESSION_CHAIN = {
  id: baseSepolia.id,
  hex: `0x${baseSepolia.id.toString(16)}`,
  name: AURON_CFG.chainName,
  rpc: AURON_CFG.rpc,
  explorer: AURON_CFG.explorer
};

async function ensureTestnet() {
  const session = await requireSession(SESSION_CHAIN);
  account = session.address;
  return session.provider;
}

function getAccount() { return account; }
function _auronhoodRecordFor(token) {
  try {
    const auronhood = window.Auronhood;
    if (!auronhood || !auronhood.getRecord) return null;
    return auronhood.getRecord(String(token || '').toLowerCase());
  } catch (_) { return null; }
}
function _auronhoodTradingReason(token) {
  try {
    const auronhood = window.Auronhood;
    const rec = _auronhoodRecordFor(token);
    if (!auronhood || !auronhood.tradingLockReason || !rec) return '';
    const t = { auronhood: true, address: token, launchStage: rec.launchStage, mainnetTokenAddress: rec.mainnet && rec.mainnet.tokenAddress, liquidityActive: !!(rec.liquidity && rec.liquidity.active), liquidityPool: rec.liquidity && rec.liquidity.pool };
    return auronhood.tradingLockReason(t) || '';
  } catch (_) { return ''; }
}
async function auronhoodLiquidityState(token) {
  token = String(token || '').trim();
  if (!_isAddr(token)) return { active: false };
  const cached = _liqCache.get(_lower(token));
  if (cached && Date.now() - cached.ts < 15000) return cached.state;
  let state = { active: false };
  try {
    const registry = _auronhoodRegistry();
    if (_isAddr(registry) && !/^0x0{40}$/i.test(registry)) {
      const x = await publicClient.readContract({ address: registry, abi: VAULT_REGISTRY_ABI, functionName: 'liquidityOf', args: [token] });
      state = {
        active: !!(x.active ?? x[0]),
        quoteToken: x.quoteToken || x[1] || V4.weth,
        poolManager: x.poolManager || x[2] || V4.poolManager,
        positionManager: x.positionManager || x[3] || V4.positionManager,
        hook: x.hook || x[4] || ZERO_ADDR,
        poolId: x.poolId || x[5] || '',
        positionId: String(x.positionId || x[6] || '0'),
        fee: Number(x.fee || x[7] || V4.lpFeeTier || 10000),
        tickSpacing: Number(x.tickSpacing || x[8] || V4.tickSpacing || 200),
        activatedAt: Number(x.activatedAt || x[9] || 0)
      };
    }
  } catch (_) {}
  _liqCache.set(_lower(token), { ts: Date.now(), state });
  return state;
}
async function _requireAuronhoodTradingAsync(token) {
  const reason = _auronhoodTradingReason(token);
  if (!reason) return;
  const st = await auronhoodLiquidityState(token);
  if (st && st.active) return;
  throw new Error(reason);
}

// Called by privy-react.js so the swap engine shares the SAME connected wallet.
function setProvider(provider, addr) {
  if (!provider) return account;
  walletClient = createWalletClient({ chain: baseSepolia, transport: custom(provider) });
  if (addr) account = addr;
  return account;
}

async function connect() {
  const { provider, address } = await requireSession(SESSION_CHAIN);
  walletClient = createWalletClient({ chain: baseSepolia, transport: custom(provider) });
  account = address;
  return account;
}

subscribeWalletSession(({ address, provider }) => {
  account = address || null;
  if (provider) walletClient = createWalletClient({ chain: baseSepolia, transport: custom(provider) });
});
const initialSharedProvider = getSharedProvider();
if (initialSharedProvider) walletClient = createWalletClient({ chain: baseSepolia, transport: custom(initialSharedProvider) });

/* ============================================================
   Image compression (client-side) before uploading to R2.
   - Full     : resize max 1920px on the longest side, WebP q0.90 (desktop HD, lightweight)
   - Thumbnail: resize max 640px, WebP q0.84 (sharp grid, still fast)
   GIF & SVG are passed through as-is (so animation/vectors aren't broken).
   Downscale-only: small images are NOT upscaled (so they don't get blurry).
   ============================================================ */
const _PASSTHROUGH_TYPES = { 'image/gif': true, 'image/svg+xml': true };

function _fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('read failed'));
    r.readAsDataURL(file);
  });
}

function _loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = src;
  });
}

function _canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    if (canvas.toBlob) { canvas.toBlob((b) => resolve(b), type, quality); return; }
    try {
      const durl = canvas.toDataURL(type, quality);
      const bin = atob(durl.split(',')[1]);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      resolve(new Blob([arr], { type }));
    } catch (_) { resolve(null); }
  });
}

// Resize (downscale-only) to maxSize on the longest side, encode WebP. Returns a Blob.
// If anything fails, return the original file so the upload still proceeds.
async function compressToWebp(file, maxSize = 1920, quality = 0.90) {
  if (!file || _PASSTHROUGH_TYPES[file.type]) return file;
  let img;
  try { img = await _loadImage(await _fileToDataUrl(file)); }
  catch (_) { return file; }
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  if (!w0 || !h0) return file;
  const scale = Math.min(1, maxSize / Math.max(w0, h0)); // never upscale
  const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await _canvasToBlob(c, 'image/webp', quality);
  return (blob && blob.size) ? blob : file; // WebP unsupported -> upload original
}

async function _putToR2(blob, contentType) {
  const res = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': contentType }, body: blob });
  const j = await res.json();
  if (!j.ok) throw new Error('Upload failed. Please check your connection and try again.');
  return j.url;
}

// Backward-compatible: single image, auto-compress to 1920px WebP. Returns a URL string.
async function uploadLogo(file) {
  const full = await compressToWebp(file, 1920, 0.90);
  return _putToR2(full, (full && full.type) || (file && file.type) || 'image/webp');
}

// Full (1920px) + thumbnail (640px), both uploaded to R2.
// Returns { url, thumbUrl }. For gif/svg, thumbUrl == url (no raster thumb).
async function uploadImage(file, opts) {
  const o = opts || {};
  const maxFull = o.maxFull || 1920, fullQ = o.fullQuality || 0.90;
  const maxThumb = o.maxThumb || 640, thumbQ = o.thumbQuality || 0.84;
  const full = await compressToWebp(file, maxFull, fullQ);
  const url = await _putToR2(full, (full && full.type) || (file && file.type) || 'image/webp');
  if (_PASSTHROUGH_TYPES[file && file.type]) return { url, thumbUrl: url };
  let thumbUrl = url;
  try {
    const thumb = await compressToWebp(file, maxThumb, thumbQ);
    thumbUrl = await _putToR2(thumb, (thumb && thumb.type) || 'image/webp');
  } catch (_) { thumbUrl = url; }
  return { url, thumbUrl };
}

function withSlippage(amount, slippagePct) {
  const bps = BigInt(Math.max(0, Math.floor((100 - slippagePct) * 100)));
  return (amount * bps) / 10000n;
}

/* ---- buy / sell (v4 via AuronV4SwapRouter) ---- */
function swapRouterReady() {
  const r = V4.swapRouter || '';
  return /^0x[0-9a-fA-F]{40}$/.test(r) && !/^0x0+$/.test(r);
}
const FEE_BPS = BigInt((AURON_CFG.fees && AURON_CFG.fees.routerFeeBps) || 150);
const ROUTER_FEE_VIEW_ABI = parseAbi([
  'function feeBps() view returns (uint16)',
  'function treasury() view returns (address)',
  'function owner() view returns (address)',
  'function ethFeeCollected() view returns (uint256)',
  'function wethFeeCollected() view returns (uint256)'
]);
const CREATOR_FEE_HOOK_VIEW_ABI = parseAbi([
  'function creatorConfig(address token) view returns (address receiver,uint16 feeBps,bool configured)',
  'function creatorFeeBpsFor(address token) view returns (uint16)',
  'function creatorFeeBps(address token) view returns (uint16)',
  'function creatorReceiver(address token) view returns (address)',
  'function treasury() view returns (address)',
  'function pendingCreatorFees(address token,address receiver) view returns (uint256)',
  'function pendingCreatorFeesFor(address token,address receiver) view returns (uint256)',
  'function pendingCreatorFeesTokenFor(address token,address receiver) view returns (uint256)',
  'function claimCreatorFees(address token)',
  'function configureToken(address token,address receiver,uint16 feeBps)',
  'function WETH() view returns (address)'
]);
function _routerAddr(){ return (V4 && V4.swapRouter) || ''; }
function _creatorFeeHookAddr(){ return (AURON_CFG.auronhood && AURON_CFG.auronhood.phase2 && AURON_CFG.auronhood.phase2.liquidity && AURON_CFG.auronhood.phase2.liquidity.hook) || AURON_CFG.hook || ''; }
function _routerFeePct(bps){ return (Number(bps || 0) / 100).toFixed(2).replace(/\.00$/, '') + '%'; }

async function poolKeyOf(token) {
  const st = await auronhoodLiquidityState(token);
  const liq = _auronhoodLiqCfg();
  const quote = (st.quoteToken && _isAddr(st.quoteToken)) ? st.quoteToken : (liq.quoteTokenAddress || V4.weth);
  const c0 = _addrLt(token, quote) ? token : quote;
  const c1 = _addrLt(token, quote) ? quote : token;
  return {
    currency0: c0,
    currency1: c1,
    fee: Number(st.fee || liq.lpFeeTier || V4.lpFeeTier || 10000),
    tickSpacing: Number(st.tickSpacing || liq.tickSpacing || V4.tickSpacing || 200),
    hooks: (st.hook && _isAddr(st.hook)) ? st.hook : (liq.hook || ZERO_ADDR)
  };
}


function _plainDecimalAmount(value, maxDecimals = 18) {
  let s = String(value ?? '0').trim().replace(/,/g, '');
  if (!s || s === '.') return '0';
  if (/e/i.test(s)) {
    const n = Number(s);
    if (!Number.isFinite(n) || n <= 0) return '0';
    s = n.toFixed(maxDecimals);
  }
  s = s.replace(/^\+/, '');
  if (s.startsWith('.')) s = '0' + s;
  if (!/^\d+(\.\d+)?$/.test(s)) return '0';
  if (s.includes('.')) {
    const parts = s.split('.');
    s = parts[0] + '.' + (parts[1] || '').slice(0, maxDecimals);
    s = s.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
  }
  s = s.replace(/^0+(?=\d)/, '');
  return s && s !== '.' ? s : '0';
}

// v4 Quoter: quoteExactInputSingle -> amountOut (best-effort; returns 0n on failure so the swap still proceeds)
async function _quoteSingle(key, zeroForOne, exactAmount) {
  try {
    const { result } = await publicClient.simulateContract({
      address: V4.quoter, abi: QUOTER_ABI, functionName: 'quoteExactInputSingle',
      args: [{ poolKey: key, zeroForOne, exactAmount, hookData: '0x' }]
    });
    window.__auronQuoteErr=null; return Array.isArray(result) ? result[0] : (result.amountOut ?? 0n);
  } catch (e) { window.__auronQuoteErr=(e&&(e.shortMessage||e.message))||String(e); console.warn('[AuronWeb3] quote failed:', window.__auronQuoteErr); return 0n; }
}
// BUY: WETH -> token. Direction depends on actual v4 currency ordering.
async function quoteBuy(token, ethAmount) {
  const st = await auronhoodLiquidityState(token);
  if (_auronhoodTradingReason(token) && !(st && st.active)) return 0n;
  const key = await poolKeyOf(token);
  const quote = (st.quoteToken && _isAddr(st.quoteToken)) ? st.quoteToken : V4.weth;
  const zeroForOne = _lower(key.currency0) === _lower(quote);
  const net = (parseEther(_plainDecimalAmount(ethAmount)) * (10000n - FEE_BPS)) / 10000n;
  return _quoteSingle(key, zeroForOne, net);
}
// SELL: token -> WETH. Direction depends on actual v4 currency ordering.
async function quoteSell(token, tokenAmount) {
  const st = await auronhoodLiquidityState(token);
  if (_auronhoodTradingReason(token) && !(st && st.active)) return 0n;
  const key = await poolKeyOf(token);
  const zeroForOne = _lower(key.currency0) === _lower(token);
  const net = (parseEther(_plainDecimalAmount(tokenAmount)) * (10000n - FEE_BPS)) / 10000n;
  return _quoteSingle(key, zeroForOne, net);
}

/* ---- Real on-chain valuation for token detail ----
   Spot price comes from v4 slot0, not a fee-bearing swap quote.
   Clanker-style market cap uses the fixed total supply. */
async function tokenStats(token) {
  const out = { priceEth: 0, priceUsd: 0, supply: 0, circulatingSupply: 0, circulatingOk: false, lockedSupply: 0, mcUsd: 0, fdvUsd: 0, liquidityUsd: 0, sqrtPriceX96: 0n, tick: 0, source: '', ok: false };
  let position = null;
  try {
    const st = await auronhoodLiquidityState(token);
    const stateView = V4 && V4.stateView;
    if (st.active && st.poolId && _isAddr(stateView)) {
      const slot = await publicClient.readContract({ address: stateView, abi: STATE_VIEW_ABI, functionName: 'getSlot0', args: [st.poolId] });
      const sqrt = BigInt(slot.sqrtPriceX96 ?? slot[0] ?? 0n);
      const key = await poolKeyOf(token);
      if (sqrt > 0n) {
        const q96 = 2 ** 96;
        const rawToken1PerToken0 = Math.pow(Number(sqrt) / q96, 2);
        out.priceEth = _lower(key.currency0) === _lower(token) ? rawToken1PerToken0 : (rawToken1PerToken0 > 0 ? 1 / rawToken1PerToken0 : 0);
        out.sqrtPriceX96 = sqrt;
        out.tick = Number(slot.tick ?? slot[1] ?? 0);
        out.source = 'v4-slot0';
        out.ok = out.priceEth > 0 && Number.isFinite(out.priceEth);
        if (st.positionId && BigInt(st.positionId) > 0n && _isAddr(st.positionManager)) {
          const [positionLiquidity, packedInfo] = await Promise.all([
            publicClient.readContract({ address: st.positionManager, abi: POSITION_VIEW_ABI, functionName: 'getPositionLiquidity', args: [BigInt(st.positionId)] }),
            publicClient.readContract({ address: st.positionManager, abi: POSITION_VIEW_ABI, functionName: 'positionInfo', args: [BigInt(st.positionId)] })
          ]);
          const packed = BigInt(packedInfo || 0n);
          const signed24 = value => { const n=Number(value & 0xffffffn); return (n & 0x800000) ? n-0x1000000 : n; };
          position = {
            liquidity: Number(positionLiquidity || 0n),
            tickLower: signed24(packed >> 8n),
            tickUpper: signed24(packed >> 32n),
            tokenIsCurrency0: _lower(key.currency0) === _lower(token),
            sqrtPrice: Number(sqrt) / q96
          };
        }
      }
    }
  } catch (e) {}
  try {
    const raw = await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'totalSupply' });
    out.supply = +formatEther(raw);
  } catch (e) {}
  try {
    const vaults = await auronhoodVaultsOf({ token });
    const addresses = [vaults.liquidityVault, vaults.airdropVault, vaults.vestingVault, vaults.burnVault]
      .filter((a, i, all) => _isAddr(a) && !/^0x0{40}$/i.test(a) && all.findIndex(x => _lower(x) === _lower(a)) === i);
    if (!addresses.length) throw new Error('No registered vaults');
    const balances = await Promise.all(addresses.map(address => publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'balanceOf', args: [address] }).catch(() => 0n)));
    out.lockedSupply = balances.reduce((sum, value) => sum + Number(formatEther(value || 0n)), 0);
    out.circulatingSupply = Math.max(0, out.supply - out.lockedSupply);
    out.circulatingOk = true;
  } catch (e) {}
  const eu = (typeof window !== 'undefined' && window.AuronEthUsd) ? (+window.AuronEthUsd() || 0) : 0;
  out.priceUsd = out.priceEth * eu;
  out.fdvUsd = out.priceUsd * out.supply;
  out.mcUsd = out.fdvUsd;
  if (position && position.liquidity > 0 && position.tickLower < position.tickUpper) {
    const sqrtA = Math.pow(1.0001, position.tickLower / 2);
    const sqrtB = Math.pow(1.0001, position.tickUpper / 2);
    const sqrtP = position.sqrtPrice;
    const L = position.liquidity;
    let amount0 = 0, amount1 = 0;
    if (sqrtP <= sqrtA) amount0 = L * (sqrtB - sqrtA) / (sqrtA * sqrtB);
    else if (sqrtP < sqrtB) {
      amount0 = L * (sqrtB - sqrtP) / (sqrtP * sqrtB);
      amount1 = L * (sqrtP - sqrtA);
    } else amount1 = L * (sqrtB - sqrtA);
    amount0 /= 1e18; amount1 /= 1e18;
    const tokenAmount = position.tokenIsCurrency0 ? amount0 : amount1;
    const ethAmount = position.tokenIsCurrency0 ? amount1 : amount0;
    out.liquidityUsd = Math.max(0, tokenAmount * out.priceUsd + ethAmount * eu);
  }
  return out;
}

async function buy({ token, ethAmount, slippagePct = 8 }) {
  await _requireAuronhoodTradingAsync(token);
  if (!swapRouterReady()) throw new Error('Swap router address is not set (deploy AuronV4SwapRouter first).');
  if (!account) await connect();
  await ensureTestnet();
  const value = parseEther(_plainDecimalAmount(ethAmount));
  let minOut = 0n;
  const q = await quoteBuy(token, ethAmount);
  if (q > 0n) minOut = withSlippage(q, slippagePct);
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: V4.swapRouter, abi: ROUTER_ABI,
    functionName: 'buy', args: [token, minOut, account], value, gas: 2000000n
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { hash, receipt, estOut: q };
}

async function sell({ token, tokenAmount, slippagePct = 8 }) {
  await _requireAuronhoodTradingAsync(token);
  if (!swapRouterReady()) throw new Error('Swap router address is not set (deploy AuronV4SwapRouter first).');
  if (!account) await connect();
  await ensureTestnet();
  const amt = parseEther(_plainDecimalAmount(tokenAmount));
  // approve router if allowance is insufficient
  const allow = await publicClient.readContract({
    address: token, abi: ERC20_ABI, functionName: 'allowance', args: [account, V4.swapRouter]
  });
  if (allow < amt) {
    const ah = await walletClient.writeContract({
      account, chain: baseSepolia, address: token, abi: ERC20_ABI,
      functionName: 'approve', args: [V4.swapRouter, (2n ** 256n - 1n)]
    });
    await publicClient.waitForTransactionReceipt({ hash: ah });
  }
  let minOut = 0n;
  const q = await quoteSell(token, tokenAmount);
  if (q > 0n) minOut = withSlippage(q, slippagePct);
  // Catch Sell MAX / slippage / balance errors before wallet sign when possible.
  await publicClient.simulateContract({
    account, address: V4.swapRouter, abi: ROUTER_ABI, functionName: 'sell',
    args: [token, amt, minOut, account], gas: 2000000n
  });
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: V4.swapRouter, abi: ROUTER_ABI,
    functionName: 'sell', args: [token, amt, minOut, account], gas: 2000000n
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { hash, receipt, estOut: q };
}

/* ---- Multi-token PAY (ETH / WETH / USDG) ---- */
const WETH_IO_ABI = parseAbi([
  'function withdraw(uint256 wad)',
  'function balanceOf(address) view returns (uint256)'
]);
const STABLE_ZAP_ABI = parseAbi([
  'function buyWithStable(address stable, address token, uint256 stableAmount, uint256 minTokenOut, address to) returns (uint256)'
]);
function _usdcAddr(){ const u = AURON_CFG.usdc; const a = u && (u.address || (typeof u === 'string' ? u : '')); return (/^0x[0-9a-fA-F]{40}$/.test(a||'') && !/^0x0+$/.test(a)) ? a : ''; }
function _stableZapAddr(){ const z = (V4 && V4.stableZapRouter) || ''; return (/^0x[0-9a-fA-F]{40}$/.test(z) && !/^0x0+$/.test(z)) ? z : ''; }
function _ethUsd(){ try { return (window.AuronEthUsd && +window.AuronEthUsd()) || 1577; } catch (_) { return 1577; } }
async function quoteBuyWith(token, payToken, amount) {
  const pt = String(payToken || 'eth').toLowerCase();
  if (pt === 'usdc') { const p = _ethUsd(); const wethEq = p > 0 ? (Number(amount) / p) : 0; if (!(wethEq > 0)) return 0n; return quoteBuy(token, wethEq); }
  return quoteBuy(token, amount);
}
async function buyWith({ token, payToken, amount, slippagePct = 8 }) {
  const pt = String(payToken || 'eth').toLowerCase();
  if (!account) await connect();
  await ensureTestnet();
  if (pt === 'eth') return buy({ token, ethAmount: amount, slippagePct });
  if (pt === 'weth') {
    const wad = parseEther(String(amount));
    const wh = await walletClient.writeContract({ account, chain: baseSepolia, address: V4.weth, abi: WETH_IO_ABI, functionName: 'withdraw', args: [wad] });
    await publicClient.waitForTransactionReceipt({ hash: wh });
    return buy({ token, ethAmount: amount, slippagePct });
  }
  if (pt === 'usdc') {
    const usdc = _usdcAddr(); const zap = _stableZapAddr();
    if (!/^0x[0-9a-fA-F]{40}$/.test(usdc) || !/^0x[0-9a-fA-F]{40}$/.test(zap)) throw new Error('USDG pay-in is unavailable. Please pay with ETH or WETH.');
    const amtIn = BigInt(Math.round(Number(amount) * 1e6));
    const allow = await publicClient.readContract({ address: usdc, abi: ERC20_ABI, functionName: 'allowance', args: [account, zap] });
    if (allow < amtIn) { const ah = await walletClient.writeContract({ account, chain: baseSepolia, address: usdc, abi: ERC20_ABI, functionName: 'approve', args: [zap, amtIn] }); await publicClient.waitForTransactionReceipt({ hash: ah }); }
    const quoted = await quoteBuyWith(token, 'usdc', amount);
    const minOut = withSlippage(quoted, slippagePct);
    const hash = await walletClient.writeContract({ account, chain: baseSepolia, address: zap, abi: STABLE_ZAP_ABI, functionName: 'buyWithStable', args: [usdc, token, amtIn, minOut, account], gas: 3000000n });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    return { hash, receipt, estOut: quoted };
  }
  throw new Error('Unknown pay token: ' + pt);
}

async function ethBalanceOf(addr){ if(!addr) return 0; try{ const wei = await publicClient.getBalance({ address: addr }); return Number(formatEther(wei)); }catch(e){ return 0; } }
async function tokenBalanceRawOf(token, addr){
  if(!token||!addr) return 0n;
  try{
    return await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'balanceOf', args: [addr] });
  }catch(e){ return 0n; }
}
async function tokenBalanceOf(token, addr){ if(!token||!addr) return 0; try{ const raw = await tokenBalanceRawOf(token, addr); return Number(formatEther(raw)); }catch(e){ return 0; } }
async function payBalanceOf(pt, addr){ pt=pt||'eth'; if(!addr) return 0; try{ if(pt==='eth') return await ethBalanceOf(addr); if(pt==='weth') return await tokenBalanceOf(V4.weth, addr); if(pt==='usdc'){ const u=_usdcAddr(); if(!u) return 0; const raw=await publicClient.readContract({ address: u, abi: ERC20_ABI, functionName: 'balanceOf', args: [addr] }); return Number(raw)/1e6; } }catch(e){} return 0; }

async function airdropStatus({ distributor, cumulativeAmount = 0n, address } = {}) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(distributor || '')) throw new Error('Invalid airdrop distributor address.');
  const who = address || account;
  if (!who) throw new Error('Connect a wallet first.');
  const [root, claimed, claimable] = await Promise.all([
    publicClient.readContract({ address: distributor, abi: AIRDROP_ABI, functionName: 'merkleRoot' }),
    publicClient.readContract({ address: distributor, abi: AIRDROP_ABI, functionName: 'claimed', args: [who] }),
    publicClient.readContract({ address: distributor, abi: AIRDROP_ABI, functionName: 'claimable', args: [who, BigInt(cumulativeAmount)] })
  ]);
  return { root, claimed, claimable };
}

async function claimAirdrop({ distributor, cumulativeAmount, proof, expectedRoot, index } = {}) {
  if (!account) await connect();
  await ensureTestnet();
  if (!/^0x[0-9a-fA-F]{40}$/.test(distributor || '')) throw new Error('Invalid airdrop distributor address.');
  if (!Array.isArray(proof)) throw new Error('Invalid airdrop data.');
  const amount = BigInt(cumulativeAmount || 0);
  const status = await airdropStatus({ distributor, cumulativeAmount: amount, address: account });
  if (/^0x0{64}$/i.test(status.root)) throw new Error('Airdrop is not active yet.');
  if (expectedRoot && String(status.root).toLowerCase() !== String(expectedRoot).toLowerCase()) {
    throw new Error('Airdrop data is not ready yet.');
  }
  if (status.claimable <= 0n) throw new Error('This allocation has already been claimed.');
  const hasIndex = index !== undefined && index !== null && index !== '';
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: distributor, abi: AIRDROP_ABI,
    functionName: hasIndex ? 'claimIndexed' : 'claim', args: hasIndex ? [BigInt(index), account, amount, proof] : [account, amount, proof]
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Airdrop claim reverted.');
  return { hash, receipt, amount: status.claimable };
}

async function setAirdropRoot({ distributor, root, uri = '' } = {}) {
  if (!account) await connect();
  await ensureTestnet();
  if (!/^0x[0-9a-fA-F]{40}$/.test(distributor || '')) throw new Error('Invalid airdrop distributor address.');
  if (!/^0x[0-9a-fA-F]{64}$/.test(root || '')) throw new Error('Invalid reward root.');
  const owner = await publicClient.readContract({ address: distributor, abi: AIRDROP_ABI, functionName: 'owner' });
  if (String(owner).toLowerCase() !== String(account).toLowerCase()) throw new Error('Connected wallet is not the distributor owner.');
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: distributor, abi: AIRDROP_ABI,
    functionName: 'setClaimRoot', args: [root, uri || '']
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Publishing airdrop schedule reverted.');
  return { hash, receipt };
}


async function routerFeeStatus({ token } = {}) {
  const router = _routerAddr();
  if (!/^0x[0-9a-fA-F]{40}$/.test(router || '')) throw new Error('Swap router address is not set.');
  const [feeBps, treasury, owner, wethFeeCollected] = await Promise.all([
    publicClient.readContract({ address: router, abi: ROUTER_FEE_VIEW_ABI, functionName: 'feeBps' }),
    publicClient.readContract({ address: router, abi: ROUTER_FEE_VIEW_ABI, functionName: 'treasury' }),
    publicClient.readContract({ address: router, abi: ROUTER_FEE_VIEW_ABI, functionName: 'owner' }).catch(() => ZERO_ADDR),
    publicClient.readContract({ address: router, abi: ROUTER_FEE_VIEW_ABI, functionName: 'wethFeeCollected' }).catch(() => 0n)
  ]);
  const ethBalanceWei = await publicClient.getBalance({ address: treasury }).catch(() => 0n);
  let tokenBalanceWei = 0n;
  if (/^0x[0-9a-fA-F]{40}$/.test(token || '')) {
    tokenBalanceWei = await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'balanceOf', args: [treasury] }).catch(() => 0n);
  }
  return {
    router,
    feeBps: Number(feeBps || 0),
    feePct: _routerFeePct(feeBps),
    treasury,
    owner,
    ethBalanceWei,
    ethBalance: formatEther(ethBalanceWei),
    tokenBalanceWei,
    tokenBalance: formatEther(tokenBalanceWei),
    wethFeeCollectedWei: wethFeeCollected,
    wethFeeCollected: formatEther(wethFeeCollected)
  };
}


function _auronhoodVaultRegistryAddr() {
  return (((AURON_CFG.auronhood || {}).phase2 || {}).vaults || {}).registry || '';
}

async function auronhoodVaultsOf({ token } = {}) {
  const registry = _auronhoodVaultRegistryAddr();
  if (!/^0x[0-9a-fA-F]{40}$/.test(registry || '')) throw new Error('Robinhood vault registry is not configured.');
  if (!/^0x[0-9a-fA-F]{40}$/.test(token || '')) throw new Error('Invalid Robinhood token address.');
  const v = await publicClient.readContract({ address: registry, abi: Auronhood_VAULT_REGISTRY_FULL_ABI, functionName: 'vaultsOf', args: [token] });
  return {
    token,
    registry,
    liquidityVault: v.liquidityVault || v[0] || ZERO_ADDR,
    airdropVault: v.airdropVault || v[1] || ZERO_ADDR,
    vestingVault: v.vestingVault || v[2] || ZERO_ADDR,
    burnVault: v.burnVault || v[3] || ZERO_ADDR
  };
}

async function auronhoodBurnStatus({ token, burnVault, votedBps = 0 } = {}) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(burnVault || '')) {
    const v = await auronhoodVaultsOf({ token });
    burnVault = v.burnVault;
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(burnVault || '')) throw new Error('Burn Vault not found.');
  const tokenAddr = token && /^0x[0-9a-fA-F]{40}$/.test(token) ? token : await publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'token' });
  const [balanceWei, remainingWei, startsAt, epochLength, firstBurnBps, scheduledBurnBps, finalEpoch, nextBurnAt, currentEpoch, executedEpochs, totalReleasedForBurn, next] = await Promise.all([
    publicClient.readContract({ address: tokenAddr, abi: ERC20_ABI, functionName: 'balanceOf', args: [burnVault] }).catch(() => 0n),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'remainingBurnVault' }).catch(() => balanceWei),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'startsAt' }).catch(() => 0n),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'epochLength' }).catch(() => 0),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'firstBurnBps' }).catch(() => 0),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'scheduledBurnBps' }).catch(() => 1000),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'finalEpoch' }).catch(() => 10),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'nextBurnAt' }).catch(() => 0n),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'currentBurnEpoch' }).catch(() => 0),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'executedEpochs' }).catch(() => 0),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'totalBurned' }).catch(() => 0n),
    publicClient.readContract({ address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'nextBurnAmount', args: [Number(votedBps || 0)] }).catch(() => [0n, 0])
  ]);
  const nextAmountWei = next.amount !== undefined ? next.amount : next[0];
  const appliedBps = Number(next.appliedBps !== undefined ? next.appliedBps : next[1] || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    token: tokenAddr,
    burnVault,
    balanceWei,
    balance: formatEther(balanceWei),
    remainingBurnVaultWei: remainingWei,
    remainingBurnVault: formatEther(remainingWei),
    startsAt: Number(startsAt || 0),
    epochLength: Number(epochLength || 0),
    firstBurnBps: Number(firstBurnBps || 0),
    scheduledBurnBps: Number(scheduledBurnBps || 0),
    finalEpoch: Number(finalEpoch || 10),
    nextBurnAt: Number(nextBurnAt || 0),
    currentEpoch: Number(currentEpoch || 0),
    executedEpochs: Number(executedEpochs || 0),
    totalBurnedWei: totalReleasedForBurn,
    totalBurned: formatEther(totalReleasedForBurn),
    nextAmountWei,
    nextAmount: formatEther(nextAmountWei),
    appliedBps,
    ready: Number(startsAt || 0) > 0 && nowSec >= Number(startsAt || 0) && Number(currentEpoch || 0) > Number(executedEpochs || 0)
  };
}


async function auronhoodAirdropVaultStatus({ token, airdropVault } = {}) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(airdropVault || '')) {
    const v = await auronhoodVaultsOf({ token });
    airdropVault = v.airdropVault;
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(airdropVault || '') || /^0x0{40}$/i.test(airdropVault)) {
    throw new Error('Airdrop Vault not found.');
  }
  const tokenAddr = token && /^0x[0-9a-fA-F]{40}$/.test(token) ? token : await publicClient.readContract({ address: airdropVault, abi: AIRDROP_ABI, functionName: 'token' }).catch(() => ZERO_ADDR);
  const [balanceWei, claimsOpen, claimsStart, claimsURI, root] = await Promise.all([
    /^0x[0-9a-fA-F]{40}$/.test(tokenAddr || '') ? publicClient.readContract({ address: tokenAddr, abi: ERC20_ABI, functionName: 'balanceOf', args: [airdropVault] }).catch(() => 0n) : Promise.resolve(0n),
    publicClient.readContract({ address: airdropVault, abi: AIRDROP_ABI, functionName: 'claimsOpen' }).catch(() => false),
    publicClient.readContract({ address: airdropVault, abi: AIRDROP_ABI, functionName: 'claimsStart' }).catch(() => 0n),
    publicClient.readContract({ address: airdropVault, abi: AIRDROP_ABI, functionName: 'claimsURI' }).catch(() => ''),
    publicClient.readContract({ address: airdropVault, abi: AIRDROP_ABI, functionName: 'claimRoot' }).catch(async () => {
      return await publicClient.readContract({ address: airdropVault, abi: AIRDROP_ABI, functionName: 'merkleRoot' }).catch(() => '0x0000000000000000000000000000000000000000000000000000000000000000');
    })
  ]);
  return {
    token: tokenAddr,
    airdropVault,
    balanceWei,
    balance: formatEther(balanceWei),
    remainingBurnVaultWei: remainingWei,
    remainingBurnVault: formatEther(remainingWei),
    claimsOpen: !!claimsOpen,
    claimsStart: Number(claimsStart || 0),
    claimsURI: claimsURI || '',
    claimRoot: root,
    rootSet: !!(root && !/^0x0{64}$/i.test(String(root)))
  };
}

async function releaseAuronhoodBurn({ token, burnVault } = {}) {
  if (!account) await connect();
  await ensureTestnet();
  if (!/^0x[0-9a-fA-F]{40}$/.test(burnVault || '')) {
    const v = await auronhoodVaultsOf({ token });
    burnVault = v.burnVault;
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(burnVault || '')) throw new Error('Burn Vault not found.');
  const hash = await walletClient.writeContract({ account, chain: baseSepolia, address: burnVault, abi: Auronhood_BURN_VAULT_ABI, functionName: 'executeScheduledBurn', args: [] });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Burn release reverted.');
  return { hash, receipt, burnVault };
}

async function recordAuronhoodGraduation({ collection, token, liquidityVault, vestingVault, airdropVault, burnVault } = {}) {
  if (!account) await connect();
  await ensureTestnet();
  if (!/^0x[0-9a-fA-F]{40}$/.test(collection || '')) throw new Error('Invalid bonding collection address.');
  if (!/^0x[0-9a-fA-F]{40}$/.test(token || '')) throw new Error('Invalid Robinhood token address.');
  if (![liquidityVault, vestingVault, airdropVault, burnVault].every(a => /^0x[0-9a-fA-F]{40}$/.test(a || ''))) {
    const v = await auronhoodVaultsOf({ token });
    liquidityVault = liquidityVault || v.liquidityVault;
    vestingVault = vestingVault || v.vestingVault;
    airdropVault = airdropVault || v.airdropVault;
    burnVault = burnVault || v.burnVault;
  }
  if (![liquidityVault, vestingVault, airdropVault, burnVault].every(a => /^0x[0-9a-fA-F]{40}$/.test(a || ''))) throw new Error('Robinhood token vaults are incomplete.');
  const [readyFlag, graduatedFlag] = await Promise.all([
    publicClient.readContract({ address: collection, abi: BONDING_GRADUATION_ABI, functionName: 'graduationReady' }).catch(() => false),
    publicClient.readContract({ address: collection, abi: BONDING_GRADUATION_ABI, functionName: 'graduated' }).catch(() => false)
  ]);
  if (graduatedFlag) throw new Error('Collection already graduated.');
  if (!readyFlag) throw new Error('Collection is not graduation-ready yet.');
  const hash = await walletClient.writeContract({ account, chain: baseSepolia, address: collection, abi: BONDING_GRADUATION_ABI, functionName: 'recordAuronhoodGraduation', args: [token, liquidityVault, vestingVault, airdropVault, burnVault] });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Graduation record reverted.');
  return { hash, receipt, collection, token, liquidityVault, vestingVault, airdropVault, burnVault };
}

/* ---- creator fee collection (LP swap fees earned by the token creator) ---- */
async function creatorFeeStatus({ token, receiver } = {}) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(token || '')) throw new Error('Invalid token address.');
  const hook = _creatorFeeHookAddr();
  if (!/^0x[0-9a-fA-F]{40}$/.test(hook || '') || /^0x0{40}$/i.test(hook)) {
    return { hook: ZERO_ADDR, configured: false, receiver: ZERO_ADDR, feeBps: 0, feePct: '0%', pendingWei: 0n, pending: '0', treasury: ZERO_ADDR };
  }
  let cfg = null;
  try { cfg = await publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI, functionName: 'creatorConfig', args: [token] }); } catch (_) {}

  let cfgReceiver = (cfg && (cfg.receiver || cfg[0])) || ZERO_ADDR;
  if (!/^0x[0-9a-fA-F]{40}$/.test(cfgReceiver || '') || /^0x0{40}$/i.test(cfgReceiver)) {
    cfgReceiver = await publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI, functionName: 'creatorReceiver', args: [token] }).catch(() => ZERO_ADDR);
  }

  let feeBps = Number((cfg && (cfg.feeBps ?? cfg[1])) || 0);
  if (!feeBps) {
    feeBps = Number(await publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI, functionName: 'creatorFeeBpsFor', args: [token] }).catch(async () => {
      return await publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI, functionName: 'creatorFeeBps', args: [token] }).catch(() => 0);
    }) || 0);
  }

  const rc = receiver || cfgReceiver || account || ZERO_ADDR;
  let pendingWei = 0n;
  if (/^0x[0-9a-fA-F]{40}$/.test(rc || '') && !/^0x0{40}$/i.test(rc)) {
    pendingWei = await publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI, functionName: 'pendingCreatorFees', args: [token, rc] }).catch(async () => {
      return await publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI, functionName: 'pendingCreatorFeesFor', args: [token, rc] }).catch(() => 0n);
    });
  }
  const treasury = await publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI, functionName: 'treasury' }).catch(() => ZERO_ADDR);
  // Two-sided fee (2026-07-15): also read the creator's TOKEN-denominated pending (from sells).
  let pendingTokenWei = 0n;
  if (/^0x[0-9a-fA-F]{40}$/.test(rc || '')) {
    pendingTokenWei = await publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI, functionName: 'pendingCreatorFeesTokenFor', args: [token, rc] }).catch(() => 0n);
  }
  return {
    hook,
    configured: !!(feeBps > 0 && /^0x[0-9a-fA-F]{40}$/.test(cfgReceiver || '') && !/^0x0{40}$/i.test(cfgReceiver)),
    receiver: cfgReceiver || rc,
    queryReceiver: rc,
    feeBps,
    feePct: _routerFeePct(feeBps),
    pendingWei,
    pending: formatEther(pendingWei),
    pendingTokenWei,
    pendingToken: formatEther(pendingTokenWei),
    treasury
  };
}


async function configureCreatorFee({ token, receiver, feeBps } = {}) {
  if (!account) await connect();
  await ensureTestnet();
  if (!/^0x[0-9a-fA-F]{40}$/.test(token || '')) throw new Error('Invalid token address.');
  const hook = _creatorFeeHookAddr();
  if (!/^0x[0-9a-fA-F]{40}$/.test(hook || '') || /^0x0{40}$/i.test(hook)) throw new Error('Creator Fee Hook is not configured.');
  const rc = receiver && /^0x[0-9a-fA-F]{40}$/.test(receiver) ? receiver : account;
  const min = Number((AURON_CFG.fees && AURON_CFG.fees.creatorFeeMinBps) || 150);
  const max = Number((AURON_CFG.fees && AURON_CFG.fees.creatorFeeMaxBps) || 350);
  let bps = Math.round(Number(feeBps == null ? min : feeBps));
  if (!Number.isFinite(bps) || bps <= 0) bps = min;
  bps = Math.max(min, Math.min(max, bps));
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI,
    functionName: 'configureToken', args: [token, rc, bps]
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Creator fee configuration reverted.');
  return { hash, receipt, hook, token, receiver: rc, feeBps: bps, feePct: _routerFeePct(bps) };
}

/* ---- creator fee collection from Auronhood Creator Fee Hook ---- */
async function collectCreatorFees({ token } = {}) {
  if (!account) await connect();
  await ensureTestnet();
  if (!/^0x[0-9a-fA-F]{40}$/.test(token || '')) throw new Error('Invalid token address.');
  const hook = _creatorFeeHookAddr();
  if (!/^0x[0-9a-fA-F]{40}$/.test(hook || '') || /^0x0{40}$/i.test(hook)) throw new Error('Creator Fee Hook is not configured.');
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: hook, abi: CREATOR_FEE_HOOK_VIEW_ABI,
    functionName: 'claimCreatorFees', args: [token]
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Creator fee claim reverted.');
  return { hash, receipt, hook };
}
/* ---- plain transfers: Send ETH / ERC-20 to any external address (real on-chain) ---- */
async function sendEth({ to, amountEth }) {
  if (!account) await connect();
  await ensureTestnet();
  if (!/^0x[0-9a-fA-F]{40}$/.test(to || '')) throw new Error('Enter a valid recipient address (0x\u2026).');
  const value = parseEther(String(amountEth));
  if (value <= 0n) throw new Error('Enter an amount greater than 0.');
  const hash = await walletClient.sendTransaction({ account, chain: baseSepolia, to, value });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('ETH transfer reverted.');
  return { hash, receipt };
}
async function sendToken({ token, to, amount, decimals }) {
  if (!account) await connect();
  await ensureTestnet();
  if (!/^0x[0-9a-fA-F]{40}$/.test(token || '')) throw new Error('Invalid token address.');
  if (!/^0x[0-9a-fA-F]{40}$/.test(to || '')) throw new Error('Enter a valid recipient address (0x\u2026).');
  let dec = Number(decimals);
  if (!Number.isFinite(dec)) { try { dec = Number(await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: 'decimals' })); } catch (e) { dec = 18; } }
  const value = parseUnits(String(amount), dec);
  if (value <= 0n) throw new Error('Enter an amount greater than 0.');
  const hash = await walletClient.writeContract({ account, chain: baseSepolia, address: token, abi: ERC20_ABI, functionName: 'transfer', args: [to, value] });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Token transfer reverted.');
  return { hash, receipt };
}
window.AuronWeb3 = {
  connect, setProvider, getAccount, ethBalanceOf, tokenBalanceOf, tokenBalanceRawOf, payBalanceOf, uploadLogo, uploadImage, compressToWebp,
  buy, sell, buyWith, quoteBuy, quoteBuyWith, quoteSell, tokenStats, auronhoodLiquidityState, formatEther, parseEther,
  sendEth, sendToken,
  airdropStatus, claimAirdrop, setAirdropRoot, routerFeeStatus, creatorFeeStatus, configureCreatorFee, collectCreatorFees, auronhoodVaultsOf, auronhoodAirdropVaultStatus, auronhoodBurnStatus, releaseAuronhoodBurn, recordAuronhoodGraduation
};
