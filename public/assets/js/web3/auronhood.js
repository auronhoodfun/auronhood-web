/* ============================================================
   Auron Robinhood native token launch path.
   Phase 1: activation checks, public token creation,
   and liquidity-gated trading state.
   ============================================================ */
import {
  createPublicClient, createWalletClient, custom, http,
  parseAbi, encodeAbiParameters, encodeFunctionData, parseEventLogs,
  keccak256, stringToHex, parseUnits, formatUnits
} from '/assets/js/vendor/viem-2.js?v=2260716';
import { defineChain } from '/assets/js/vendor/viem-2.js?v=2260716';
import { AURON_CFG } from './config.js?v=20260730mainnet2';
import { requireSession } from '../core/wallet-session.js?v=20260730mainnet2';

const localChainId = Number((AURON_CFG.auronhood && AURON_CFG.auronhood.sepolia && AURON_CFG.auronhood.sepolia.chainId) || AURON_CFG.chainId || 4663);
const localRpc = (AURON_CFG.auronhood && AURON_CFG.auronhood.sepolia && AURON_CFG.auronhood.sepolia.rpc) || AURON_CFG.rpc;
const baseSepolia = defineChain({ id: localChainId, name: 'Robinhood Chain', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [localRpc] } } });
const base = defineChain({ id: 4663, name: 'Robinhood Chain', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.mainnet.chain.robinhood.com'] } }, blockExplorers: { default: { name: 'Robinhood Explorer', url: 'https://robinhoodchain.blockscout.com' } } });

const Auronhood_CFG = AURON_CFG.auronhood || {};
const FACTORY = Auronhood_CFG.factory || '0x0000000000000000000000000000000000000000';
const ACTIVATION = Auronhood_CFG.activationRegistry || '0x0000000000000000000000000000000000000000';
const TESTNET_HOURS = Number(Auronhood_CFG.testnetHours || 24);
const TESTNET_MS = TESTNET_HOURS * 60 * 60 * 1000;
const PHASE2 = Auronhood_CFG.phase2 || {};
const ALLOC_CFG = PHASE2.allocation || {};
const TRADING_CFG = PHASE2.trading || {};
const LIQUIDITY_CFG = PHASE2.liquidity || {};
const VAULT_CFG = PHASE2.vaults || {};
const STORE_KEY = 'auron-auronhood-launches-v1';
const CREATOR_FEE_HOOK_ABI = parseAbi([
  'function configureToken(address token,address receiver,uint16 feeBps)',
  'function creatorConfig(address token) view returns (address receiver,uint16 feeBps,bool configured)',
  'function creatorFeeBpsFor(address token) view returns (uint16)'
]);

const CHAINS = {
  testnet: {
    key: 'testnet',
    chain: baseSepolia,
    id: localChainId,
    hex: `0x${localChainId.toString(16)}`,
    name: 'Robinhood Chain',
    rpc: (Auronhood_CFG.sepolia && Auronhood_CFG.sepolia.rpc) || 'https://rpc.mainnet.chain.robinhood.com',
    explorer: (Auronhood_CFG.sepolia && Auronhood_CFG.sepolia.explorer) || 'https://robinhoodchain.blockscout.com'
  },
  mainnet: {
    key: 'mainnet',
    chain: base,
    id: 4663,
    hex: '0x1237',
    name: 'Robinhood Chain',
    rpc: (Auronhood_CFG.mainnet && Auronhood_CFG.mainnet.rpc) || 'https://rpc.mainnet.chain.robinhood.com',
    explorer: (Auronhood_CFG.mainnet && Auronhood_CFG.mainnet.explorer) || 'https://robinhoodchain.blockscout.com'
  }
};

const ACTIVATION_ABI = parseAbi([
  'function isActivated(bytes32 feature) view returns (bool)'
]);
const FACTORY_ABI = parseAbi([
  'function createAuronhood(uint8 variant, bytes32 salt, bytes params, bytes[] initCalls) payable returns (address token)',
  'function getAuronhoodAddress(uint8 variant, address sender, bytes32 salt) view returns (address)',
  'function isAuronhood(address token) view returns (bool)',
  'function isAuronhoodInitialized(address token) view returns (bool)',
  'event AuronhoodCreated(address indexed token, uint8 indexed variant, string name, string symbol, uint8 decimals, bytes variantEventParams)'
]);
const Auronhood_ABI = parseAbi([
  'function grantRole(bytes32 role, address account)',
  'function updateSupplyCap(uint256 newSupplyCap)',
  'function updateContractURI(string newURI)',
  'function updateExtraMetadata(string key, string value)',
  'function mint(address to, uint256 amount)',
  'function transfer(address to, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'function totalSupply() view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
  'function name() view returns (string)'
]);
const VAULT_FACTORY_ABI = parseAbi([
  'function createFourVaults((address token,address creator,uint16 liquidityBps,uint16 airdropBps,uint16 vestingBps,uint16 burnBps,uint16 vaultBps,bool airdropEnabled,uint256 liquidityAmount,uint256 airdropAmount,uint256 vestingAmount,uint256 burnAmount,uint64 vestingStart,uint64 vestingCliff,uint64 vestingDuration,uint64 airdropStartsAt,uint32 airdropEpochLength,uint16 airdropEpochCount,uint64 burnStartsAt,uint32 burnEpochLength,uint16 firstBurnBps,uint16 minVoteBps,uint16 maxVoteBps,uint16 defaultVoteBps,address quoteToken,address poolManager,address positionManager,address hook,address liquidityManager,address airdropPublisher,uint24 fee,int24 tickSpacing) input) returns ((address liquidityVault,address airdropVault,address vestingVault,address burnVault) vaults)',
  'event VaultSetCreated(address indexed token, address indexed creator, address liquidityVault, address airdropVault, address vestingVault, address burnVault)'
]);
const ORCHESTRATOR_ABI = parseAbi([
  'function launchAuronhoodWithVaults((uint8 variant,bytes32 salt,bytes params,bytes[] initCalls,(address token,address creator,uint16 liquidityBps,uint16 airdropBps,uint16 vestingBps,uint16 burnBps,uint16 vaultBps,bool airdropEnabled,uint256 liquidityAmount,uint256 airdropAmount,uint256 vestingAmount,uint256 burnAmount,uint64 vestingStart,uint64 vestingCliff,uint64 vestingDuration,uint64 airdropStartsAt,uint32 airdropEpochLength,uint16 airdropEpochCount,uint64 burnStartsAt,uint32 burnEpochLength,uint16 firstBurnBps,uint16 minVoteBps,uint16 maxVoteBps,uint16 defaultVoteBps,address quoteToken,address poolManager,address positionManager,address hook,address liquidityManager,address airdropPublisher,uint24 fee,int24 tickSpacing) vaultInput) input) payable returns (address token,(address liquidityVault,address airdropVault,address vestingVault,address burnVault) vaults)',
  'event AuronhoodOneClickLaunched(address indexed token,address indexed creator,bytes32 indexed salt,address liquidityVault,address airdropVault,address vestingVault,address burnVault,uint256 liquidityAmount,uint256 airdropAmount,uint256 vestingAmount,uint256 burnAmount)'

]);

const V20_LAUNCH_ORCHESTRATOR_ABI = parseAbi([
  'function launch((uint8 variant,bytes32 salt,bytes params,bytes[] initCalls,(address token,address creator,uint16 liquidityBps,uint16 airdropBps,uint16 vestingBps,uint16 burnBps,uint16 vaultBps,bool airdropEnabled,uint256 liquidityAmount,uint256 airdropAmount,uint256 vestingAmount,uint256 burnAmount,uint64 vestingStart,uint64 vestingCliff,uint64 vestingDuration,uint64 airdropStartsAt,uint32 airdropEpochLength,uint16 airdropEpochCount,uint64 burnStartsAt,uint32 burnEpochLength,uint16 firstBurnBps,uint16 minVoteBps,uint16 maxVoteBps,uint16 defaultVoteBps,address quoteToken,address poolManager,address positionManager,address hook,address liquidityManager,address airdropPublisher,uint24 fee,int24 tickSpacing) vaultInput,uint16 creatorFeeBps,uint256 factoryValue,uint256 amountAuronhood,uint160 sqrtPriceX96,int24 tickLower,int24 tickUpper,uint256 liquidity) input) payable returns (address token,(address liquidityVault,address airdropVault,address vestingVault,address burnVault) vaults,bytes32 poolId,uint256 positionId)',
  'event AuronhoodLaunchedV20(address indexed token,address indexed creator,bytes32 indexed salt,address liquidityVault,address airdropVault,address vestingVault,address burnVault,uint16 creatorFeeBps,bytes32 poolId,uint256 positionId)'
]);

const NFT_GRADUATION_ORCHESTRATOR_ABI = parseAbi([
  'function graduate((address collection,uint8 variant,bytes32 salt,bytes params,bytes[] initCalls,(address token,address creator,uint16 liquidityBps,uint16 airdropBps,uint16 vestingBps,uint16 burnBps,uint16 vaultBps,bool airdropEnabled,uint256 liquidityAmount,uint256 airdropAmount,uint256 vestingAmount,uint256 burnAmount,uint64 vestingStart,uint64 vestingCliff,uint64 vestingDuration,uint64 airdropStartsAt,uint32 airdropEpochLength,uint16 airdropEpochCount,uint64 burnStartsAt,uint32 burnEpochLength,uint16 firstBurnBps,uint16 minVoteBps,uint16 maxVoteBps,uint16 defaultVoteBps,address quoteToken,address poolManager,address positionManager,address hook,address liquidityManager,address airdropPublisher,uint24 fee,int24 tickSpacing) vaultInput,bool activateLiquidity,uint256 amountAuronhood,uint160 sqrtPriceX96,int24 tickLower,int24 tickUpper,uint256 liquidity) input) payable returns (address token,(address liquidityVault,address airdropVault,address vestingVault,address burnVault) vaults,bytes32 poolId,uint256 positionId)',
  'event NFTBondingGraduatedOneClick(address indexed collection,address indexed creator,address indexed token,address liquidityVault,address airdropVault,address vestingVault,address burnVault,bytes32 poolId,uint256 positionId)'
]);

const NFT_GRADUATION_ORCHESTRATOR_V20_ABI = parseAbi([
  'function graduate((address collection,uint8 variant,bytes32 salt,bytes params,bytes[] initCalls,(address token,address creator,uint16 liquidityBps,uint16 airdropBps,uint16 vestingBps,uint16 burnBps,uint16 vaultBps,bool airdropEnabled,uint256 liquidityAmount,uint256 airdropAmount,uint256 vestingAmount,uint256 burnAmount,uint64 vestingStart,uint64 vestingCliff,uint64 vestingDuration,uint64 airdropStartsAt,uint32 airdropEpochLength,uint16 airdropEpochCount,uint64 burnStartsAt,uint32 burnEpochLength,uint16 firstBurnBps,uint16 minVoteBps,uint16 maxVoteBps,uint16 defaultVoteBps,address quoteToken,address poolManager,address positionManager,address hook,address liquidityManager,address airdropPublisher,uint24 fee,int24 tickSpacing) vaultInput,uint16 creatorFeeBps,uint256 factoryValue,uint256 amountAuronhood,uint160 sqrtPriceX96,int24 tickLower,int24 tickUpper,uint256 liquidity) input) payable returns (address token,(address liquidityVault,address airdropVault,address vestingVault,address burnVault) vaults,bytes32 poolId,uint256 positionId)',
  'function creatorFeeHook() view returns (address)',
  'event NFTBondingGraduatedV20(address indexed collection,address indexed creator,address indexed token,address liquidityVault,address airdropVault,address vestingVault,address burnVault,uint16 creatorFeeBps,bytes32 poolId,uint256 positionId)'
]);

const Auronhood_V4_EXECUTOR_MIN_ABI = parseAbi([
  'function poolKeyFor(address token) view returns ((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks))'
]);

const NFT_BONDING_CHECK_ABI = parseAbi([
  'function owner() view returns (address)',
  'function VERSION() view returns (string)',
  'function graduationOperator() view returns (address)',
  'function graduationReady() view returns (bool)',
  'function graduated() view returns (bool)'
]);

const VAULT_REGISTRY_ABI = parseAbi([
  'function vaultsOf(address token) view returns ((address liquidityVault,address airdropVault,address vestingVault,address burnVault))',
  'function allocationOf(address token) view returns ((uint16 liquidityBps,uint16 airdropBps,uint16 vestingBps,uint16 burnBps,uint16 vaultBps,bool airdropEnabled,bool treasuryEnabled))',
  'function liquidityOf(address token) view returns ((bool active,address quoteToken,address poolManager,address positionManager,address hook,bytes32 poolId,uint256 positionId,uint24 fee,int24 tickSpacing,uint64 activatedAt))'
]);


const FEATURE_IDS = {
  ASSET: keccak256(stringToHex('base.auronhood_asset')),
  STABLECOIN: keccak256(stringToHex('base.auronhood_stablecoin'))
};
const ROLES = {
  DEFAULT_ADMIN_ROLE: '0x' + '0'.repeat(64),
  MINT_ROLE: keccak256(stringToHex('MINT_ROLE')),
  BURN_ROLE: keccak256(stringToHex('BURN_ROLE')),
  METADATA_ROLE: keccak256(stringToHex('METADATA_ROLE')),
  OPERATOR_ROLE: keccak256(stringToHex('OPERATOR_ROLE'))
};

function isAddr(v) { return /^0x[0-9a-fA-F]{40}$/.test(String(v || '')); }
function now() { return Date.now(); }
function lower(v) { return String(v || '').toLowerCase(); }
function normSym(v) { return String(v || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 12); }
function safeId(v) { return String(v || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80); }
function escStore(o) { try { localStorage.setItem(STORE_KEY, JSON.stringify(o || {})); } catch (_) {} }
function readStore() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (_) { return {}; } }
function readDeployStore() { try { return JSON.parse(localStorage.getItem('auron-deployed-v1') || '{}') || {}; } catch (_) { return {}; } }
function currentAuronhoodLiquidityExecutor() {
  const d = readDeployStore();
  return d.auronhoodLiquidityExecutor || (LIQUIDITY_CFG && LIQUIDITY_CFG.executor) || '';
}
function currentAuronhoodLiquidityManager() {
  const d = readDeployStore();
  return d.auronhoodLiquidityManager || (LIQUIDITY_CFG && LIQUIDITY_CFG.activationManager) || '';
}
function saveRecord(rec) { const s = readStore(); s[rec.projectId] = rec; if (rec.testnet && rec.testnet.tokenAddress) s[lower(rec.testnet.tokenAddress)] = rec; if (rec.mainnet && rec.mainnet.tokenAddress) s[lower(rec.mainnet.tokenAddress)] = rec; escStore(s); return rec; }
function getRecord(id) { const s = readStore(); return s[String(id || '')] || s[lower(id)] || null; }
function featureFor(variant) { return FEATURE_IDS[String(variant || 'ASSET').toUpperCase()] || FEATURE_IDS.ASSET; }
function variantId(variant) { return String(variant || 'ASSET').toUpperCase() === 'STABLECOIN' ? 1 : 0; }
function publicClient(kind) { const n = CHAINS[kind || 'testnet']; return createPublicClient({ chain: n.chain, transport: http(n.rpc) }); }
function walletProvider() { return (window.AuronWalletProvider && window.AuronWalletProvider()) || window.__auronEthProvider || window.ethereum || null; }
function isZeroAddr(v) { return !isAddr(v) || /^0x0{40}$/i.test(String(v || '')); }

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const V4_MIN_TICK = -887200;
const V4_MAX_TICK = 887200;
const V4_START_TICK = -230000;
function v4Spacing() {
  const n = Number((LIQUIDITY_CFG && LIQUIDITY_CFG.tickSpacing) || 200);
  return Number.isFinite(n) && n > 0 ? n : 200;
}
function alignTickDown(tick, spacing = v4Spacing()) {
  spacing = Math.max(1, Math.abs(Number(spacing || 200)));
  return Math.floor(Number(tick) / spacing) * spacing;
}
function clampV4Tick(tick) {
  return Math.max(V4_MIN_TICK, Math.min(V4_MAX_TICK, Number(tick)));
}
function tickFromPriceNumber(price) {
  price = Number(price || 0);
  if (!Number.isFinite(price) || price <= 0) return V4_START_TICK;
  return Math.floor(Math.log(price) / Math.log(1.0001));
}
function getSqrtRatioAtTick(tick) {
  const absTick = tick < 0 ? BigInt(-tick) : BigInt(tick);
  let ratio = (absTick & 0x1n) !== 0n ? 0xfffcb933bd6fad37aa2d162d1a594001n : 0x100000000000000000000000000000000n;
  const m = [[0x2n,0xfff97272373d413259a46990580e213an],[0x4n,0xfff2e50f5f656932ef12357cf3c7fdccn],[0x8n,0xffe5caca7e10e4e61c3624eaa0941cd0n],[0x10n,0xffcb9843d60f6159c9db58835c926644n],[0x20n,0xff973b41fa98c081472e6896dfb254c0n],[0x40n,0xff2ea16466c96a3843ec78b326b52861n],[0x80n,0xfe5dee046a99a2a811c461f1969c3053n],[0x100n,0xfcbe86c7900a88aedcffc83b479aa3a4n],[0x200n,0xf987a7253ac413176f2b074cf7815e54n],[0x400n,0xf3392b0822b70005940c7a398e4b70f3n],[0x800n,0xe7159475a2c29b7443b29c7fa6e889d9n],[0x1000n,0xd097f3bdfd2022b8845ad8f792aa5825n],[0x2000n,0xa9f746462d870fdf8a65dc1f90e061e5n],[0x4000n,0x70d869a156d2a1b890bb3df62baf32f7n],[0x8000n,0x31be135f97d08fd981231505542fcfa6n],[0x10000n,0x9aa508b5b7a84e1c677de54f3e99bc9n],[0x20000n,0x5d6af8dedb81196699c329225ee604n],[0x40000n,0x2216e584f5fa1ea926041bedfe98n],[0x80000n,0x48a170391f7dc42444e8fa2n]];
  for (const [bit, mul] of m) if ((absTick & bit) !== 0n) ratio = (ratio * mul) >> 128n;
  if (tick > 0) ratio = ((1n << 256n) - 1n) / ratio;
  return (ratio >> 32n) + ((ratio & ((1n << 32n) - 1n)) === 0n ? 0n : 1n);
}
function liquidityForSingleSidedAmount(amount, sqrtLower, sqrtUpper, tokenIsCurrency0) {
  amount = BigInt(amount || 0);
  sqrtLower = BigInt(sqrtLower || 0);
  sqrtUpper = BigInt(sqrtUpper || 0);
  if (amount <= 0n || sqrtLower <= 0n || sqrtUpper <= 0n) return 0n;
  if (sqrtLower > sqrtUpper) [sqrtLower, sqrtUpper] = [sqrtUpper, sqrtLower];
  const Q96 = 1n << 96n;
  const denom = sqrtUpper - sqrtLower;
  if (denom <= 0n) return 0n;
  if (tokenIsCurrency0) return (((amount * sqrtLower) / Q96) * sqrtUpper) / denom;
  return (amount * Q96) / denom;
}
function safeLiquidityCandidates(rawLiquidity) {
  rawLiquidity = BigInt(rawLiquidity || 0);
  if (rawLiquidity <= 0n) return [];
  const offsets = [0n, 1n, 1000n, 1000000n, 1000000000n];
  const out = [], seen = new Set();
  for (const off of offsets) {
    if (rawLiquidity > off) {
      const v = rawLiquidity - off, k = String(v);
      if (!seen.has(k)) { seen.add(k); out.push(v); }
    }
  }
  return out;
}
function nftGraduationOrchestratorAddress(input = {}) {
  const d = readDeployStore();
  return input.nftGraduationOrchestrator || input.nftBondingGraduationOrchestrator || d.nftGraduationOrchestrator || d.nftBondingGraduationOrchestrator || d.auronNFTGraduationOrchestrator || d.AuronNFTBondingGraduationOrchestrator || AURON_CFG.nftGraduationOrchestrator || '';
}
function nftGraduationOrchestratorReady(input = {}) {
  const a = nftGraduationOrchestratorAddress(input);
  return isAddr(a) && !isZeroAddr(a);
}
function nftGraduationOrchestratorV20Address(input = {}) {
  const d = readDeployStore();
  const cfg = PHASE2 && PHASE2.vaults && PHASE2.vaults.v20 || {};
  return input.nftGraduationOrchestratorV20 || d.nftGraduationOrchestratorV20 || d.auronNFTGraduationOrchestratorV20 || cfg.nftGraduationOrchestrator || '';
}
function mcapSyncedV4ParamsForPredictedToken(token, tokenIsCurrency0, input = {}) {
  const supply = Number(input.supply || (ALLOC_CFG && ALLOC_CFG.totalSupply) || 1000000000) || 1000000000;
  const liveEthUsd = (typeof window !== 'undefined' && window.AuronEthUsd) ? Number(window.AuronEthUsd()) : 0;
  const ethUsd = Number(input.ethUsd || liveEthUsd || (PHASE2.pricing && PHASE2.pricing.ethUsd) || 3500) || 3500;
  const configuredUsd = Number(PHASE2.pricing && PHASE2.pricing.defaultStartMcapUsd);
  const startMcapWeth = Number(input.startMcapWeth || (PHASE2.pricing && PHASE2.pricing.defaultStartMcapWeth) || 0);
  const startMcap = Number(input.startMcap || configuredUsd || (startMcapWeth > 0 ? startMcapWeth * ethUsd : 5000)) || 5000;
  const usdPerAuronhood = startMcap / supply;
  const ethPerAuronhood = usdPerAuronhood / ethUsd;
  const poolPrice = tokenIsCurrency0 ? ethPerAuronhood : (1 / ethPerAuronhood);
  const spacing = v4Spacing();
  let currentTick = clampV4Tick(alignTickDown(tickFromPriceNumber(poolPrice), spacing));
  let tickLower, tickUpper;
  if (tokenIsCurrency0) {
    tickLower = alignTickDown(currentTick, spacing);
    tickUpper = V4_MAX_TICK;
  } else {
    tickLower = V4_MIN_TICK;
    tickUpper = alignTickDown(currentTick, spacing);
  }
  tickLower = clampV4Tick(tickLower);
  tickUpper = clampV4Tick(tickUpper);
  if (!(tickLower < tickUpper)) {
    tickLower = tokenIsCurrency0 ? alignTickDown(V4_START_TICK, spacing) : V4_MIN_TICK;
    tickUpper = tokenIsCurrency0 ? V4_MAX_TICK : alignTickDown(V4_START_TICK, spacing);
    currentTick = V4_START_TICK;
  }
  return { startMcap, supply, ethUsd, usdPerAuronhood, ethPerAuronhood, poolPrice, currentTick, sqrtPriceX96: getSqrtRatioAtTick(currentTick), tickLower, tickUpper };
}
function readableContractError(e) {
  // ROBINHOOD (2026-07-15): never surface raw contract/dev codes (BAD_EXECUTOR_HOOK, execution
  // reverted, 0x…) to the public UI. Keep the technical detail in the console for debugging,
  // and return a friendly, user-facing message instead.
  const raw = ((e && (e.shortMessage || e.details || e.message)) || String(e || '')).toString();
  try { console.debug('[Auron contract error]', raw); } catch (_) {}
  const low = raw.toLowerCase();
  if (/user rejected|user denied|rejected the request|denied transaction/.test(low)) return 'You cancelled the request in your wallet.';
  if (/insufficient funds|exceeds balance|insufficient balance|transfer amount exceeds/.test(low)) return 'Not enough balance to cover this transaction and network fee.';
  if (/slippage|min.?out|too little received|price moved/.test(low)) return 'The price moved while preparing this. Please try again in a moment.';
  if (/deadline|expired|timeout|timed out/.test(low)) return 'This took too long and timed out. Please try again.';
  if (/liquidity|no pool|pool not|not active/.test(low)) return 'Trading is not active for this token yet. Please try again shortly.';
  // anything else (raw solidity reverts, hex codes, etc.) → clean generic message, no dev jargon
  return 'Something went wrong while preparing this on-chain. Please refresh the page and try again.';
}
function clampBps(v, def, min = 0, max = 10000) {
  const n = Math.round(Number(v == null || v === '' ? def : v));
  return Math.max(min, Math.min(max, Number.isFinite(n) ? n : def));
}
function decAmount(amount, decimals) {
  try { return parseUnits(String(amount || '0').replace(/,/g, ''), decimals); } catch (_) { return 0n; }
}
function weiForBps(totalWei, bps) { return (totalWei * BigInt(Math.max(0, Math.min(10000, Math.round(Number(bps) || 0))))) / 10000n; }
function airdropScheduleCfg() {
  const cfg = (ALLOC_CFG && ALLOC_CFG.airdropSchedule) || {};
  const startDelayHours = Math.max(0, Number(cfg.startDelayHours == null ? 24 : cfg.startDelayHours));
  const epochLengthDays = Math.max(1, Number(cfg.epochLengthDays == null ? 10 : cfg.epochLengthDays));
  const epochCount = Math.max(1, Math.round(Number(cfg.epochCount == null ? 10 : cfg.epochCount)));
  return {
    startDelayHours,
    epochLengthDays,
    epochCount,
    totalDurationDays: epochLengthDays * epochCount,
    rewardUpdatesOnchain: cfg.rewardUpdatesOnchain !== false,
    claimDelta: cfg.claimDelta !== false
  };
}
function createAirdropSchedule(startedAt, allocationPlan = {}) {
  const cfg = airdropScheduleCfg();
  const startAt = Number(startedAt || now()) + cfg.startDelayHours * 3600000;
  const epochMs = cfg.epochLengthDays * 86400000;
  const amount = BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.airdrop) || '0');
  const epochAmount = cfg.epochCount > 0 ? amount / BigInt(cfg.epochCount) : 0n;
  const rem = cfg.epochCount > 0 ? amount - epochAmount * BigInt(cfg.epochCount) : 0n;
  const epochs = [];
  for (let i = 1; i <= cfg.epochCount; i++) {
    const releaseWei = epochAmount + (i === cfg.epochCount ? rem : 0n);
    epochs.push({
      epoch: i,
      startsAt: startAt + (i - 1) * epochMs,
      endsAt: startAt + i * epochMs,
      releaseWei: releaseWei.toString(),
      releaseBpsOfAirdrop: Math.floor(10000 / cfg.epochCount)
    });
  }
  return {
    enabled: !!(allocationPlan.rules && allocationPlan.rules.airdropEnabled),
    startsAt: startAt,
    startDelayHours: cfg.startDelayHours,
    epochLengthDays: cfg.epochLengthDays,
    epochCount: cfg.epochCount,
    totalDurationDays: cfg.totalDurationDays,
    releaseWeiPerEpoch: epochAmount.toString(),
    epochs
  };
}

