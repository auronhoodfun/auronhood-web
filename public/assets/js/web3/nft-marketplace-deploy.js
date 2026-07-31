import { createPublicClient, createWalletClient, custom, http } from '/assets/js/vendor/viem-2.js?v=2260716';
import { defineChain } from '/assets/js/vendor/viem-2.js?v=2260716';
import { AURON_CFG } from './config.js?v=20260730mainnet2';

const baseSepolia = defineChain({ id: Number(AURON_CFG.chainId), name: AURON_CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [AURON_CFG.rpc] } }, blockExplorers: { default: { name: 'Explorer', url: AURON_CFG.explorer } } });

const publicClient = createPublicClient({ chain: baseSepolia, transport: http(AURON_CFG.rpc || 'https://rpc.mainnet.chain.robinhood.com') });
let walletClient = null;
let account = null;

function readPersist(){ try { return JSON.parse(localStorage.getItem('auron-deployed-v1') || '{}'); } catch (_) { return {}; } }
function persist(patch){ const cur=readPersist(); const next={...cur,...patch}; localStorage.setItem('auron-deployed-v1', JSON.stringify(next)); window.dispatchEvent(new CustomEvent('auron:deployed',{detail:next})); return next; }

async function refreshArtifacts(){
  const before = window.AURON_ARTIFACTS || {};
  if (before.AuronNFTMarketplace && before.AuronNFTMarketplace.bytecode) return before;
  try {
    const text = await fetch('/assets/js/web3/artifacts.js?v=v11-force-' + Date.now(), { cache: 'no-store' }).then(r => r.text());
    (0, eval)(text);
  } catch (e) {
    console.warn('[AuronNFTMarketDeploy] artifact refresh failed', e);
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

async function deployMarketplace({ feeReceiver, platformFeeBps=150, onLog } = {}){
  const log = onLog || (()=>{});
  await ensureWallet(log);
  feeReceiver = feeReceiver || AURON_CFG.treasury || account;
  log('Deploying Auron NFT Marketplace on Robinhood Chain…');
  const m = await art('AuronNFTMarketplace');
  const hash = await walletClient.deployContract({ abi: m.abi, bytecode: m.bytecode, args: [feeReceiver, Number(platformFeeBps || 150)], account, chain: baseSepolia, gas: 6500000n });
  log('Tx: ' + hash);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('NFT Marketplace deployment failed.');
  persist({
    nftMarketplace: receipt.contractAddress,
    auronNFTMarketplace: receipt.contractAddress,
    AuronNFTMarketplace: receipt.contractAddress
  });
  log('NFT MARKETPLACE READY: ' + receipt.contractAddress);
  return { nftMarketplace: receipt.contractAddress, hash };
}
window.AuronNFTMarketDeploy = { deployMarketplace, readPersist, refreshArtifacts };
window.dispatchEvent(new Event('auron:nftmarketdeploy:ready'));
console.log('[AuronNFTMarketDeploy] ready');
