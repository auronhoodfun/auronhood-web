import { createPublicClient, createWalletClient, custom, http } from '/assets/js/vendor/viem-2.js?v=2260716';
import { defineChain } from '/assets/js/vendor/viem-2.js?v=2260716';
import { AURON_CFG } from './config.js?v=20260730mainnet2';

const baseSepolia = defineChain({ id: Number(AURON_CFG.chainId), name: AURON_CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [AURON_CFG.rpc] } }, blockExplorers: { default: { name: 'Explorer', url: AURON_CFG.explorer } } });

const ZERO = '0x0000000000000000000000000000000000000000';
const publicClient = createPublicClient({ chain: baseSepolia, transport: http(AURON_CFG.rpc || 'https://rpc.mainnet.chain.robinhood.com') });
let walletClient = null;
let account = null;

function isAddr(v){ return /^0x[0-9a-fA-F]{40}$/.test(String(v||'')); }
function readPersist(){ try { return JSON.parse(localStorage.getItem('auron-deployed-v1') || '{}'); } catch (_) { return {}; } }
function persist(patch){ const cur=readPersist(); const next={...cur,...patch}; localStorage.setItem('auron-deployed-v1', JSON.stringify(next)); window.dispatchEvent(new CustomEvent('auron:deployed',{detail:next})); return next; }
function phase2(){ return (AURON_CFG.auronhood && AURON_CFG.auronhood.phase2) || {}; }
function defaults(){
  const d = readPersist();
  const p2 = phase2();
  const vaults = p2.vaults || {};
  const liq = p2.liquidity || {};
  return {
    auronhoodFactory: d.auronhoodFactory || (AURON_CFG.auronhood && AURON_CFG.auronhood.factory) || '0x0000000000000000000000000000000000000000',
    vaultFactory: d.auronhoodVaultFactory || vaults.factory || '',
    liquidityExecutor: d.auronhoodLiquidityExecutor || d.auronhoodV4LiquidityExecutor || liq.executor || ZERO,
    orchestrator: d.nftGraduationOrchestrator || d.nftBondingGraduationOrchestrator || d.auronNFTGraduationOrchestrator || d.AuronNFTBondingGraduationOrchestrator || ''
  };
}

async function refreshArtifacts(){
  const before = window.AURON_ARTIFACTS || window.AuronArtifacts || window.artifacts || {};
  if (before.AuronNFTBondingGraduationOrchestrator && before.AuronNFTBondingGraduationOrchestrator.bytecode) return before;
  try {
    const text = await fetch('/assets/js/web3/artifacts.js?v=v11-grad-' + Date.now(), { cache: 'no-store' }).then(r => r.text());
    (0, eval)(text);
  } catch (e) {
    console.warn('[AuronNFTGraduationDeploy] artifact refresh failed', e);
  }
  return window.AURON_ARTIFACTS || window.AuronArtifacts || window.artifacts || {};
}

async function art(name){
  let A = window.AURON_ARTIFACTS || window.AuronArtifacts || window.artifacts || {};
  let hit = A[name];
  let bc = hit && (typeof hit.bytecode === 'string' ? hit.bytecode : (hit.bytecode && hit.bytecode.object));
  if (!hit || !bc || bc === '0x') {
    A = await refreshArtifacts();
    hit = A[name];
    bc = hit && (typeof hit.bytecode === 'string' ? hit.bytecode : (hit.bytecode && hit.bytecode.object));
  }
  if (!hit || !bc || bc === '0x') throw new Error(name + ' artifact missing. Run forge build + node tools/gen-artifacts.mjs, then hard refresh deploy page.');
  return { abi: hit.abi, bytecode: bc.startsWith('0x') ? bc : ('0x' + bc) };
}

async function provider(){
  for(let i=0;i<40;i++){
    const p=window.AuronWalletProvider?window.AuronWalletProvider():(window.__auronEthProvider||window.ethereum);
    if(p&&typeof p.request==='function')return p;
    await new Promise(r=>setTimeout(r,150));
  }
  return null;
}
async function ensureWallet(log){
  const p = await provider();
  if(!p) throw new Error('Wallet not found. Connect wallet first.');
  walletClient = createWalletClient({ chain: baseSepolia, transport: custom(p) });
  const a = await walletClient.requestAddresses(); account = a[0];
  try { await walletClient.switchChain({ id: baseSepolia.id }); } catch (_) {}
  log && log('Wallet: ' + account);
  return account;
}
async function ensureCode(address, label){
  if(!isAddr(address)) throw new Error(label + ' invalid: ' + address);
  const code = await publicClient.getBytecode({ address });
  if(!code || code === '0x') throw new Error(label + ' has no contract code: ' + address);
}