function burnScheduleCfg() {
  const cfg = (ALLOC_CFG && ALLOC_CFG.burnSchedule) || {};
  const startDelayHours = Math.max(0, Number(cfg.startDelayHours == null ? 24 : cfg.startDelayHours));
  const epochLengthDays = Math.max(1, Number(cfg.epochLengthDays == null ? 10 : cfg.epochLengthDays));
  return {
    startDelayHours,
    epochLengthDays,
    firstBurnBps: clampBps(cfg.firstBurnBps, 1000, 0, 10000),
    scheduledBurnBps: clampBps(cfg.scheduledBurnBps, 1000, 0, 10000),
    finalEpoch: Math.max(1, Number(cfg.finalEpoch || 10)),
    basis: String(cfg.basis || 'REMAINING_BURN_VAULT')
  };
}
function createBurnSchedule(startedAt, allocationPlan = {}) {
  const cfg = burnScheduleCfg();
  const launchAt = Number(startedAt || now());
  const amount = BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.burnPool) || '0');
  const firstBurnWei = (amount * BigInt(cfg.firstBurnBps)) / 10000n;
  const remainingAfterFirst = amount > firstBurnWei ? amount - firstBurnWei : 0n;
  const defaultNextWei = (remainingAfterFirst * BigInt(cfg.scheduledBurnBps)) / 10000n;
  return {
    enabled: amount > 0n,
    status: 'SCHEDULED',
    launchTime: launchAt,
    startsAt: launchAt + cfg.startDelayHours * 3600000,
    startDelayHours: cfg.startDelayHours,
    epochLengthDays: cfg.epochLengthDays,
    firstBurnBps: cfg.firstBurnBps,
    scheduledBurnBps: cfg.scheduledBurnBps,
    finalEpoch: cfg.finalEpoch,
    basis: cfg.basis,
    amountWei: amount.toString(),
    firstBurnWei: firstBurnWei.toString(),
    defaultNextBurnWei: defaultNextWei.toString(),
    burnedWei: '0',
    remainingWei: amount.toString(),
    nextEpoch: 1,
    nextBurnAt: launchAt + cfg.startDelayHours * 3600000,
    lastBurnAt: null,
    history: []
  };
}
function createAllocationPlan(input = {}, decimals = 18) {
  const totalSupply = String(input.supply || input.totalSupply || ALLOC_CFG.totalSupply || '1000000000').replace(/,/g, '');
  const totalWei = decAmount(totalSupply, decimals);
  const savedBps = (input && input.bps) || {};
  const savedRules = (input && input.rules) || {};
  const origin = String(input.origin || input.launchOrigin || savedRules.origin || 'launchpad').toLowerCase();
  const isNftBonding = origin === 'nft-bonding' || input.nftBonding === true;

  // Auron final four-vault allocation model:
  // - Creator vesting is always 10% of total supply and stays outside the vault.
  // - Vault contains only Airdrop + Burn, no treasury/protected bucket.
  // - NFT bonding requires airdrop; normal token launch may disable it.
  const vestingBps = clampBps(input.vestingBps ?? input.creatorVestingBps, ALLOC_CFG.creatorVestingBps ?? 1000, 1000, 1000);
  const defaultVaultBps = isNftBonding ? (ALLOC_CFG.nftDefaultVaultBps ?? 3000) : (ALLOC_CFG.launchpadVaultBps ?? 3000);
  const vaultMin = isNftBonding ? (ALLOC_CFG.nftMinVaultBps ?? 3000) : (ALLOC_CFG.launchpadVaultBps ?? 3000);
  const vaultMax = isNftBonding ? (ALLOC_CFG.nftMaxVaultBps ?? 7000) : (ALLOC_CFG.launchpadVaultBps ?? 3000);
  const vaultBps = clampBps(input.vaultBps ?? input.vaultLockBps ?? input.totalVaultBps ?? savedBps.vault, defaultVaultBps, vaultMin, vaultMax);
  const airdropEnabled = isNftBonding ? true : ((input.airdropEnabled ?? savedRules.airdropEnabled) !== false);
  const requestedAirdropBps = airdropEnabled
    ? clampBps(input.airdropBps ?? savedBps.airdrop ?? savedRules.airdropBps, isNftBonding ? (ALLOC_CFG.nftDefaultAirdropBps ?? 1000) : (ALLOC_CFG.defaultAirdropBps ?? 500), ALLOC_CFG.minAirdropBps ?? 0, ALLOC_CFG.maxAirdropBps ?? 2000)
    : 0;
  const airdropBps = Math.min(requestedAirdropBps, vaultBps);
  const burnPoolBps = Math.max(0, vaultBps - airdropBps);
  const airdropShareOfVaultBps = vaultBps > 0 ? Math.floor((airdropBps * 10000) / vaultBps) : 0;
  const liquidityBps = Math.max(0, 10000 - vestingBps - vaultBps);
  const creatorUnlockedBps = 0;
  const nftAirdropBps = isNftBonding ? Math.floor((airdropBps * (ALLOC_CFG.nftAirdropSplitBps ?? 8000)) / 10000) : 0;
  const tokenAirdropBps = isNftBonding ? Math.max(0, airdropBps - nftAirdropBps) : airdropBps;

  const bps = {
    liquidity: liquidityBps,
    vesting: vestingBps,
    airdrop: airdropBps,
    burnPool: burnPoolBps,
    creatorUnlocked: creatorUnlockedBps,
    vault: vaultBps,
    airdropShareOfVault: airdropShareOfVaultBps,
    nftAirdrop: nftAirdropBps,
    tokenAirdrop: tokenAirdropBps
  };
  const amountsWei = {
    liquidity: weiForBps(totalWei, liquidityBps).toString(),
    vesting: weiForBps(totalWei, vestingBps).toString(),
    airdrop: weiForBps(totalWei, airdropBps).toString(),
    burnPool: weiForBps(totalWei, burnPoolBps).toString(),
    creatorUnlocked: '0',
    vault: weiForBps(totalWei, vaultBps).toString(),
    nftAirdrop: weiForBps(totalWei, nftAirdropBps).toString(),
    tokenAirdrop: weiForBps(totalWei, tokenAirdropBps).toString()
  };
  const rules = {
    model: isNftBonding ? 'NFT_BONDING_Auronhood_4_VAULTS' : 'LAUNCHPAD_Auronhood_4_VAULTS',
    origin: isNftBonding ? 'nft-bonding' : 'launchpad',
    vaultContains: ['airdrop','burn'],
    treasuryEnabled: false,
    airdropRequired: isNftBonding,
    airdropEnabled,
    airdropShareOfVaultBps,
    vesting: { required: true, bps: vestingBps, cliffDays: ALLOC_CFG.vestingCliffDays ?? 60, durationMonths: ALLOC_CFG.vestingDurationMonths ?? 18 },
    burnSchedule: (() => {
      const bc = burnScheduleCfg();
      return { firstBurnAfterHours: bc.startDelayHours, epochLengthDays: bc.epochLengthDays, firstBurnBps: bc.firstBurnBps, scheduledBurnBps: bc.scheduledBurnBps, finalEpoch: bc.finalEpoch, basis: bc.basis };
    })(),
    airdropSchedule: (() => {
      const sc = airdropScheduleCfg();
      return { startDelayHours: sc.startDelayHours, epochLengthDays: sc.epochLengthDays, epochCount: sc.epochCount, totalDurationDays: sc.totalDurationDays, releaseBpsOfAirdropPerEpoch: Math.floor(10000 / sc.epochCount), rewardUpdatesOnchain: sc.rewardUpdatesOnchain, claimDelta: sc.claimDelta };
    })(),
    fees: { hookEnabled: false, swapFeeChoicesBps: [120, 200, 300], defaultSwapFeeBps: 120, maxSwapFeeBps: 500, routerFeeBps: 150 },
    nftAirdropSplitBps: isNftBonding ? { nft: ALLOC_CFG.nftAirdropSplitBps ?? 8000, token: 10000 - (ALLOC_CFG.nftAirdropSplitBps ?? 8000) } : null
  };
  return { totalSupply, decimals, totalWei: totalWei.toString(), bps, amountsWei, rules, status: 'RESERVED', vaultsDeployed: false, vaultSchema: 'FOUR_VAULTS' };
}
function allocationRecipients(input = {}) {
  const cfg = (ALLOC_CFG && ALLOC_CFG.recipients) || {};
  return {
    liquidity: input.liquidityAddress || cfg.liquidity || '',
    vesting: input.vestingAddress || cfg.vesting || '',
    airdrop: input.airdropAddress || cfg.airdrop || '',
    burn: input.burnAddress || cfg.burn || ''
  };
}

function vaultFactoryAddress(input = {}) {
  return input.vaultFactory || VAULT_CFG.factory || Auronhood_CFG.vaultFactory || '';
}
function vaultRegistryAddress(input = {}) {
  return input.vaultRegistry || VAULT_CFG.registry || Auronhood_CFG.vaultRegistry || '';
}
function launchOrchestratorAddress(input = {}) {
  return input.orchestrator || input.auronhoodLaunchOrchestrator || VAULT_CFG.orchestrator || Auronhood_CFG.orchestrator || '';
}
function launchOrchestratorReady(input = {}) {
  const a = launchOrchestratorAddress(input);
  return isAddr(a) && !isZeroAddr(a);
}
function v20Config() {
  return (VAULT_CFG && VAULT_CFG.v20) || {};
}
function v20LaunchOrchestratorAddress(input = {}) {
  const d = readDeployStore();
  const cfg = v20Config();
  return input.auronhoodLaunchOrchestratorV20 || input.v20LaunchOrchestrator || d.auronhoodLaunchOrchestratorV20 || cfg.launchOrchestrator || '';
}
function v20LaunchReady(input = {}) {
  const a = v20LaunchOrchestratorAddress(input);
  return isAddr(a) && !isZeroAddr(a);
}
function vaultFactoryReady(input = {}) {
  const a = vaultFactoryAddress(input);
  return isAddr(a) && !isZeroAddr(a);
}
function secFromMs(ms) { return Math.floor(Number(ms || 0) / 1000); }
function durSeconds(days, fallbackDays) {
  const d = Math.max(0, Number(days == null ? fallbackDays : days));
  return Math.floor(d * 86400);
}
function createVaultDeploymentInput(tokenAddress, creator, allocationPlan = {}, input = {}) {
  const startedAt = Number(input.launchStartedAt || input.startedAt || now());
  const air = createAirdropSchedule(startedAt, allocationPlan);
  const burn = createBurnSchedule(startedAt, allocationPlan);
  const liq = createSingleSidedLiquidityPlan(tokenAddress, allocationPlan, input);
  const vestingStart = secFromMs(startedAt);
  const vestingCliff = durSeconds(input.vestingCliffDays, (allocationPlan.rules && allocationPlan.rules.vesting && allocationPlan.rules.vesting.cliffDays) || ALLOC_CFG.vestingCliffDays || 60);
  const vestingDuration = durSeconds(input.vestingDurationDays, ALLOC_CFG.vestingDurationDays || ((ALLOC_CFG.vestingDurationMonths || 18) * 30));
  return {
    token: tokenAddress,
    creator,
    liquidityBps: Number(allocationPlan.bps && allocationPlan.bps.liquidity || 0),
    airdropBps: Number(allocationPlan.bps && allocationPlan.bps.airdrop || 0),
    vestingBps: Number(allocationPlan.bps && allocationPlan.bps.vesting || 0),
    burnBps: Number(allocationPlan.bps && allocationPlan.bps.burnPool || 0),
    vaultBps: Number(allocationPlan.bps && allocationPlan.bps.vault || 0),
    airdropEnabled: !!(allocationPlan.rules && allocationPlan.rules.airdropEnabled),
    liquidityAmount: BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.liquidity) || '0'),
    airdropAmount: BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.airdrop) || '0'),
    vestingAmount: BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.vesting) || '0'),
    burnAmount: BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.burnPool) || '0'),
    vestingStart: BigInt(vestingStart),
    vestingCliff: Number(vestingCliff),
    vestingDuration: Number(vestingDuration),
    airdropStartsAt: BigInt(secFromMs(air.startsAt || startedAt)),
    airdropEpochLength: Number((air.epochLengthDays || 10) * 86400),
    airdropEpochCount: Number(air.epochCount || 10),
    burnStartsAt: BigInt(secFromMs(burn.launchTime || startedAt)),
    burnEpochLength: Number((burn.epochLengthDays || 10) * 86400),
    firstBurnBps: Number(burn.firstBurnBps || 1000),
    minVoteBps: Number(burn.scheduledBurnBps || 1000),
    maxVoteBps: Number(burn.scheduledBurnBps || 1000),
    defaultVoteBps: Number(burn.scheduledBurnBps || 1000),
    quoteToken: liq.quoteToken,
    poolManager: liq.poolManager || '0x0000000000000000000000000000000000000000',
    positionManager: liq.positionManager || '0x0000000000000000000000000000000000000000',
    hook: liq.hook || '0x0000000000000000000000000000000000000000',
    liquidityManager: input.liquidityManager || currentAuronhoodLiquidityExecutor() || currentAuronhoodLiquidityManager() || '0x0000000000000000000000000000000000000000',
    airdropPublisher: input.airdropPublisher || input.airdropRootPublisher || (VAULT_CFG && VAULT_CFG.airdropPublisher) || '0x0000000000000000000000000000000000000000',
    fee: Number(liq.lpFeeTier || 10000),
    tickSpacing: Number(liq.tickSpacing || 200)
  };
}
async function deployFourVaults({ kind = 'testnet', env, tokenAddress, creator, allocationPlan, launchStartedAt, onLog, ...input }) {
  const factory = vaultFactoryAddress(input);
  if (!vaultFactoryReady(input)) {
    if (VAULT_CFG.requireFactoryForFunding === true || input.requireFactoryForFunding === true) throw new Error('Auron Robinhood vault factory is not configured yet.');
    return null;
  }
  env = env || await connect(kind);
  const payload = createVaultDeploymentInput(tokenAddress, creator || env.account, allocationPlan || {}, { ...input, launchStartedAt });
  onLog && onLog('Creating 4 Auron vaults for this Robinhood token…');
  const hash = await env.walletClient.writeContract({
    account: env.account,
    chain: env.network.chain,
    address: factory,
    abi: VAULT_FACTORY_ABI,
    functionName: 'createFourVaults',
    args: [payload]
  });
  const receipt = await env.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Auron vault creation transaction reverted.');
  let vaults = null;
  try {
    const logs = parseEventLogs({ abi: VAULT_FACTORY_ABI, eventName: 'VaultSetCreated', logs: receipt.logs });
    if (logs && logs[0] && logs[0].args) vaults = {
      liquidity: logs[0].args.liquidityVault,
      airdrop: logs[0].args.airdropVault,
      vesting: logs[0].args.vestingVault,
      burn: logs[0].args.burnVault
    };
  } catch (_) {}
  if (!vaults) {
    // viem returns tuple result only to eth_call. If event parsing is unavailable, keep the tx hash
    // and require a refresh / registry read in the next phase.
    vaults = { liquidity: '', airdrop: '', vesting: '', burn: '' };
  }
  allocationPlan.recipients = { ...allocationRecipients(input), ...vaults };
  allocationPlan.status = 'VAULTS_CREATED';
  allocationPlan.vaultsDeployed = true;
  allocationPlan.vaultDeploymentTxHash = hash;
  allocationPlan.vaultRegistry = vaultRegistryAddress(input);
  if (vaults && vaults.burn) allocationPlan.burnRoleGrantTxHash = await grantBurnRoleToVault(env, tokenAddress, vaults.burn, onLog);
  return { hash, receipt, vaults, input: payload };
}

async function grantBurnRoleToVault(env, tokenAddress, burnVault, onLog) {
  if (!env || !isAddr(tokenAddress) || !isAddr(burnVault) || isZeroAddr(burnVault)) return null;
  try {
    onLog && onLog('Granting native burn role to Burn Vault…');
    const h = await env.walletClient.writeContract({ account: env.account, chain: env.network.chain, address: tokenAddress, abi: Auronhood_ABI, functionName: 'grantRole', args: [ROLES.BURN_ROLE, burnVault] });
    const r = await env.publicClient.waitForTransactionReceipt({ hash: h });
    if (r.status !== 'success') throw new Error('Native burn role grant reverted.');
    return h;
  } catch (e) {
    onLog && onLog('⚠ Burn Vault BURN_ROLE not granted yet. Native scheduled burn will revert until this role is granted.');
    try { console.warn('[Auronhood] grant burn role failed:', e); } catch (_) {}
    return null;
  }
}

async function transferAuronhoodAllocation(env, tokenAddress, allocationPlan, onLog) {
  const recipients = allocationPlan.recipients || {};
  const items = [
    ['liquidity', recipients.liquidity, BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.liquidity) || '0')],
    ['airdrop', recipients.airdrop, BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.airdrop) || '0')],
    ['vesting', recipients.vesting, BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.vesting) || '0')],
    ['burnPool', recipients.burn, BigInt((allocationPlan.amountsWei && allocationPlan.amountsWei.burnPool) || '0')]
  ].filter(x => x[2] > 0n && isAddr(x[1]) && !isZeroAddr(x[1]));
  const hashes = [];
  for (const [bucket, to, amount] of items) {
    onLog && onLog('Funding ' + bucket + ' vault…');
    const h = await env.walletClient.writeContract({ account: env.account, chain: env.network.chain, address: tokenAddress, abi: Auronhood_ABI, functionName: 'transfer', args: [to, amount] });
    const r = await env.publicClient.waitForTransactionReceipt({ hash: h });
    if (r.status !== 'success') throw new Error('Robinhood token transfer failed for ' + bucket + '.');
    hashes.push(h);
  }
  return hashes;
}