async function deployOrchestrator({ owner, auronhoodFactory, vaultFactory, liquidityExecutor, onLog } = {}){
  const log = onLog || (()=>{});
  await ensureWallet(log);
  const def = defaults();
  owner = owner || account;
  auronhoodFactory = auronhoodFactory || def.auronhoodFactory;
  vaultFactory = vaultFactory || def.vaultFactory;
  liquidityExecutor = liquidityExecutor || def.liquidityExecutor || ZERO;

  if(!isAddr(owner)) throw new Error('Owner invalid: ' + owner);
  if(!isAddr(auronhoodFactory)) throw new Error('Robinhood token factory invalid: ' + auronhoodFactory);
  await ensureCode(vaultFactory, 'Robinhood Vault Factory');
  if(isAddr(liquidityExecutor) && liquidityExecutor !== ZERO) await ensureCode(liquidityExecutor, 'Robinhood V4 Liquidity Executor');
  if(!isAddr(liquidityExecutor)) liquidityExecutor = ZERO;

  log('Deploying NFT Bonding Graduation Orchestrator V14…');
  log('Robinhood Token Factory: ' + auronhoodFactory);
  log('Vault Factory: ' + vaultFactory);
  log('Liquidity Executor: ' + liquidityExecutor);
  const a = await art('AuronNFTBondingGraduationOrchestrator');
  const hash = await walletClient.deployContract({
    abi: a.abi,
    bytecode: a.bytecode,
    args: [owner, auronhoodFactory, vaultFactory, liquidityExecutor],
    account,
    chain: baseSepolia,
    gas: 6000000n
  });
  log('Tx: ' + hash);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('NFT Graduation Orchestrator deployment failed.');
  persist({
    nftGraduationOrchestrator: receipt.contractAddress,
    nftBondingGraduationOrchestrator: receipt.contractAddress,
    auronNFTGraduationOrchestrator: receipt.contractAddress,
    AuronNFTBondingGraduationOrchestrator: receipt.contractAddress,
    auronhoodFactory,
    auronhoodVaultFactory: vaultFactory,
    auronhoodLiquidityExecutor: liquidityExecutor,
    auronhoodV4LiquidityExecutor: liquidityExecutor
  });
  log('NFT GRADUATION ORCHESTRATOR READY: ' + receipt.contractAddress);
  return { nftGraduationOrchestrator: receipt.contractAddress, hash };
}

async function authorizeOrchestrator({ orchestrator, vaultFactory, liquidityExecutor, onLog } = {}){
  const log = onLog || (()=>{});
  await ensureWallet(log);
  const def = defaults();
  orchestrator = orchestrator || def.orchestrator;
  vaultFactory = vaultFactory || def.vaultFactory;
  liquidityExecutor = liquidityExecutor || def.liquidityExecutor || ZERO;

  await ensureCode(orchestrator, 'NFT Graduation Orchestrator');
  await ensureCode(vaultFactory, 'Robinhood Vault Factory');
  const vaultFactoryAbi = [{ type:'function', name:'setOperator', stateMutability:'nonpayable', inputs:[{name:'operator',type:'address'},{name:'allowed',type:'bool'}], outputs:[] }];
  log('Authorizing orchestrator in Robinhood Vault Factory…');
  const vh = await walletClient.writeContract({ account, chain: baseSepolia, address: vaultFactory, abi: vaultFactoryAbi, functionName:'setOperator', args:[orchestrator, true], gas: 250000n });
  const vr = await publicClient.waitForTransactionReceipt({ hash: vh });
  if(vr.status !== 'success') throw new Error('Vault Factory authorization failed.');
  log('Vault Factory authorized. Tx: ' + vh);

  let exHash = null;
  if(isAddr(liquidityExecutor) && liquidityExecutor !== ZERO){
    await ensureCode(liquidityExecutor, 'Robinhood V4 Liquidity Executor');
    const executorAbi = [{ type:'function', name:'setActivator', stateMutability:'nonpayable', inputs:[{name:'activator',type:'address'},{name:'allowed',type:'bool'}], outputs:[] }];
    log('Authorizing orchestrator in V4 Liquidity Executor…');
    exHash = await walletClient.writeContract({ account, chain: baseSepolia, address: liquidityExecutor, abi: executorAbi, functionName:'setActivator', args:[orchestrator, true], gas: 250000n });
    const xr = await publicClient.waitForTransactionReceipt({ hash: exHash });
    if(xr.status !== 'success') throw new Error('Liquidity Executor authorization failed.');
    log('Liquidity Executor authorized. Tx: ' + exHash);
  }

  persist({ nftGraduationOrchestrator: orchestrator, nftBondingGraduationOrchestrator: orchestrator });
  log('NFT Graduation Orchestrator authorized.');
  return { orchestrator, vaultFactoryHash: vh, liquidityExecutorHash: exHash };
}

async function setCollectionOperator({ collection, orchestrator, onLog } = {}){
  void collection; void orchestrator; void onLog;
  throw new Error('Graduation operators are immutable. Deploy a new V20 collection factory instead of migrating an existing collection.');
}

window.AuronNFTGraduationDeploy = { deployOrchestrator, authorizeOrchestrator, setCollectionOperator, defaults, readPersist, refreshArtifacts };
window.dispatchEvent(new Event('auron:nftgraduationdeploy:ready'));
console.log('[AuronNFTGraduationDeploy] ready');