function shortVaultStatus(addr) {
  return isZeroAddr(addr) ? 'RESERVED' : 'CONFIGURED';
}
function createSingleSidedLiquidityPlan(tokenAddress, allocationPlan = {}, input = {}) {
  const quote = input.quoteTokenAddress || LIQUIDITY_CFG.quoteTokenAddress || (AURON_CFG.uniswapV4 && AURON_CFG.uniswapV4.weth) || '0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73';
  const poolManager = input.poolManager || LIQUIDITY_CFG.poolManager || (AURON_CFG.uniswapV4 && AURON_CFG.uniswapV4.poolManager) || '';
  const positionManager = input.positionManager || LIQUIDITY_CFG.positionManager || (AURON_CFG.uniswapV4 && AURON_CFG.uniswapV4.positionManager) || '';
  const hook = input.hook || LIQUIDITY_CFG.hook || '0x0000000000000000000000000000000000000000';
  return {
    pair: LIQUIDITY_CFG.pair || 'Token/WETH',
    mode: LIQUIDITY_CFG.mode || 'SINGLE_SIDED_Auronhood',
    baseToken: tokenAddress || '',
    quoteToken: quote,
    quoteSymbol: LIQUIDITY_CFG.quoteToken || 'WETH',
    initialQuoteRequired: false,
    amountAuronhoodWei: String((allocationPlan.amountsWei && allocationPlan.amountsWei.liquidity) || '0'),
    amountQuoteWei: '0',
    poolManager,
    positionManager,
    hook,
    lpFeeTier: Number(input.lpFeeTier || LIQUIDITY_CFG.lpFeeTier || (AURON_CFG.uniswapV4 && AURON_CFG.uniswapV4.lpFeeTier) || 10000),
    tickSpacing: Number(input.tickSpacing || LIQUIDITY_CFG.tickSpacing || (AURON_CFG.uniswapV4 && AURON_CFG.uniswapV4.tickSpacing) || 200),
    status: 'RESERVED',
    active: false,
    poolId: '',
    positionId: '',
    activatedAt: null
  };
}
function createVaultPlan(tokenAddress, allocationPlan = {}, input = {}) {
  const recipients = allocationPlan.recipients || allocationRecipients(input);
  const vaults = {
    liquidity: {
      label: 'Liquidity',
      address: recipients.liquidity || '',
      status: shortVaultStatus(recipients.liquidity),
      amountWei: String((allocationPlan.amountsWei && allocationPlan.amountsWei.liquidity) || '0'),
      purpose: 'single-sided token liquidity reserve'
    },
    airdrop: {
      label: 'Airdrop',
      address: recipients.airdrop || '',
      status: shortVaultStatus(recipients.airdrop),
      amountWei: String((allocationPlan.amountsWei && allocationPlan.amountsWei.airdrop) || '0'),
      purpose: 'community claim reserve',
      root: input.airdropRoot || '',
      claimsUri: input.airdropClaimsUri || '',
      schedule: createAirdropSchedule(input.launchStartedAt || input.startedAt || now(), allocationPlan),
      claimsOpen: false
    },
    vesting: {
      label: 'Creator Vesting',
      address: recipients.vesting || '',
      status: shortVaultStatus(recipients.vesting),
      amountWei: String((allocationPlan.amountsWei && allocationPlan.amountsWei.vesting) || '0'),
      purpose: 'creator locked allocation'
    },
    burn: {
      label: 'Burn',
      address: recipients.burn || '',
      status: shortVaultStatus(recipients.burn),
      amountWei: String((allocationPlan.amountsWei && allocationPlan.amountsWei.burnPool) || '0'),
      purpose: 'reserved burn pool',
      schedule: createBurnSchedule(input.launchStartedAt || input.startedAt || now(), allocationPlan),
      reserved: true
    }
  };
  return {
    mode: VAULT_CFG.mode || 'PER_TOKEN',
    deployStrategy: VAULT_CFG.deployStrategy || 'CLONE_OR_DEDICATED',
    userFacingTechnicalTerms: false,
    status: Object.values(vaults).some(v => v.status === 'CONFIGURED') ? 'PARTIALLY_CONFIGURED' : 'RESERVED',
    tokenAddress: tokenAddress || '',
    vaults
  };
}
function vaultInputFromResult(res = {}, input = {}) {
  const v = (res.vaultDeployment && res.vaultDeployment.vaults) || {};
  return {
    ...input,
    liquidityAddress: v.liquidity || input.liquidityAddress,
    airdropAddress: v.airdrop || input.airdropAddress,
    vestingAddress: v.vesting || input.vestingAddress,
    burnAddress: v.burn || input.burnAddress
  };
}
function applyVaultAddressesToPlan(rec, vaults = {}) {
  if (!rec) return rec;
  rec.allocationPlan = rec.allocationPlan || {};
  const prior = rec.allocationPlan.recipients || {};
  rec.allocationPlan.recipients = {
    ...prior,
    liquidity: vaults.liquidity || prior.liquidity || '',
    airdrop: vaults.airdrop || prior.airdrop || '',
    vesting: vaults.vesting || prior.vesting || '',
    burn: vaults.burn || prior.burn || ''
  };
  if (rec.vaultPlan && rec.vaultPlan.vaults) {
    ['liquidity', 'airdrop', 'vesting', 'burn'].forEach(k => {
      const a = rec.allocationPlan.recipients[k];
      rec.vaultPlan.vaults[k] = rec.vaultPlan.vaults[k] || {};
      if (isAddr(a) && !isZeroAddr(a)) {
        rec.vaultPlan.vaults[k].address = a;
        rec.vaultPlan.vaults[k].status = 'CONFIGURED';
      }
    });
  }
  return rec;
}
function recordTokenAddress(rec, kind) {
  if (!rec) return '';
  if (kind === 'mainnet' && rec.mainnet && rec.mainnet.tokenAddress) return rec.mainnet.tokenAddress;
  if (rec.testnet && rec.testnet.tokenAddress) return rec.testnet.tokenAddress;
  if (rec.mainnet && rec.mainnet.tokenAddress) return rec.mainnet.tokenAddress;
  return rec.address || rec.tokenAddress || '';
}
async function verifyVaultsOnChain(idOrRecord, opts = {}) {
  const rec = typeof idOrRecord === 'string' ? getRecord(idOrRecord) : idOrRecord;
  if (!rec) throw new Error('Robinhood launch record was not found.');
  const kind = opts.kind || ((rec.mainnet && rec.mainnet.tokenAddress) ? 'mainnet' : 'testnet');
  const token = opts.tokenAddress || recordTokenAddress(rec, kind);
  if (!isAddr(token)) throw new Error('Robinhood token address was not found.');
  const registry = opts.vaultRegistry || vaultRegistryAddress(opts);
  const client = opts.publicClient || publicClient(kind);
  let vaults = (rec.allocationPlan && rec.allocationPlan.recipients) || {};
  if (isAddr(registry) && !isZeroAddr(registry)) {
    try {
      const r = await client.readContract({ address: registry, abi: VAULT_REGISTRY_ABI, functionName: 'vaultsOf', args: [token] });
      vaults = {
        liquidity: r.liquidityVault || (Array.isArray(r) ? r[0] : ''),
        airdrop: r.airdropVault || (Array.isArray(r) ? r[1] : ''),
        vesting: r.vestingVault || (Array.isArray(r) ? r[2] : ''),
        burn: r.burnVault || (Array.isArray(r) ? r[3] : '')
      };
      applyVaultAddressesToPlan(rec, vaults);
    } catch (_) {}
    try {
      const l = await client.readContract({ address: registry, abi: VAULT_REGISTRY_ABI, functionName: 'liquidityOf', args: [token] });
      const active = !!(l.active || (Array.isArray(l) && l[0]));
      const poolId = l.poolId || (Array.isArray(l) ? l[5] : '');
      const positionId = l.positionId || (Array.isArray(l) ? l[6] : 0n);
      rec.liquidity = { ...(rec.liquidity || {}), active, poolId: String(poolId || ''), positionId: String(positionId || ''), network: kind };
      rec.liquidityPlan = { ...(rec.liquidityPlan || createSingleSidedLiquidityPlan(token, rec.allocationPlan || {}, opts)), active, status: active ? 'ACTIVE' : 'RESERVED', poolId: String(poolId || ''), positionId: String(positionId || '') };
    } catch (_) {}
  }
  rec.vaultPlan = rec.vaultPlan || createVaultPlan(token, rec.allocationPlan || {}, opts);
  rec.vaultPlan.lastVerifiedAt = now();
  rec.vaultPlan.onChainVerified = false;
  const checks = [
    ['liquidity', vaults.liquidity, BigInt((rec.allocationPlan && rec.allocationPlan.amountsWei && rec.allocationPlan.amountsWei.liquidity) || '0')],
    ['airdrop', vaults.airdrop, BigInt((rec.allocationPlan && rec.allocationPlan.amountsWei && rec.allocationPlan.amountsWei.airdrop) || '0')],
    ['vesting', vaults.vesting, BigInt((rec.allocationPlan && rec.allocationPlan.amountsWei && rec.allocationPlan.amountsWei.vesting) || '0')],
    ['burn', vaults.burn, BigInt((rec.allocationPlan && rec.allocationPlan.amountsWei && rec.allocationPlan.amountsWei.burnPool) || '0')]
  ];
  let okCount = 0;
  let required = 0;
  for (const [key, addr, expected] of checks) {
    if (!rec.vaultPlan.vaults[key]) rec.vaultPlan.vaults[key] = {};
    if (expected > 0n) required++;
    if (!isAddr(addr) || isZeroAddr(addr)) {
      rec.vaultPlan.vaults[key].status = 'PENDING';
      continue;
    }
    rec.vaultPlan.vaults[key].address = addr;
    try {
      const bal = await client.readContract({ address: token, abi: Auronhood_ABI, functionName: 'balanceOf', args: [addr] });
      rec.vaultPlan.vaults[key].balanceWei = String(bal);
      rec.vaultPlan.vaults[key].expectedWei = String(expected);
      rec.vaultPlan.vaults[key].funded = expected === 0n ? true : BigInt(bal) >= expected;
      rec.vaultPlan.vaults[key].status = rec.vaultPlan.vaults[key].funded ? 'FUNDED' : 'UNDERFUNDED';
      if (rec.vaultPlan.vaults[key].funded && expected > 0n) okCount++;
    } catch (_) {
      rec.vaultPlan.vaults[key].status = 'CONFIGURED';
    }
  }
  rec.vaultPlan.onChainVerified = required === 0 ? true : okCount === required;
  rec.allocationPlan = rec.allocationPlan || {};
  if (rec.vaultPlan.onChainVerified) rec.allocationPlan.status = 'FUNDED';
  saveRecord(rec);
  return rec;
}

function markVaultConfigured(tokenAddress, kind, address, extra = {}) {
  const rec = getRecord(tokenAddress);
  if (!rec || !rec.projectId) throw new Error('Robinhood launch record was not found.');
  rec.vaultPlan = rec.vaultPlan || createVaultPlan(tokenAddress, rec.allocationPlan || {}, {});
  const key = String(kind || '').trim();
  if (!rec.vaultPlan.vaults || !rec.vaultPlan.vaults[key]) throw new Error('Unknown vault kind: ' + key);
  rec.vaultPlan.vaults[key] = { ...rec.vaultPlan.vaults[key], address, status: isZeroAddr(address) ? 'RESERVED' : 'CONFIGURED', ...extra };
  rec.vaultPlan.status = Object.values(rec.vaultPlan.vaults).some(v => v.status === 'CONFIGURED') ? 'PARTIALLY_CONFIGURED' : 'RESERVED';
  saveRecord(rec);
  return rec;
}
function markAirdropReady(tokenAddress, data = {}) {
  const rec = getRecord(tokenAddress);
  if (!rec || !rec.projectId) throw new Error('Robinhood launch record was not found.');
  rec.vaultPlan = rec.vaultPlan || createVaultPlan(tokenAddress, rec.allocationPlan || {}, {});
  rec.vaultPlan.vaults = rec.vaultPlan.vaults || {};
  rec.vaultPlan.vaults.airdrop = { ...(rec.vaultPlan.vaults.airdrop || {}), status: 'ACTIVE', claimsOpen: true, address: data.address || (rec.vaultPlan.vaults.airdrop && rec.vaultPlan.vaults.airdrop.address) || '', root: data.root || '', claimsUri: data.claimsUri || '', activatedAt: data.activatedAt || now() };
  saveRecord(rec);
  return rec;
}

function markBurnReleased(tokenAddress, data = {}) {
  const rec = getRecord(tokenAddress);
  if (!rec || !rec.projectId) throw new Error('Robinhood launch record was not found.');
  const base = rec.burnSchedule || (rec.vaultPlan && rec.vaultPlan.vaults && rec.vaultPlan.vaults.burn && rec.vaultPlan.vaults.burn.schedule) || createBurnSchedule(data.startedAt || now(), rec.allocationPlan || {});
  const burned = BigInt(base.burnedWei || '0') + BigInt(data.amountWei || '0');
  const total = BigInt(base.amountWei || (rec.allocationPlan && rec.allocationPlan.amountsWei && rec.allocationPlan.amountsWei.burnPool) || '0');
  const remaining = total > burned ? total - burned : 0n;
  const nextEpoch = Number(base.nextEpoch || 0) + 1;
  const epochMs = Math.max(1, Number(base.epochLengthDays || 10)) * 86400000;
  rec.burnSchedule = {
    ...base,
    status: remaining > 0n ? 'SCHEDULED' : 'COMPLETE',
    burnedWei: burned.toString(),
    remainingWei: remaining.toString(),
    nextEpoch,
    lastBurnAt: data.executedAt || now(),
    nextBurnAt: (data.executedAt || now()) + epochMs,
    history: [ ...(base.history || []), { epoch: nextEpoch, amountWei: String(data.amountWei || '0'), txHash: data.txHash || '', executedAt: data.executedAt || now() } ]
  };
  rec.vaultPlan = rec.vaultPlan || createVaultPlan(tokenAddress, rec.allocationPlan || {}, {});
  rec.vaultPlan.vaults = rec.vaultPlan.vaults || {};
  rec.vaultPlan.vaults.burn = { ...(rec.vaultPlan.vaults.burn || {}), status: rec.burnSchedule.status, schedule: rec.burnSchedule };
  saveRecord(rec);
  return rec;
}
function buildMintPlan(account, allocationPlan, input = {}) {
  const recipients = allocationRecipients(input);
  const totalWei = BigInt(allocationPlan.totalWei || '0');
  const planned = [
    ['liquidity', recipients.liquidity, BigInt(allocationPlan.amountsWei.liquidity || '0')],
    ['airdrop', recipients.airdrop, BigInt(allocationPlan.amountsWei.airdrop || '0')],
    ['vesting', recipients.vesting, BigInt(allocationPlan.amountsWei.vesting || '0')],
    ['burnPool', recipients.burn, BigInt(allocationPlan.amountsWei.burnPool || '0')],
    ['creatorUnlocked', account, BigInt(allocationPlan.amountsWei.creatorUnlocked || '0')]
  ];
  const plan = [];
  let assigned = 0n;
  for (const [bucket, to, amount] of planned) {
    if (amount <= 0n) continue;
    if (bucket !== 'creatorUnlocked' && isZeroAddr(to)) continue;
    plan.push({ bucket, to, amount });
    assigned += amount;
  }
  if (assigned <= 0n) {
    plan.length = 0;
    if (totalWei > 0n) plan.push({ bucket: 'creatorReserve', to: account, amount: totalWei });
    allocationPlan.status = 'PENDING_VAULT_DEPLOY';
    allocationPlan.vaultsDeployed = false;
  } else if (assigned < totalWei) {
    plan.push({ bucket: 'creatorRemainder', to: account, amount: totalWei - assigned });
    allocationPlan.status = 'PARTIALLY_FUNDED';
    allocationPlan.vaultsDeployed = false;
  } else {
    allocationPlan.status = 'FUNDED';
    allocationPlan.vaultsDeployed = true;
  }
  allocationPlan.mintPlan = plan.map(x => ({ bucket: x.bucket, to: x.to, amountWei: x.amount.toString() }));
  allocationPlan.recipients = recipients;
  return plan;
}
function isTradingEnabled(obj) {
  const t = obj || {};
  const rec = t.projectId ? t : (t.auronhoodProjectId || t.address || t.testnetTokenAddress ? getRecord(t.auronhoodProjectId || t.address || t.testnetTokenAddress) : null);
  const onMainnet = !!(t.mainnetTokenAddress || t.launchStage === 'MAINNET_LIVE' || (rec && rec.mainnet && rec.mainnet.tokenAddress));
  const active = !!(t.tradingActive || t.liquidityActive || t.pool || t.liquidityPool || (rec && rec.liquidity && rec.liquidity.active));
  if (!t.auronhood && !(rec && rec.auronhood)) return true;
  if (TRADING_CFG.requireLiquidityActive === false) return TRADING_CFG.enabledOnTestnet || TRADING_CFG.enabledOnMainnet || active;
  // Once the registry says liquidity is active, trading may unlock on testnet too.
  if (active) return true;
  if (!onMainnet && TRADING_CFG.enabledOnTestnet !== true) return false;
  if (onMainnet && TRADING_CFG.enabledOnMainnet !== true) return false;
  return false;
}
function tradingLockReason(obj) {
  const t = obj || {};
  if (!t.auronhood) return '';
  if (isTradingEnabled(t)) return '';
  const main = !!(t.mainnetTokenAddress || t.launchStage === 'MAINNET_LIVE');
  return 'Trading unlocks after liquidity activation.';
}

function autoActivateLiquidityEnabled(input = {}) {
  if (input.autoActivateLiquidity === false) return false;
  const cfg = (AURON_CFG.auronhood && AURON_CFG.auronhood.phase2 && AURON_CFG.auronhood.phase2.liquidity) || {};
  return cfg.autoActivateAfterLaunch !== false;
}
async function autoActivateLaunchLiquidity(rec, input = {}) {
  if (!rec || !rec.testnet || !rec.testnet.tokenAddress) return null;
  if (!autoActivateLiquidityEnabled(input)) return null;
  const token = rec.testnet.tokenAddress;
  const log = input.onLog || (() => {});
  try {
    log('Preparing Robinhood/WETH liquidity activation…');
    log('  - user launch stays 1 wallet signature');
    log('  - admin relayer activates liquidity in the background');
    const response = await fetch('/api/auronhood/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    const out = await response.json().catch(() => null);
    if (!response.ok || !out || out.ok === false) {
      const reason = (out && (out.error || out.reason)) || 'Admin relayer is not configured yet.';
      throw new Error(reason);
    }
    rec.liquidity = { active: true, pool: out.poolId || '', poolId: out.poolId || '', positionId: out.positionId || '', txHash: out.hash || '', activatedAt: now(), network: 'testnet', relayer: out.relayer || '' };
    rec.liquidityPlan = { ...(rec.liquidityPlan || {}), active: true, status: 'ACTIVE', poolId: out.poolId || '', positionId: out.positionId || '', activatedAt: now() };
    rec.tradingActive = true;
    rec.liquidityActive = true;
    saveRecord(rec);
    log('✓ Liquidity activated by admin relayer. Trading Active.');
    try { window.dispatchEvent(new CustomEvent('auron:auronhood-liquidity-active', { detail: rec })); } catch (_) {}
    return out;
  } catch (e) {
    const msg = e && (e.shortMessage || e.message) || String(e || 'Liquidity activation pending');
    rec.liquidity = { ...(rec.liquidity || {}), active: false, status: 'PREPARING', error: msg, network: 'testnet' };
    rec.liquidityPlan = { ...(rec.liquidityPlan || {}), active: false, status: 'PREPARING', error: msg };
    saveRecord(rec);
    try { console.warn('[Auronhood] relayer activation pending:', e); } catch (_) {}
    log('⚠ Trading is not available yet. Please contact Auron support — liquidity never needs manual activation.');
    log('  - ' + msg);
    return null;
  }
}
function markLiquidityActive(tokenAddress, data = {}) {
  const rec = getRecord(tokenAddress);
  if (!rec || !rec.projectId) throw new Error('Robinhood launch record was not found.');
  rec.liquidity = { active: true, pool: data.pool || data.liquidityPool || '', poolId: data.poolId || '', positionId: data.positionId || '', txHash: data.txHash || '', activatedAt: data.activatedAt || now(), network: data.network || 'mainnet' };
  rec.liquidityPlan = { ...(rec.liquidityPlan || createSingleSidedLiquidityPlan(tokenAddress, rec.allocationPlan || {}, {})), active: true, status: 'ACTIVE', poolId: data.poolId || data.pool || data.liquidityPool || '', positionId: data.positionId || '', activatedAt: data.activatedAt || now() };
  saveRecord(rec);
  return rec;
}

function makeSalt(input) {
  input = input || {};
  if (/^0x[0-9a-fA-F]{64}$/.test(String(input.salt || ''))) return String(input.salt);
  const seed = [
    'auron-auronhood-v1',
    String(input.creator || '').toLowerCase(),
    String(input.name || '').trim(),
    normSym(input.symbol),
    String(input.origin || 'launchpad'),
    String(input.collectionAddress || ''),
    String(input.clientNonce || input.createdMs || Date.now())
  ].join('|');
  return keccak256(stringToHex(seed));
}

function encodeAssetParams({ name, symbol, admin, decimals }) {
  return encodeAbiParameters([
    { type: 'tuple', components: [
      { name: 'version', type: 'uint8' },
      { name: 'name', type: 'string' },
      { name: 'symbol', type: 'string' },
      { name: 'initialAdmin', type: 'address' },
      { name: 'decimals', type: 'uint8' }
    ] }
  ], [{ version: 1, name, symbol, initialAdmin: admin, decimals }]);
}

function initCallsFor({ account, operator, supplyCapWei, contractURI, metadata }) {
  const calls = [];
  if (account && isAddr(account)) {
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'grantRole', args: [ROLES.MINT_ROLE, account] }));
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'grantRole', args: [ROLES.BURN_ROLE, account] }));
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'grantRole', args: [ROLES.METADATA_ROLE, account] }));
  }
  if (operator && isAddr(operator) && lower(operator) !== lower(account)) {
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'grantRole', args: [ROLES.MINT_ROLE, operator] }));
  }
  if (supplyCapWei && supplyCapWei > 0n) {
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'updateSupplyCap', args: [supplyCapWei] }));
  }
  if (contractURI) {
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'updateContractURI', args: [String(contractURI)] }));
  }
  metadata = metadata || {};
  Object.keys(metadata).forEach((k) => {
    if (!k) return;
    const v = metadata[k];
    if (v == null || v === '') return;
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'updateExtraMetadata', args: [String(k), String(v)] }));
  });
  return calls;
}

function initCallsForV20({ contractURI, metadata }) {
  const calls = [];
  if (contractURI) {
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'updateContractURI', args: [String(contractURI)] }));
  }
  Object.entries(metadata || {}).forEach(([key, value]) => {
    if (!key || value == null || value === '') return;
    calls.push(encodeFunctionData({ abi: Auronhood_ABI, functionName: 'updateExtraMetadata', args: [String(key), String(value)] }));
  });
  return calls;
}

async function checkActivation(kind = 'testnet', variant = 'ASSET') {
  if (!isAddr(ACTIVATION) || ACTIVATION === '0x0000000000000000000000000000000000000000') return true; // testnet/local fork: no Activation Registry, feature gate not enforced
  const n = CHAINS[kind] || CHAINS.testnet;
  const pc = publicClient(n.key);
  return pc.readContract({ address: ACTIVATION, abi: ACTIVATION_ABI, functionName: 'isActivated', args: [featureFor(variant)] });
}

async function connect(kind = 'testnet') {
  const n = CHAINS[kind] || CHAINS.testnet;
  const session = await requireSession(n);
  const walletClient = createWalletClient({ chain: n.chain, transport: custom(session.provider) });
  return {
    provider: session.provider,
    walletClient,
    account: session.address,
    network: n,
    publicClient: publicClient(n.key)
  };
}



function creatorFeeHookAddress(input) {
  const h = (input && (input.creatorFeeHook || input.hook)) || (AURON_CFG.auronhood && AURON_CFG.auronhood.phase2 && AURON_CFG.auronhood.phase2.liquidity && AURON_CFG.auronhood.phase2.liquidity.hook) || AURON_CFG.hook || '';
  return isAddr(h) && !isZeroAddr(h) ? h : '';
}
function clampCreatorFeeBps(v) {
  const fees = AURON_CFG.fees || {};
  const min = Number(fees.creatorFeeMinBps || 0);
  const max = Number(fees.creatorFeeMaxBps || 500);
  const n = Math.round(Number(v || 0));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(min, Math.min(max, n));
}
async function configureCreatorFeeHook(env, token, receiver, creatorFeeBps, input = {}, onLog) {
  const hook = creatorFeeHookAddress(input);
  if (!hook) return null;
  const fee = clampCreatorFeeBps(creatorFeeBps);
  if (!fee) return null;
  try {
    const code = await env.publicClient.getBytecode({ address: hook });
    if (!code || code === '0x') return null;
    // Only CreatorFeeHook exposes this view. Existing legacy hooks will fail here and be skipped safely.
    await env.publicClient.readContract({ address: hook, abi: CREATOR_FEE_HOOK_ABI, functionName: 'creatorFeeBpsFor', args: [token] });
    onLog && onLog('Configuring Creator Fee Hook for this Robinhood token…');
    const hash = await env.walletClient.writeContract({
      account: env.account,
      chain: env.network.chain,
      address: hook,
      abi: CREATOR_FEE_HOOK_ABI,
      functionName: 'configureToken',
      args: [token, receiver, fee],
      gas: 200000n
    });
    const receipt = await env.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error('Creator fee hook configuration reverted.');
    onLog && onLog('✓ Creator Fee Hook configured: ' + (fee / 100).toFixed(2) + '%');
    return { hook, hash, feeBps: fee };
  } catch (e) {
    onLog && onLog('Creator Fee Hook configuration skipped: ' + String((e && (e.shortMessage || e.message)) || e));
    return null;
  }
}

async function createAuronhoodV20Atomic({ kind = 'testnet', env, account, name, symbol, decimals, supply, supplyWei, supplyCapWei, salt, contractURI, creatorFeeBps, origin, collectionAddress, collectionName, allocationPlan, params, launchStartedAt, onLog, ...input }) {
  const orchestrator = v20LaunchOrchestratorAddress(input);
  if (!v20LaunchReady(input)) throw new Error('Robinhood launch engine is not configured yet. Please try again shortly.');
  env = env || await connect(kind);

  const code = await env.publicClient.getBytecode({ address: orchestrator });
  if (!code || code === '0x') throw new Error('Robinhood launch engine is not available on this network yet. Please try again shortly.');

  const feeBps = clampCreatorFeeBps(creatorFeeBps);
  if (feeBps < 150 || feeBps > 500) throw new Error('Creator Fee must be between 1.5% and 5%.');

  const predicted = await env.publicClient.readContract({
    address: FACTORY,
    abi: FACTORY_ABI,
    functionName: 'getAuronhoodAddress',
    args: [0, orchestrator, salt]
  });

  const executor = input.liquidityExecutor || currentAuronhoodLiquidityExecutor();
  if (!isAddr(executor) || isZeroAddr(executor)) {
    throw new Error('Automatic trading infrastructure is not configured. No transaction was sent.');
  }

  const metadata = {
    auronOrigin: origin || 'launchpad',
    creatorFeeBps: String(feeBps),
    allocationStatus: 'ATOMIC_V20',
    liquidityBps: String(allocationPlan.bps.liquidity),
    creatorVestingBps: String(allocationPlan.bps.vesting),
    vaultSchema: 'FOUR_VAULTS_V20',
    vaultBps: String(allocationPlan.bps.vault || 0),
    airdropBps: String(allocationPlan.bps.airdrop),
    burnPoolBps: String(allocationPlan.bps.burnPool),
    collectionAddress: collectionAddress || '',
    collectionName: collectionName || ''
  };

  const paramsV20 = encodeAssetParams({ name, symbol, admin: orchestrator, decimals });
  const initCalls = initCallsForV20({ contractURI, metadata });
  const vaultInput = createVaultDeploymentInput(predicted, account, allocationPlan || {}, {
    ...input,
    launchStartedAt,
    liquidityManager: executor,
    airdropPublisher: input.airdropPublisher || VAULT_CFG.airdropPublisher || AURON_CFG.treasury
  });
  vaultInput.token = ZERO_ADDRESS;
  vaultInput.creator = account;

  const amountAuronhood = BigInt(vaultInput.liquidityAmount || 0n);
  if (amountAuronhood <= 0n) throw new Error('Liquidity allocation is zero. No transaction was sent.');

  onLog && onLog('Preparing automatic Robinhood/WETH liquidity before wallet signature…');
  let token0 = '';
  try {
    const key = await env.publicClient.readContract({
      address: executor,
      abi: Auronhood_V4_EXECUTOR_MIN_ABI,
      functionName: 'poolKeyFor',
      args: [predicted]
    });
    token0 = key.currency0 || key[0] || '';
  } catch (error) {
    throw new Error('Automatic trading configuration could not be verified. No transaction was sent. ' + readableContractError(error));
  }

  const tokenIsCurrency0 = lower(token0) === lower(predicted);
  const fixed = mcapSyncedV4ParamsForPredictedToken(predicted, tokenIsCurrency0, {
    supply,
    startMcap: input.startMcap,
    ethUsd: input.ethUsd
  });
  const sqrtLower = getSqrtRatioAtTick(fixed.tickLower);
  const sqrtUpper = getSqrtRatioAtTick(fixed.tickUpper);
  const rawLiquidity = liquidityForSingleSidedAmount(amountAuronhood, sqrtLower, sqrtUpper, tokenIsCurrency0);
  if (rawLiquidity <= 0n) throw new Error('Calculated liquidity is zero. No transaction was sent.');

  const factoryValue = BigInt(input.factoryValue || 0n);
  const liquidityValue = BigInt(input.liquidityValue || 0n);
  const txValue = factoryValue + liquidityValue;
  let simulationRequest = null;
  let selectedLiquidity = 0n;
  let lastSimulationError = null;

  for (const candidate of safeLiquidityCandidates(rawLiquidity)) {
    const launchInput = {
      variant: 0,
      salt,
      params: paramsV20,
      initCalls,
      vaultInput,
      creatorFeeBps: feeBps,
      factoryValue,
      amountAuronhood,
      sqrtPriceX96: fixed.sqrtPriceX96,
      tickLower: fixed.tickLower,
      tickUpper: fixed.tickUpper,
      liquidity: candidate
    };
    try {
      onLog && onLog('Simulating token + vaults + creator fee + liquidity + trading…');
      const sim = await env.publicClient.simulateContract({
        account,
        chain: env.network.chain,
        address: orchestrator,
        abi: V20_LAUNCH_ORCHESTRATOR_ABI,
        functionName: 'launch',
        args: [launchInput],
        value: txValue,
        gas: input.simulationGas || 18_000_000n
      });
      simulationRequest = { ...sim.request };
      try { delete simulationRequest.gas; } catch (_) { simulationRequest.gas = undefined; }
      selectedLiquidity = candidate;
      break;
    } catch (error) {
      lastSimulationError = error;
    }
  }

  if (!simulationRequest || selectedLiquidity <= 0n) {
    throw new Error('Token creation could not be completed — no wallet signature was requested and nothing was charged. ' + readableContractError(lastSimulationError));
  }

  onLog && onLog('Requesting ONE signature for the complete atomic launch…');
  const hash = await env.walletClient.writeContract(simulationRequest);
  const receipt = await env.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Robinhood launch transaction reverted.');

  let token = predicted;
  let vaults = { liquidity: '', airdrop: '', vesting: '', burn: '' };
  let poolId = '';
  let positionId = '0';
  try {
    const logs = parseEventLogs({ abi: V20_LAUNCH_ORCHESTRATOR_ABI, eventName: 'AuronhoodLaunchedV20', logs: receipt.logs });
    if (logs && logs[0] && logs[0].args) {
      const event = logs[0].args;
      token = event.token || token;
      vaults = {
        liquidity: event.liquidityVault || '',
        airdrop: event.airdropVault || '',
        vesting: event.vestingVault || '',
        burn: event.burnVault || ''
      };
      poolId = event.poolId || '';
      positionId = String(event.positionId || '0');
    }
  } catch (_) {}

  allocationPlan.recipients = { ...allocationRecipients(input), ...vaults };
  allocationPlan.status = 'FUNDED_AND_TRADING';
  allocationPlan.vaultsDeployed = true;
  allocationPlan.vaultDeploymentTxHash = hash;
  allocationPlan.vaultRegistry = vaultRegistryAddress(input);
  allocationPlan.oneClickOrchestrator = orchestrator;
  allocationPlan.mintPlan = [
    { bucket: 'liquidity', to: vaults.liquidity, amountWei: String(allocationPlan.amountsWei?.liquidity || '0') },
    { bucket: 'airdrop', to: vaults.airdrop, amountWei: String(allocationPlan.amountsWei?.airdrop || '0') },
    { bucket: 'vesting', to: vaults.vesting, amountWei: String(allocationPlan.amountsWei?.vesting || '0') },
    { bucket: 'burnPool', to: vaults.burn, amountWei: String(allocationPlan.amountsWei?.burnPool || '0') }
  ];

  return {
    tokenAddress: token,
    txHash: hash,
    mintHash: hash,
    mintHashes: [hash],
    receipt,
    predicted,
    salt,
    account,
    decimals,
    supplyWei: supplyWei.toString(),
    supply: formatUnits(supplyWei, decimals),
    allocationPlan,
    vaultDeployment: { hash, receipt, vaults, input: vaultInput, oneClick: true, orchestrator, version: 'V20' },
    liquidityActivation: { active: true, poolId, positionId, executor, amountAuronhood: String(amountAuronhood), liquidity: String(selectedLiquidity) },
    network: env.network,
    oneClick: true,
    atomic: true,
    version: 'V20',
    launchEthUsd: fixed.ethUsd,
    creatorFeeHook: { hook: creatorFeeHookAddress(input), hash, feeBps, automatic: true }
  };
}

async function createAuronhoodWithVaultsOneClick({ kind = 'testnet', env, account, name, symbol, decimals, supply, supplyWei, supplyCapWei, salt, contractURI, creatorFeeBps, origin, collectionAddress, collectionName, allocationPlan, params, launchStartedAt, onLog, ...input }) {
  const orchestrator = launchOrchestratorAddress(input);
  if (!launchOrchestratorReady(input)) throw new Error('Auron Robinhood one-click orchestrator is not configured yet.');
  env = env || await connect(kind);
  const predicted = await env.publicClient.readContract({ address: FACTORY, abi: FACTORY_ABI, functionName: 'getAuronhoodAddress', args: [0, orchestrator, salt] });
  const metadata = {
    auronOrigin: origin || 'launchpad',
    creatorFeeBps: creatorFeeBps == null ? '' : String(creatorFeeBps),
    allocationStatus: 'FUNDED_4_VAULTS',
    liquidityBps: String(allocationPlan.bps.liquidity),
    creatorVestingBps: String(allocationPlan.bps.vesting),
    vaultSchema: 'FOUR_VAULTS',
    vaultBps: String(allocationPlan.bps.vault || 0),
    airdropBps: String(allocationPlan.bps.airdrop),
    burnPoolBps: String(allocationPlan.bps.burnPool),
    collectionAddress: collectionAddress || '',
    collectionName: collectionName || ''
  };
  const initCalls = initCallsFor({ account, operator: orchestrator, supplyCapWei, contractURI, metadata });
  const vaultInput = createVaultDeploymentInput(predicted, account, allocationPlan || {}, { ...input, launchStartedAt });
  vaultInput.token = '0x0000000000000000000000000000000000000000';
  vaultInput.creator = account;
  onLog && onLog('Launching a Robinhood token + creating/funding 4 vaults in one wallet signature…');
  const hash = await env.walletClient.writeContract({
    account: env.account,
    chain: env.network.chain,
    address: orchestrator,
    abi: ORCHESTRATOR_ABI,
    functionName: 'launchAuronhoodWithVaults',
    args: [{ variant: 0, salt, params, initCalls, vaultInput }],
    gas: input.gas || 12000000n
  });
  const receipt = await env.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Robinhood one-click launch transaction reverted.');
  let token = predicted;
  let vaults = { liquidity: '', airdrop: '', vesting: '', burn: '' };
  try {
    const logs = parseEventLogs({ abi: ORCHESTRATOR_ABI, eventName: 'AuronhoodOneClickLaunched', logs: receipt.logs });
    if (logs && logs[0] && logs[0].args) {
      token = logs[0].args.token || token;
      vaults = {
        liquidity: logs[0].args.liquidityVault,
        airdrop: logs[0].args.airdropVault,
        vesting: logs[0].args.vestingVault,
        burn: logs[0].args.burnVault
      };
    }
  } catch (_) {}
  if (!vaults.liquidity) {
    try {
      const logs = parseEventLogs({ abi: VAULT_FACTORY_ABI, eventName: 'VaultSetCreated', logs: receipt.logs });
      if (logs && logs[0] && logs[0].args) vaults = {
        liquidity: logs[0].args.liquidityVault,
        airdrop: logs[0].args.airdropVault,
        vesting: logs[0].args.vestingVault,
        burn: logs[0].args.burnVault
      };
    } catch (_) {}
  }
  allocationPlan.recipients = { ...allocationRecipients(input), ...vaults };
  allocationPlan.status = 'FUNDED';
  allocationPlan.vaultsDeployed = true;
  allocationPlan.vaultDeploymentTxHash = hash;
  allocationPlan.vaultRegistry = vaultRegistryAddress(input);
  allocationPlan.oneClickOrchestrator = orchestrator;
  allocationPlan.burnRoleGrantTxHash = await grantBurnRoleToVault(env, token, vaults.burn, onLog);
  allocationPlan.mintPlan = [
    { bucket: 'liquidity', to: vaults.liquidity, amountWei: String(allocationPlan.amountsWei?.liquidity || '0') },
    { bucket: 'airdrop', to: vaults.airdrop, amountWei: String(allocationPlan.amountsWei?.airdrop || '0') },
    { bucket: 'vesting', to: vaults.vesting, amountWei: String(allocationPlan.amountsWei?.vesting || '0') },
    { bucket: 'burnPool', to: vaults.burn, amountWei: String(allocationPlan.amountsWei?.burnPool || '0') }
  ];
  const creatorFeeHook = await configureCreatorFeeHook(env, token, account, creatorFeeBps, input, onLog);
  return {
    tokenAddress: token,
    txHash: hash,
    mintHash: hash,
    mintHashes: [hash],
    receipt,
    predicted,
    salt,
    account,
    decimals,
    supplyWei: supplyWei.toString(),
    supply: formatUnits(supplyWei, decimals),
    allocationPlan,
    vaultDeployment: { hash, receipt, vaults, input: vaultInput, oneClick: true, orchestrator },
    network: env.network,
    oneClick: true,
    creatorFeeHook
  };
}

async function createAuronhood({ kind = 'testnet', name, symbol, decimals = 18, supply = '1000000000', supplyCap, creator, salt, contractURI = '', creatorFeeBps, origin = 'launchpad', collectionAddress = '', collectionName = '', allocation = {}, requireV20 = false, vaultBps, vestingBps, airdropBps, airdropEnabled, airdropVaultShareBps, liquidityAddress, vestingAddress, vaultAddress, airdropAddress, burnAddress, vaultFactory, vaultRegistry, launchStartedAt, onLog }) {
  name = String(name || '').trim();
  symbol = normSym(symbol);
  if (!name) throw new Error('Token name is required.');
  if (!symbol) throw new Error('Token symbol is required.');
  decimals = Math.max(6, Math.min(18, Number(decimals || 18)));
  const env = await connect(kind);
  const account = creator && isAddr(creator) ? creator : env.account;
  if (lower(account) !== lower(env.account)) throw new Error('Connected wallet must match the token creator.');
  onLog && onLog('Checking Robinhood Activation Registry on ' + env.network.name + '…');
  const activated = await checkActivation(kind, 'ASSET');
  if (!activated) throw new Error('Robinhood token is not activated on ' + env.network.name + ' yet.');
  const supplyWei = parseUnits(String(supply || '0').replace(/,/g, ''), decimals);
  const capInput = supplyCap == null || supplyCap === '' ? supply : supplyCap;
  const supplyCapWei = parseUnits(String(capInput || '0').replace(/,/g, ''), decimals);
  const allocationPlan = createAllocationPlan({ supply, ...(allocation || {}), origin, vaultBps, vestingBps, airdropBps, airdropEnabled, airdropVaultShareBps }, decimals);
  salt = makeSalt({ salt, creator: account, name, symbol, origin, collectionAddress });
  const params = encodeAssetParams({ name, symbol, admin: account, decimals });
  const metadata = {
    auronOrigin: origin || 'launchpad',
    creatorFeeBps: creatorFeeBps == null ? '' : String(creatorFeeBps),
    allocationStatus: 'PENDING_VAULT_DEPLOY',
    liquidityBps: String(allocationPlan.bps.liquidity),
    creatorVestingBps: String(allocationPlan.bps.vesting),
    vaultSchema: 'FOUR_VAULTS',
    vaultBps: String(allocationPlan.bps.vault || 0),
    airdropBps: String(allocationPlan.bps.airdrop),
    burnPoolBps: String(allocationPlan.bps.burnPool),
    collectionAddress: collectionAddress || '',
    collectionName: collectionName || ''
  };
  const oneClickInput = { liquidityAddress, vestingAddress, vaultAddress, airdropAddress, burnAddress, vaultFactory, vaultRegistry, ...arguments[0] };
  if (v20LaunchReady(oneClickInput)) {
    return createAuronhoodV20Atomic({
      kind, env, account, name, symbol, decimals, supply, supplyWei, supplyCapWei, salt, contractURI, creatorFeeBps, origin, collectionAddress, collectionName, allocationPlan, params, launchStartedAt, onLog,
      ...oneClickInput
    });
  }
  if (requireV20) {
    throw new Error('Token creation is temporarily unavailable on Robinhood Chain. No signature was requested and no token was created.');
  }
  if (VAULT_CFG.preferOneClickOrchestrator !== false && launchOrchestratorReady(oneClickInput)) {
    return createAuronhoodWithVaultsOneClick({
      kind, env, account, name, symbol, decimals, supply, supplyWei, supplyCapWei, salt, contractURI, creatorFeeBps, origin, collectionAddress, collectionName, allocationPlan, params, launchStartedAt, onLog,
      ...oneClickInput
    });
  }
  const initCalls = initCallsFor({ account, supplyCapWei, contractURI, metadata });
  const predicted = await env.publicClient.readContract({ address: FACTORY, abi: FACTORY_ABI, functionName: 'getAuronhoodAddress', args: [0, env.account, salt] });
  onLog && onLog('Creating Robinhood token ' + symbol + ' at predicted address ' + predicted + '…');
  const hash = await env.walletClient.writeContract({
    account: env.account,
    chain: env.network.chain,
    address: FACTORY,
    abi: FACTORY_ABI,
    functionName: 'createAuronhood',
    args: [0, salt, params, initCalls]
  });
  const receipt = await env.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Robinhood token creation transaction reverted.');
  let token = predicted;
  try {
    const logs = parseEventLogs({ abi: FACTORY_ABI, eventName: 'AuronhoodCreated', logs: receipt.logs });
    if (logs && logs[0] && logs[0].args && logs[0].args.token) token = logs[0].args.token;
  } catch (_) {}

  let vaultDeployment = null;
  const vaultInput = { liquidityAddress, vestingAddress, vaultAddress, airdropAddress, burnAddress, vaultFactory, vaultRegistry, launchStartedAt };
  const alreadyHasVaults = [liquidityAddress, vestingAddress, airdropAddress, burnAddress].some(a => isAddr(a) && !isZeroAddr(a));
  if (!alreadyHasVaults && VAULT_CFG.autoDeployAfterAuronhood !== false) {
    try {
      vaultDeployment = await deployFourVaults({ kind, env, tokenAddress: token, creator: account, allocationPlan, launchStartedAt, onLog, vaultFactory, vaultRegistry });
    } catch (e) {
      if (VAULT_CFG.requireFactoryForFunding === true) throw e;
      onLog && onLog('Vault factory not ready; minting to creator reserve for now.');
      vaultDeployment = null;
    }
  }

  const vaultAddressMap = vaultDeployment && vaultDeployment.vaults ? {
    liquidityAddress: vaultDeployment.vaults.liquidity,
    airdropAddress: vaultDeployment.vaults.airdrop,
    vestingAddress: vaultDeployment.vaults.vesting,
    burnAddress: vaultDeployment.vaults.burn
  } : {};
  const mintPlan = buildMintPlan(account, allocationPlan, { ...vaultInput, ...vaultAddressMap });
  const mintHashes = [];
  const mintReceipts = [];
  if (supplyWei > 0n) {
    for (const item of mintPlan) {
      if (!item || item.amount <= 0n || !isAddr(item.to)) continue;
      onLog && onLog('Minting ' + item.bucket + ' allocation…');
      const mintHash = await env.walletClient.writeContract({
        account: env.account,
        chain: env.network.chain,
        address: token,
        abi: Auronhood_ABI,
        functionName: 'mint',
        args: [item.to, item.amount]
      });
      const mintReceipt = await env.publicClient.waitForTransactionReceipt({ hash: mintHash });
      if (mintReceipt.status !== 'success') throw new Error('Robinhood token mint transaction reverted for ' + item.bucket + '.');
      mintHashes.push(mintHash);
      mintReceipts.push(mintReceipt);
    }
    const creatorFeeHook = await configureCreatorFeeHook(env, token, account, creatorFeeBps, arguments[0] || {}, onLog);
    return { tokenAddress: token, txHash: hash, mintHash: mintHashes[0] || '', mintHashes, receipt, mintReceipt: mintReceipts[0] || null, mintReceipts, predicted, salt, account, decimals, supplyWei: supplyWei.toString(), supply: formatUnits(supplyWei, decimals), allocationPlan, vaultDeployment, network: env.network, creatorFeeHook };
  }
  const creatorFeeHook = await configureCreatorFeeHook(env, token, account, creatorFeeBps, arguments[0] || {}, onLog);
  return { tokenAddress: token, txHash: hash, mintHash: '', mintHashes: [], receipt, predicted, salt, account, decimals, supplyWei: '0', supply: '0', allocationPlan, vaultDeployment, network: env.network, creatorFeeHook };
}


async function graduateNFTBondingOneClick(input = {}) {
  const onLog = input.onLog || (() => {});
  const collection = String(input.collection || input.collectionAddress || '').trim();
  if (!isAddr(collection)) throw new Error('Bonding collection address is invalid.');
  const legacyOrchestrator = nftGraduationOrchestratorAddress(input);
  const v20Orchestrator = nftGraduationOrchestratorV20Address(input);
  if ((!isAddr(legacyOrchestrator) || isZeroAddr(legacyOrchestrator)) && (!isAddr(v20Orchestrator) || isZeroAddr(v20Orchestrator))) {
    throw new Error('NFT Graduation Orchestrator is not configured. Legacy multi-sign graduation is blocked to prevent tokens from being created without vaults or LP.');
  }
  const env = await connect('testnet');
  const account = env.account;
  let useV20 = false;
  if (isAddr(v20Orchestrator) && !isZeroAddr(v20Orchestrator)) {
    try {
      const v20Hook = await env.publicClient.readContract({
        address: v20Orchestrator,
        abi: NFT_GRADUATION_ORCHESTRATOR_V20_ABI,
        functionName: 'creatorFeeHook'
      });
      useV20 = isAddr(v20Hook) && !isZeroAddr(v20Hook);
    } catch (_) { useV20 = false; }
  }
  if (Number(env.network.chain.id) === 4663 && !useV20) {
    throw new Error('V20 atomic NFT graduation is required on Robinhood mainnet. No transaction was sent.');
  }
  const orchestrator = useV20 ? v20Orchestrator : legacyOrchestrator;
  if (!isAddr(orchestrator) || isZeroAddr(orchestrator)) throw new Error('Robinhood NFT launch engine is not available on this network yet. Please try again shortly.');
  const graduationAbi = useV20 ? NFT_GRADUATION_ORCHESTRATOR_V20_ABI : NFT_GRADUATION_ORCHESTRATOR_ABI;
  const graduationEventName = useV20 ? 'NFTBondingGraduatedV20' : 'NFTBondingGraduatedOneClick';
  const creatorFeeBps = clampCreatorFeeBps(input.creatorFeeBps == null ? ((AURON_CFG.fees && AURON_CFG.fees.creatorFeeMinBps) || 150) : input.creatorFeeBps);
  if (useV20 && (creatorFeeBps < 150 || creatorFeeBps > 500)) throw new Error('Creator fee must be between 1.5% and 5%.');
  const owner = await env.publicClient.readContract({ address: collection, abi: NFT_BONDING_CHECK_ABI, functionName: 'owner' });
  if (lower(owner) !== lower(account)) throw new Error('Only the collection creator can graduate it.');
  if (useV20) {
    let collectionVersion = '';
    let collectionOperator = '';
    try {
      [collectionVersion, collectionOperator] = await Promise.all([
        env.publicClient.readContract({ address: collection, abi: NFT_BONDING_CHECK_ABI, functionName: 'VERSION' }),
        env.publicClient.readContract({ address: collection, abi: NFT_BONDING_CHECK_ABI, functionName: 'graduationOperator' })
      ]);
    } catch (_) {
      throw new Error('This collection was created by an older launcher and cannot graduate. Create a new collection to continue.');
    }
    if (String(collectionVersion) !== 'AURON_NFT_BONDING_V20') {
      throw new Error('This collection is not an Auron NFT Bonding collection.');
    }
    if (lower(collectionOperator) !== lower(orchestrator)) {
      throw new Error('This collection is not authorized for graduation yet. Please contact Auron support.');
    }
  }
  const [readyFlag, graduatedFlag] = await Promise.all([
    env.publicClient.readContract({ address: collection, abi: NFT_BONDING_CHECK_ABI, functionName: 'graduationReady' }),
    env.publicClient.readContract({ address: collection, abi: NFT_BONDING_CHECK_ABI, functionName: 'graduated' })
  ]);
  if (!readyFlag) throw new Error('Collection has not reached its bonding supply cap.');
  if (graduatedFlag) throw new Error('Collection has already graduated.');

  const activated = await checkActivation('testnet', 'ASSET');
  if (!activated) throw new Error('Robinhood token is not activated on Robinhood Chain yet.');

  const name = String(input.name || input.tokenName || '').trim();
  const symbol = normSym(input.symbol || input.tokenSymbol || '');
  if (!name) throw new Error('Token name is required.');
  if (!symbol) throw new Error('Token symbol is required.');
  const decimals = Math.max(6, Math.min(18, Number(input.decimals || 18)));
  const supply = String(input.supply || input.totalSupply || ALLOC_CFG.totalSupply || '1000000000').replace(/,/g, '');
  const supplyWei = parseUnits(supply, decimals);
  const supplyCapWei = parseUnits(String(input.supplyCap || input.supplyCapWei || supply).replace(/,/g, ''), decimals);
  const startedAt = now();
  const allocationPlan = createAllocationPlan({
    supply,
    origin: 'nft-bonding',
    nftBonding: true,
    vaultBps: input.vaultBps,
    vestingBps: input.vestingBps == null ? 1000 : input.vestingBps,
    airdropEnabled: true,
    airdropBps: input.airdropBps,
    airdropVaultShareBps: input.airdropVaultShareBps
  }, decimals);

  const salt = makeSalt({ salt: input.salt, creator: account, name, symbol, origin: 'nft-bonding', collectionAddress: collection, clientNonce: input.clientNonce || startedAt });
  const predicted = await env.publicClient.readContract({ address: FACTORY, abi: FACTORY_ABI, functionName: 'getAuronhoodAddress', args: [0, orchestrator, salt] });
  // ROBINHOOD FIX (2026-07-13): AuronhoodFactoryV20 requires params.initialAdmin == msg.sender,
  // and msg.sender at the factory is ALWAYS the graduation orchestrator (it forwards params as-is).
  // Passing the user's wallet here made the factory revert with InitialAdminMustBeCaller.
  // User roles (MINT/BURN/METADATA) are still granted via initCalls below.
  const params = encodeAssetParams({ name, symbol, admin: orchestrator, decimals });
  const metadata = {
    auronOrigin: 'nft-bonding',
    allocationStatus: 'ATOMIC_NFT_GRADUATION',
    liquidityBps: String(allocationPlan.bps.liquidity),
    creatorVestingBps: String(allocationPlan.bps.vesting),
    vaultSchema: 'FOUR_VAULTS',
    vaultBps: String(allocationPlan.bps.vault || 0),
    airdropBps: String(allocationPlan.bps.airdrop),
    burnPoolBps: String(allocationPlan.bps.burnPool),
    collectionAddress: collection,
    collectionName: String(input.collectionName || '')
  };
  const initCalls = useV20
    ? initCallsForV20({ contractURI: input.contractURI || '', metadata: { ...metadata, creatorFeeBps: String(creatorFeeBps), launchVersion: 'V20' } })
    : initCallsFor({ account, operator: orchestrator, supplyCapWei, contractURI: input.contractURI || '', metadata });
  const executor = input.liquidityExecutor || input.auronhoodLiquidityExecutor || currentAuronhoodLiquidityExecutor();
  const vaultInput = createVaultDeploymentInput(ZERO_ADDRESS, account, allocationPlan || {}, {
    ...input,
    launchStartedAt: startedAt,
    liquidityManager: executor || ZERO_ADDRESS
  });
  vaultInput.token = ZERO_ADDRESS;
  vaultInput.creator = account;

  let activateLiquidity = useV20 ? true : input.activateLiquidity !== false;
  let amountAuronhood = BigInt(vaultInput.liquidityAmount || 0n);
  let sqrtPriceX96 = 0n;
  let tickLower = 0;
  let tickUpper = 0;
  let liquidity = 0n;
  let poolId = '';
  let positionId = '0';

  if (activateLiquidity) {
    if (!isAddr(executor) || isZeroAddr(executor)) throw new Error('Robinhood V4 Liquidity Executor is not configured. No transaction was sent, so the token cannot be created halfway.');
    onLog('Preparing atomic Robinhood/WETH liquidity params before wallet signature…');
    let token0 = '';
    try {
      const key = await env.publicClient.readContract({ address: executor, abi: Auronhood_V4_EXECUTOR_MIN_ABI, functionName: 'poolKeyFor', args: [predicted] });
      token0 = key.currency0 || key[0] || '';
    } catch (e) {
      throw new Error('Could not read Robinhood/WETH pool key from V4 Executor. No transaction sent. ' + readableContractError(e));
    }
    const tokenIsCurrency0 = lower(token0) === lower(predicted);
    const fixed = mcapSyncedV4ParamsForPredictedToken(predicted, tokenIsCurrency0, { supply, startMcap: input.startMcap, startMcapWeth: input.startMcapWeth, ethUsd: input.ethUsd });
    sqrtPriceX96 = fixed.sqrtPriceX96;
    tickLower = fixed.tickLower;
    tickUpper = fixed.tickUpper;
    const sqrtLower = getSqrtRatioAtTick(tickLower);
    const sqrtUpper = getSqrtRatioAtTick(tickUpper);
    const rawLiquidity = liquidityForSingleSidedAmount(amountAuronhood, sqrtLower, sqrtUpper, tokenIsCurrency0);
    if (rawLiquidity <= 0n) throw new Error('Calculated v4 liquidity is zero. No transaction sent.');

    let lastSimulationError = null;
    for (const candidate of safeLiquidityCandidates(rawLiquidity)) {
      const gradInput = useV20
        ? { collection, variant: 0, salt, params, initCalls, vaultInput, creatorFeeBps, factoryValue: BigInt(input.factoryValue || 0), amountAuronhood, sqrtPriceX96, tickLower, tickUpper, liquidity: candidate }
        : { collection, variant: 0, salt, params, initCalls, vaultInput, activateLiquidity: true, amountAuronhood, sqrtPriceX96, tickLower, tickUpper, liquidity: candidate };
      try {
        onLog(useV20 ? 'Simulating V20 graduation: token + locked vaults + creator fee + trading…' : 'Simulating full atomic graduation before wallet signature…');
        const sim = await env.publicClient.simulateContract({
          account,
          chain: env.network.chain,
          address: orchestrator,
          abi: graduationAbi,
          functionName: 'graduate',
          args: [gradInput],
          gas: input.simulationGas || input.gas || 18000000n
        });
        liquidity = candidate;
        input.__simRequest = { ...sim.request };
        // V13: simulation may need a high gas ceiling, but wallet UIs (Privy/Base Account)
        // can reject that explicit ceiling as "gas limit too high". Let the wallet/provider
        // estimate the actual transaction gas from the simulated calldata.
        try { delete input.__simRequest.gas; } catch (_) { input.__simRequest.gas = undefined; }
        break;
      } catch (e) {
        lastSimulationError = e;
      }
    }
    if (liquidity <= 0n) {
      throw new Error('Graduation could not be completed — no wallet signature was requested and nothing was charged. ' + readableContractError(lastSimulationError));
    }
  } else {
    const gradInput = { collection, variant: 0, salt, params, initCalls, vaultInput, activateLiquidity: false, amountAuronhood: 0n, sqrtPriceX96: 0n, tickLower: 0, tickUpper: 0, liquidity: 0n };
    onLog('Simulating atomic graduation before wallet signature…');
    const sim = await env.publicClient.simulateContract({
      account,
      chain: env.network.chain,
      address: orchestrator,
      abi: graduationAbi,
      functionName: 'graduate',
      args: [gradInput],
      gas: input.simulationGas || input.gas || 12000000n
    });
    input.__simRequest = { ...sim.request };
    // V13: do not pass the high simulation gas ceiling into the wallet tx.
    try { delete input.__simRequest.gas; } catch (_) { input.__simRequest.gas = undefined; }
  }

  onLog('Requesting ONE wallet signature: token + 4 vaults + mint allocation + collection record' + (activateLiquidity ? ' + LP activation' : '') + '…');
  const hash = await env.walletClient.writeContract(input.__simRequest);
  const receipt = await env.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Atomic NFT bonding graduation reverted.');

  let token = predicted;
  let vaults = { liquidity: '', airdrop: '', vesting: '', burn: '' };
  try {
    const logs = parseEventLogs({ abi: graduationAbi, eventName: graduationEventName, logs: receipt.logs });
    if (logs && logs[0] && logs[0].args) {
      token = logs[0].args.token || token;
      vaults = {
        liquidity: logs[0].args.liquidityVault || '',
        airdrop: logs[0].args.airdropVault || '',
        vesting: logs[0].args.vestingVault || '',
        burn: logs[0].args.burnVault || ''
      };
      poolId = logs[0].args.poolId || '';
      positionId = String(logs[0].args.positionId || '0');
    }
  } catch (_) {}
  if (!vaults.liquidity) {
    try {
      const r = await env.publicClient.readContract({ address: vaultRegistryAddress(input), abi: VAULT_REGISTRY_ABI, functionName: 'vaultsOf', args: [token] });
      vaults = { liquidity: r.liquidityVault || r[0] || '', airdrop: r.airdropVault || r[1] || '', vesting: r.vestingVault || r[2] || '', burn: r.burnVault || r[3] || '' };
    } catch (_) {}
  }
  allocationPlan.recipients = { ...allocationRecipients(input), ...vaults };
  allocationPlan.status = activateLiquidity && poolId && !/^0x0{64}$/i.test(String(poolId)) ? 'FUNDED_AND_LIQUIDITY_ACTIVE' : 'FUNDED';
  allocationPlan.vaultsDeployed = true;
  allocationPlan.vaultDeploymentTxHash = hash;
  allocationPlan.oneClickNFTGraduationOrchestrator = orchestrator;

  // ROBINHOOD FIX (2026-07-13): the OneClick graduation path never configured the Creator Fee Hook,
  // so graduated tokens earned no creator fees on swaps. Mirror the create-token flow (see
  // createAuronhoodV20Atomic) and register the creator + fee on the hook right after graduation succeeds.
  // configureCreatorFeeHook is fail-safe: on any error it logs and returns null without blocking.
  const creatorFeeHook = useV20
    ? { automatic: true, hook: creatorFeeHookAddress(input) }
    : await configureCreatorFeeHook(env, token, account, creatorFeeBps, input, onLog);

  const projectId = input.projectId || safeId(name + '-' + symbol + '-' + startedAt);
  const vaultPlan = createVaultPlan(token, allocationPlan, { ...input, launchStartedAt: startedAt });
  const liquidityPlan = createSingleSidedLiquidityPlan(token, allocationPlan, { ...input, launchStartedAt: startedAt });
  if (activateLiquidity && poolId && !/^0x0{64}$/i.test(String(poolId))) {
    liquidityPlan.active = true;
    liquidityPlan.status = 'ACTIVE';
    liquidityPlan.poolId = poolId;
    liquidityPlan.positionId = positionId;
    liquidityPlan.activatedAt = startedAt;
  }
  const rec = saveRecord({
    projectId,
    name,
    symbol,
    creator: account,
    creatorFeeBps,
    origin: 'nft-bonding',
    collectionAddress: collection,
    collectionName: input.collectionName || '',
    auronhood: true,
    version: useV20 ? 'V20' : 'V19',
    launchStage: 'TESTNET_LIVE',
    auronhoodVariant: 'ASSET',
    auronhoodSalt: salt,
    allocationPlan,
    vaultPlan,
    liquidityPlan,
    liquidity: { active: !!(liquidityPlan.active), poolId: poolId || '', positionId, txHash: hash, activatedAt: liquidityPlan.active ? startedAt : null, network: 'testnet' },
    tradingActive: !!liquidityPlan.active,
    liquidityActive: !!liquidityPlan.active,
    testnet: { tokenAddress: token, txHash: hash, mintHash: hash, startedAt, endsAt: startedAt + TESTNET_MS },
    tokenAddress: token,
    testnetTokenAddress: token,
    createdAt: startedAt,
    oneClickAtomic: true,
    creatorFeeAutomatic: useV20,
    graduationTxHash: hash,
    nftGraduationOrchestrator: orchestrator
  });
  try {
    const syncResponse = await fetch('/api/v20/graduation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chainId: 4663,
        collectionAddress: collection,
        tokenAddress: token,
        creatorAddress: account,
        txHash: hash,
        creatorFeeBps,
        version: useV20 ? 'V20' : 'V19'
      })
    });
    const syncData = await syncResponse.json().catch(() => ({}));
    rec.graduationSyncPending = !syncResponse.ok || !syncData.ok;
    rec.graduationSyncVersion = syncData.version || (useV20 ? 'V20' : 'V19');
    saveRecord(rec);
    if (rec.graduationSyncPending) onLog('Graduation is valid on-chain; database sync is pending and can be retried safely.');
  } catch (_) {
    rec.graduationSyncPending = true;
    saveRecord(rec);
    onLog('Graduation is valid on-chain; database sync is pending and can be retried safely.');
  }
  onLog(useV20 ? '✓ V20 graduation complete: token, locked vaults, creator fee, LP, trading and collection record are atomic.' : '✓ Stable V19 atomic graduation complete. Token, vaults, allocation and collection record are in the same tx.');
  if (liquidityPlan.active) onLog('✓ Robinhood/WETH LP active in the same tx.');
  return {
    tokenAddress: token,
    token,
    txHash: hash,
    mintHash: hash,
    mintHashes: [hash],
    receipt,
    predicted,
    salt,
    account,
    decimals,
    supplyWei: supplyWei.toString(),
    supply,
    allocationPlan,
    vaultDeployment: { hash, receipt, vaults },
    network: env.network,
    launchRecord: rec,
    graduationHash: hash,
    auronhood: true,
    oneClickAtomic: true,
    creatorFeeAutomatic: useV20,
    graduationVersion: useV20 ? 'V20' : 'V19',
    localGraduationOnly: false,
    vault: vaults.liquidity,
    liquidityVault: vaults.liquidity,
    vesting: vaults.vesting,
    vestingVault: vaults.vesting,
    airdrop: vaults.airdrop,
    airdropVault: vaults.airdrop,
    governanceBurn: vaults.burn,
    burnVault: vaults.burn,
    liquidityActive: !!liquidityPlan.active,
    poolId,
    positionId
  };
}

async function launchTestnetProject(input = {}) {
  const startedAt = now();
  const projectId = input.projectId || safeId((input.name || 'token') + '-' + normSym(input.symbol) + '-' + startedAt);
  const res = await createAuronhood({ ...input, kind: 'testnet', launchStartedAt: startedAt, onLog: input.onLog });
  const launchedChainId = Number(res.network && res.network.chain && res.network.chain.id || AURON_CFG.chainId || 0);
  const isRobinhoodMainnet = launchedChainId === 4663;
  const launchSnapshot = { chainId: launchedChainId, tokenAddress: res.tokenAddress, txHash: res.txHash, mintHash: res.mintHash, mintHashes: res.mintHashes || [], startedAt, endsAt: isRobinhoodMainnet ? null : startedAt + TESTNET_MS };
  const rec = {
    projectId,
    name: String(input.name || '').trim(),
    symbol: normSym(input.symbol),
    creator: res.account,
    creatorFeeBps: input.creatorFeeBps == null ? null : Number(input.creatorFeeBps),
    creatorFeeHook: res.creatorFeeHook && res.creatorFeeHook.hook || creatorFeeHookAddress(input),
    startMcap: (input.startMcap != null && Number.isFinite(Number(input.startMcap))) ? Number(input.startMcap) : Number(PHASE2.pricing && PHASE2.pricing.defaultStartMcapUsd || 5000),
    startMcapWeth: (input.startMcapWeth != null && Number.isFinite(Number(input.startMcapWeth))) ? Number(input.startMcapWeth) : 0,
    launchEthUsd: Number(res.launchEthUsd || input.ethUsd || 0) || null,
    origin: input.origin || 'launchpad',
    collectionAddress: input.collectionAddress || '',
    collectionName: input.collectionName || '',
    auronhood: { variant: 'ASSET', decimals: res.decimals, supplyCap: String(input.supplyCap || input.supply || '1000000000'), salt: res.salt },
    allocationPlan: res.allocationPlan || createAllocationPlan(input.allocation || {}, res.decimals),
    airdropSchedule: createAirdropSchedule(startedAt, res.allocationPlan || createAllocationPlan(input.allocation || {}, res.decimals)),
    burnSchedule: createBurnSchedule(startedAt, res.allocationPlan || createAllocationPlan(input.allocation || {}, res.decimals)),
    vaultPlan: createVaultPlan(res.tokenAddress, res.allocationPlan || createAllocationPlan(input.allocation || {}, res.decimals), vaultInputFromResult(res, { ...input, launchStartedAt: startedAt })),
    liquidityPlan: createSingleSidedLiquidityPlan(res.tokenAddress, res.allocationPlan || createAllocationPlan(input.allocation || {}, res.decimals), vaultInputFromResult(res, input)),
    liquidity: res.liquidityActivation ? { active: true, pool: res.liquidityActivation.poolId || '', poolId: res.liquidityActivation.poolId || '', positionId: res.liquidityActivation.positionId || '0', txHash: res.txHash, network: 'testnet' } : { active: false, pool: '', txHash: '', network: 'testnet' },
    version: res.version || 'V19',
    atomic: res.atomic === true,
    launchStage: isRobinhoodMainnet ? 'MAINNET_LIVE' : (res.atomic === true ? 'TESTNET_TRADING_ACTIVE' : 'TESTNET_LIVE'),
    testnet: launchSnapshot,
    mainnet: isRobinhoodMainnet
      ? { chainId: 4663, tokenAddress: res.tokenAddress, txHash: res.txHash, mintHash: res.mintHash, mintHashes: res.mintHashes || [], launchedAt: startedAt }
      : { chainId: 4663, tokenAddress: null, txHash: null, mintHash: null, launchedAt: null }
  };
  saveRecord(rec);
  try { await verifyVaultsOnChain(rec, { kind: 'testnet' }); } catch (e) { try { console.warn('[Auronhood] vault verification pending:', e && e.message || e); } catch (_) {} }
  if (!res.atomic) {
    try { await autoActivateLaunchLiquidity(rec, input); } catch (_) {}
  }
  if (res.atomic && res.version === 'V20') {
    try {
      const syncResponse = await fetch('/api/v20/token-launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chainId: 4663, tokenAddress: res.tokenAddress, txHash: res.txHash, creatorAddress: res.account,
          name: rec.name, symbol: rec.symbol, description: input.description || '', imageUrl: input.imageUrl || '',
          hookFeeBps: rec.creatorFeeBps, hookAddress: rec.creatorFeeHook,
          routerAddress: (AURON_CFG.uniswapV4 && AURON_CFG.uniswapV4.swapRouter) || '',
          createdAt: new Date(startedAt).toISOString(),
          metadata: { socials: input.socials || {}, projectId, origin: rec.origin, allocationPlan: rec.allocationPlan }
        })
      });
      const syncJson = await syncResponse.json().catch(() => ({}));
      rec.syncStatus = syncResponse.ok && syncJson.ok ? 'synced' : 'pending';
    } catch (_) { rec.syncStatus = 'pending'; }
    saveRecord(rec);
  }
  try { window.dispatchEvent(new CustomEvent('auron:auronhood-launch', { detail: rec })); } catch (_) {}
  return getRecord(projectId) || rec;
}

function isReadyForMainnet(rec) {
  rec = typeof rec === 'string' ? getRecord(rec) : rec;
  if (!rec || !rec.testnet) return false;
  return !rec.mainnet?.tokenAddress && now() >= Number(rec.testnet.endsAt || 0);
}
function msUntilMainnet(rec) {
  rec = typeof rec === 'string' ? getRecord(rec) : rec;
  if (!rec || !rec.testnet) return 0;
  return Math.max(0, Number(rec.testnet.endsAt || 0) - now());
}

async function launchMainnetProject(idOrRecord, opts = {}) {
  const rec = typeof idOrRecord === 'string' ? getRecord(idOrRecord) : idOrRecord;
  if (!rec) throw new Error('Robinhood testnet launch record was not found.');
  if (rec.mainnet && rec.mainnet.tokenAddress) return rec;
  if (!isReadyForMainnet(rec)) throw new Error('Mainnet launch is locked until the 24h testnet period is finished.');
  const launchedAt = now();
  const res = await createAuronhood({
    kind: 'mainnet',
    name: rec.name,
    symbol: rec.symbol,
    decimals: rec.auronhood?.decimals || 18,
    supply: rec.auronhood?.supplyCap || '1000000000',
    supplyCap: rec.auronhood?.supplyCap || '1000000000',
    creator: rec.creator,
    salt: rec.auronhood?.salt,
    creatorFeeBps: rec.creatorFeeBps,
    allocation: rec.allocationPlan || {},
    origin: rec.origin,
    startMcap: Number(rec.startMcap || (PHASE2.pricing && PHASE2.pricing.defaultStartMcapUsd) || 5000),
    startMcapWeth: Number(rec.startMcapWeth || 0),
    collectionAddress: rec.collectionAddress,
    collectionName: rec.collectionName,
    contractURI: opts.contractURI || '',
    launchStartedAt: launchedAt,
    vaultFactory: opts.vaultFactory,
    vaultRegistry: opts.vaultRegistry,
    onLog: opts.onLog
  });
  rec.launchStage = 'MAINNET_LIVE';
  rec.allocationPlan = res.allocationPlan || rec.allocationPlan || null;
  rec.airdropSchedule = createAirdropSchedule(launchedAt, rec.allocationPlan || {});
  rec.burnSchedule = createBurnSchedule(launchedAt, rec.allocationPlan || {});
  rec.vaultPlan = createVaultPlan(res.tokenAddress, rec.allocationPlan || {}, vaultInputFromResult(res, { ...opts, launchStartedAt: launchedAt }));
  rec.liquidityPlan = createSingleSidedLiquidityPlan(res.tokenAddress, rec.allocationPlan || {}, vaultInputFromResult(res, opts));
  rec.liquidity = rec.liquidity || { active: false, pool: '', txHash: '', network: 'mainnet' };
  rec.mainnet = { chainId: 4663, tokenAddress: res.tokenAddress, txHash: res.txHash, mintHash: res.mintHash, mintHashes: res.mintHashes || [], launchedAt };
  saveRecord(rec);
  try { await verifyVaultsOnChain(rec, { kind: 'mainnet', tokenAddress: res.tokenAddress }); } catch (e) { try { console.warn('[Auronhood] mainnet vault verification pending:', e && e.message || e); } catch (_) {} }
  try { window.dispatchEvent(new CustomEvent('auron:auronhood-mainnet', { detail: rec })); } catch (_) {}
  return getRecord(rec.projectId) || rec;
}

async function deployAndFundVaults(idOrRecord, opts = {}) {
  const rec = typeof idOrRecord === 'string' ? getRecord(idOrRecord) : idOrRecord;
  if (!rec) throw new Error('Robinhood launch record was not found.');
  const main = !!(rec.mainnet && rec.mainnet.tokenAddress);
  const kind = opts.kind || (main ? 'mainnet' : 'testnet');
  const tokenAddress = opts.tokenAddress || (main ? rec.mainnet.tokenAddress : (rec.testnet && rec.testnet.tokenAddress));
  if (!isAddr(tokenAddress)) throw new Error('Robinhood token address was not found.');
  const env = await connect(kind);
  if (lower(env.account) !== lower(rec.creator)) throw new Error('Connected wallet must match the token creator.');
  const allocationPlan = rec.allocationPlan || createAllocationPlan({ supply: rec.auronhood && rec.auronhood.supplyCap || '1000000000', origin: rec.origin || 'launchpad' }, rec.auronhood && rec.auronhood.decimals || 18);
  const startedAt = opts.launchStartedAt || (main ? rec.mainnet.launchedAt : rec.testnet && rec.testnet.startedAt) || now();
  const deployment = await deployFourVaults({ kind, env, tokenAddress, creator: rec.creator, allocationPlan, launchStartedAt: startedAt, onLog: opts.onLog, vaultFactory: opts.vaultFactory, vaultRegistry: opts.vaultRegistry });
  if (!deployment || !deployment.vaults) throw new Error('Vault factory is not configured or did not return vault addresses.');
  allocationPlan.recipients = { ...allocationRecipients(opts), ...deployment.vaults };
  const transferHashes = await transferAuronhoodAllocation(env, tokenAddress, allocationPlan, opts.onLog);
  allocationPlan.status = 'FUNDED';
  allocationPlan.vaultsDeployed = true;
  allocationPlan.transferHashes = transferHashes;
  rec.allocationPlan = allocationPlan;
  rec.vaultPlan = createVaultPlan(tokenAddress, allocationPlan, { ...opts, launchStartedAt: startedAt });
  rec.liquidityPlan = createSingleSidedLiquidityPlan(tokenAddress, allocationPlan, opts);
  saveRecord(rec);
  try { window.dispatchEvent(new CustomEvent('auron:auronhood-vaults-funded', { detail: rec })); } catch (_) {}
  return rec;
}

function formatCountdown(ms) {
  ms = Math.max(0, Number(ms || 0));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  if (h > 0) return h + 'h ' + m + 'm';
  if (m > 0) return m + 'm ' + s + 's';
  return s + 's';
}

window.Auronhood = {
  version: 'v20-atomic',
  enabled: Auronhood_CFG.enabled !== false,
  cfg: Auronhood_CFG,
  chains: CHAINS,
  roles: ROLES,
  factory: FACTORY,
  activationRegistry: ACTIVATION,
  testnetHours: TESTNET_HOURS,
  checkActivation,
  connect,
  createAuronhood,
  launchTestnetProject,
  launchMainnetProject,
  isReadyForMainnet,
  msUntilMainnet,
  formatCountdown,
  createAllocationPlan,
  createAirdropSchedule,
  createBurnSchedule,
  createVaultPlan,
  createSingleSidedLiquidityPlan,
  createVaultDeploymentInput,
  deployFourVaults,
  createAuronhoodWithVaultsOneClick,
  graduateNFTBondingOneClick,
  deployAndFundVaults,
  verifyVaultsOnChain,
  markVaultConfigured,
  markAirdropReady,
  markBurnReleased,
  isTradingEnabled,
  tradingLockReason,
  markLiquidityActive,
  getRecord,
  readStore,
  saveRecord
};

try { window.dispatchEvent(new Event('auron:auronhood-ready')); } catch (_) {}
