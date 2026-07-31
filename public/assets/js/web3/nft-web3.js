import {
  createPublicClient, createWalletClient, custom, http,
  parseAbi, parseEther, formatEther, parseEventLogs
} from '/assets/js/vendor/viem-2.js?v=2260716';
import { defineChain } from '/assets/js/vendor/viem-2.js?v=2260716';
import { AURON_CFG } from './config.js?v=20260730mainnet2';
import { requireSession } from '../core/wallet-session.js?v=20260730mainnet2';

const baseSepolia = defineChain({ id: Number(AURON_CFG.chainId), name: AURON_CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [AURON_CFG.rpc] } }, blockExplorers: { default: { name: 'Explorer', url: AURON_CFG.explorer } } });

const FACTORY_ABI = parseAbi([
  'function createArtCollection(string name,string symbol,uint256 maxSupply,uint256 mintPrice,uint96 royaltyBps,string baseURI) returns (address collection)',
  'function createArtCollectionAndMint(string name,string symbol,uint256 maxSupply,uint256 mintPrice,uint96 royaltyBps,string baseURI,uint256 quantity) returns (address collection)',
  'function createBondingCollection(string name,string symbol,uint256 maxSupply,uint256 startPrice,uint256 priceStep,uint256 maxPerWallet,uint64 mintEndsAt,uint96 royaltyBps,string uri) returns (address collection)',
  'event CollectionCreated(address indexed collection,address indexed creator,uint8 indexed collectionType,string name,string symbol)'
]);
const FACTORY_READ_ABI = parseAbi([
  'function VERSION() view returns (string)',
  'function graduationOperator() view returns (address)',
  'function isAuronCollection(address collection) view returns (bool)'
]);
const ART_ABI = parseAbi([
  'function mint(uint256 quantity) payable',
  'function mintPrice() view returns (uint256)',
  'function totalSupply() view returns (uint256)',
  'function maxSupply() view returns (uint256)',
  'function maxPerWallet() view returns (uint256)',
  'function mintedBy(address account) view returns (uint256)',
  'function mintEndsAt() view returns (uint64)',
  'function baseURI() view returns (string)',
  'function contractURI() view returns (string)',
  'function owner() view returns (address)',
  'function setBaseURI(string nextURI)',
  'function setContractURI(string nextURI)',
  'function setCollectionURIs(string baseURI_,string contractURI_)'
]);
const PAID_BONDING_LP_FUNDING_BPS = 1000; // 10% paid mint revenue reserved for LP funding
const PAID_BONDING_TREASURY_BPS = 1000;
const PAID_BONDING_CREATOR_BPS = 8000;

const BONDING_ABI = parseAbi([
  'function mint(uint256 quantity) payable',
  'function quoteMint(uint256 quantity) view returns (uint256)',
  'function totalSupply() view returns (uint256)',
  'function maxSupply() view returns (uint256)',
  'function graduationReady() view returns (bool)',
  'function graduated() view returns (bool)',
  'function graduatedToken() view returns (address)',
  'function recordAuronhoodGraduation(address token,address liquidityVault,address vestingVault,address airdropVault,address burnVault)',
  'function uri(uint256 id) view returns (string)',
  'function owner() view returns (address)',
  'function VERSION() view returns (string)',
  'function graduationOperator() view returns (address)',
  'function tokenVault() view returns (address)',
  'function tokenVesting() view returns (address)',
  'function tokenAirdrop() view returns (address)',
  'function tokenGovernanceBurn() view returns (address)',
  'function setTokenBaseURI(string nextBase)'
]);


function _mintErrorText(e){
  return String((e && (e.shortMessage || e.message || e.details)) || e || '');
}
function _mintLimitError({ requested = 1, remaining = 0, totalSupply = null, maxSupply = null } = {}) {
  const r = Number(remaining || 0);
  const q = Number(requested || 1);
  const msg = r <= 0
    ? 'This collection is fully minted. No more items are available.'
    : `Only ${r} item${r === 1 ? '' : 's'} left in this collection. Reduce mint quantity to ${r} or lower.`;
  const err = new Error(msg);
  err.name = 'AuronMintLimitError';
  err.code = 'AURON_MINT_LIMIT';
  err.displayMessage = msg;
  err.requested = q;
  err.remaining = r;
  err.totalSupply = totalSupply;
  err.maxSupply = maxSupply;
  return err;
}
async function _assertMintAvailable(collection, abi, quantity) {
  const q = BigInt(quantity || 1);
  try {
    const [totalSupply, maxSupply] = await Promise.all([
      publicClient.readContract({ address: collection, abi, functionName: 'totalSupply' }),
      publicClient.readContract({ address: collection, abi, functionName: 'maxSupply' })
    ]);
    const remaining = maxSupply > totalSupply ? (maxSupply - totalSupply) : 0n;
    if (remaining <= 0n || q > remaining) {
      throw _mintLimitError({ requested: Number(q), remaining: Number(remaining), totalSupply, maxSupply });
    }
    return { totalSupply, maxSupply, remaining };
  } catch (e) {
    if (e && e.code === 'AURON_MINT_LIMIT') throw e;
    // Some older collections may not expose these exact view functions. In that
    // case, keep the mint path usable and rely on the contract simulation.
    return null;
  }
}
function _normalizeMintWriteError(e, quantity) {
  const txt = _mintErrorText(e);
  if (/SOLD_OUT|sold out|max supply|supply cap|exceeds supply|mint quantity/i.test(txt)) {
    return _mintLimitError({ requested: Number(quantity || 1), remaining: 0 });
  }
  return e;
}

const publicClient = createPublicClient({ chain: baseSepolia, transport: http(AURON_CFG.rpc) });
let walletClient = null;
let account = null;

function factoryAddress() { return String(AURON_CFG.nftFactory || ''); }
function ready() {
  const address = factoryAddress();
  return /^0x[0-9a-fA-F]{40}$/.test(address) && !/^0x0{40}$/i.test(address);
}
function expectedGraduationOperator() {
  return String(AURON_CFG.auronhood?.phase2?.vaults?.v20?.nftGraduationOrchestrator || '');
}
let factoryVerificationPromise = null;
async function assertFactoryV20() {
  if (!ready()) throw new Error('The NFT launcher is not ready yet. Please try again shortly.');
  if (!factoryVerificationPromise) {
    factoryVerificationPromise = (async () => {
      const address = factoryAddress();
      const code = await publicClient.getBytecode({ address });
      if (!code || code === '0x') throw new Error('The NFT launcher address has no active contract.');
      const [version, operator] = await Promise.all([
        publicClient.readContract({ address, abi: FACTORY_READ_ABI, functionName: 'VERSION' }),
        publicClient.readContract({ address, abi: FACTORY_READ_ABI, functionName: 'graduationOperator' })
      ]);
      if (String(version) !== 'AURON_NFT_FACTORY_V20') throw new Error('The active NFT Factory is not supported. Please refresh and try again.');
      const expected = expectedGraduationOperator();
      if (!/^0x[0-9a-fA-F]{40}$/.test(expected) || /^0x0{40}$/i.test(expected)) {
        throw new Error('The graduation service is not configured yet.');
      }
      if (String(operator).toLowerCase() !== expected.toLowerCase()) {
        throw new Error('The NFT Factory uses the wrong Graduation Orchestrator.');
      }
      return { address, version, operator };
    })().catch((error) => { factoryVerificationPromise = null; throw error; });
  }
  return factoryVerificationPromise;
}

async function connect() {
  const session = await requireSession({
    id: AURON_CFG.chainId,
    hex: `0x${Number(AURON_CFG.chainId).toString(16)}`,
    name: AURON_CFG.chainName,
    rpc: AURON_CFG.rpc,
    explorer: AURON_CFG.explorer
  });
  walletClient = createWalletClient({ chain: baseSepolia, transport: custom(session.provider) });
  account = session.address;
  return account;
}
async function ensure() {
  await assertFactoryV20();
  if (!account || !walletClient) await connect();
}
const ZERO_ADDR = '0x0000000000000000000000000000000000000000';
function _addr(v) { return /^0x[0-9a-fA-F]{40}$/.test(String(v || '')) ? String(v) : ZERO_ADDR; }
function auronhoodVaultAddresses(rec) {
  const vp = rec && rec.vaultPlan && rec.vaultPlan.vaults ? rec.vaultPlan.vaults : {};
  const dep = rec && rec.allocationPlan && rec.allocationPlan.recipients ? rec.allocationPlan.recipients : {};
  return {
    liquidity: _addr((vp.liquidity && vp.liquidity.address) || dep.liquidity),
    vesting: _addr((vp.vesting && vp.vesting.address) || dep.vesting),
    airdrop: _addr((vp.airdrop && vp.airdrop.address) || dep.airdrop),
    burn: _addr((vp.burn && vp.burn.address) || dep.burn)
  };
}
async function linkAuronhoodGraduation({ collection, token, launchRecord, onLog }) {
  const v = auronhoodVaultAddresses(launchRecord || {});
  try {
    onLog && onLog('Linking the Robinhood token and Auron vaults to the ERC-1155 collection…');
    const hash = await walletClient.writeContract({
      account, chain: baseSepolia, address: collection, abi: BONDING_ABI,
      functionName: 'recordAuronhoodGraduation',
      args: [token, v.liquidity, v.vesting, v.airdrop, v.burn]
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error('Robinhood token graduation link reverted.');
    return { hash, receipt, localOnly: false, ...v };
  } catch (e) {
    // Older deployed NFT factories do not have recordAuronhoodGraduation yet. Keep the
    // product flow usable by saving the token graduation record locally; redeploying
    // the V2 NFT factory makes the same link fully on-chain.
    onLog && onLog('Robinhood token is live. NFT factory V2 link is not deployed yet; saving graduation locally.');
    return { hash: '', receipt: null, localOnly: true, error: e, ...v };
  }
}
async function receiptCollection(hash, { bonding = false } = {}) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Collection deployment reverted.');
  const factory = factoryAddress();
  const logs = parseEventLogs({ abi: FACTORY_ABI, eventName: 'CollectionCreated', logs: receipt.logs, strict: false });
  const event = logs.find((log) => String(log.address).toLowerCase() === factory.toLowerCase());
  if (!event?.args?.collection) throw new Error('Collection creation could not be confirmed on-chain. Please try again.');
  const collection = event.args.collection;
  const registered = await publicClient.readContract({
    address: factory, abi: FACTORY_READ_ABI, functionName: 'isAuronCollection', args: [collection]
  });
  if (!registered) throw new Error('This collection is not registered with the launcher.');
  if (bonding) {
    const [version, operator] = await Promise.all([
      publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'VERSION' }),
      publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'graduationOperator' })
    ]);
    if (String(version) !== 'AURON_NFT_BONDING_V20') throw new Error('This bonding collection version is not supported.');
    if (String(operator).toLowerCase() !== expectedGraduationOperator().toLowerCase()) {
      throw new Error('This bonding collection is not linked to the graduation service.');
    }
  }
  return { hash, receipt, collection, factory };
}
async function createArtCollection({ name, symbol, maxSupply, mintPriceEth, royaltyBps, baseURI }) {
  await ensure();
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: factoryAddress(), abi: FACTORY_ABI,
    functionName: 'createArtCollection',
    args: [name, symbol, BigInt(maxSupply), parseEther(String(mintPriceEth || 0)), Number(royaltyBps || 0), baseURI || '']
  });
  return receiptCollection(hash);
}
async function createArtCollectionAndMint({ name, symbol, maxSupply, mintPriceEth, royaltyBps, baseURI, quantity = 1 }) {
  await ensure();
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: factoryAddress(), abi: FACTORY_ABI,
    functionName: 'createArtCollectionAndMint',
    args: [name, symbol, BigInt(maxSupply), parseEther(String(mintPriceEth || 0)), Number(royaltyBps || 0), baseURI || '', BigInt(quantity || 1)]
  });
  const out = await receiptCollection(hash);
  return { ...out, minted: Number(quantity || 1), oneClick: true };
}
async function createBondingCollection({ name, symbol, maxSupply, startPriceEth, priceStepEth, maxPerWallet = 0, mintEndsAt = 0, royaltyBps, uri }) {
  await ensure();
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: factoryAddress(), abi: FACTORY_ABI,
    functionName: 'createBondingCollection',
    args: [name, symbol, BigInt(maxSupply), parseEther(String(startPriceEth || 0)),
      parseEther(String(priceStepEth || 0)), BigInt(maxPerWallet || 0), BigInt(mintEndsAt || 0),
      Number(royaltyBps || 0), uri || '']
  });
  return receiptCollection(hash, { bonding: true });
}
async function mintArt({ collection, quantity }) {
  await ensure();
  const qty = BigInt(quantity || 1);
  await _assertMintAvailable(collection, ART_ABI, qty);
  try {
    const price = await publicClient.readContract({ address: collection, abi: ART_ABI, functionName: 'mintPrice' });
    const hash = await walletClient.writeContract({
      account, chain: baseSepolia, address: collection, abi: ART_ABI,
      functionName: 'mint', args: [qty], value: price * qty
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error('ERC-721 mint reverted.');
    return { hash, receipt };
  } catch (e) {
    throw _normalizeMintWriteError(e, qty);
  }
}
async function mintBonding({ collection, quantity }) {
  await ensure();
  const qty = BigInt(quantity || 1);
  await _assertMintAvailable(collection, BONDING_ABI, qty);
  try {
    const cost = await publicClient.readContract({
      address: collection, abi: BONDING_ABI, functionName: 'quoteMint', args: [qty]
    });
    const hash = await walletClient.writeContract({
      account, chain: baseSepolia, address: collection, abi: BONDING_ABI,
      functionName: 'mint', args: [qty], value: cost
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error('ERC-1155 bonding mint reverted.');
    return { hash, receipt, cost };
  } catch (e) {
    throw _normalizeMintWriteError(e, qty);
  }
}
async function bondingState(collection) {
  const [totalSupply, maxSupply, graduationReady, graduated, graduatedToken, unitPrice] = await Promise.all([
    publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'totalSupply' }),
    publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'maxSupply' }),
    publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'graduationReady' }),
    publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'graduated' }),
    publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'graduatedToken' }),
    publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'quoteMint', args: [1n] }).catch(function(){ return 0n; })
  ]);
  let vault = null, vesting = null, airdrop = null, governanceBurn = null;
  if (graduated) {
    [vault, vesting, airdrop, governanceBurn] = await Promise.all([
      publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'tokenVault' }),
      publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'tokenVesting' }),
      publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'tokenAirdrop' }),
      publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'tokenGovernanceBurn' })
    ]);
  }
  return { totalSupply, maxSupply, graduationReady, graduated, graduatedToken, unitPrice, priceEth: +formatEther(unitPrice || 0n), vault, vesting, airdrop, governanceBurn };
}
async function graduate({ collection, tokenName, tokenSymbol, image = '', meta = '', creatorFeeBps = 150, vaultBps = 3000, airdropBps = 1000, airdropVaultShareBps = null, onLog }) {
  await ensure();
  const owner = await publicClient.readContract({ address: collection, abi: BONDING_ABI, functionName: 'owner' });
  if (String(owner).toLowerCase() !== String(account).toLowerCase()) throw new Error('Only the collection creator can graduate it.');
  const state = await bondingState(collection);
  if (!state.graduationReady) throw new Error('Collection has not reached its bonding supply cap.');
  if (state.graduated) throw new Error('Collection has already graduated.');
  // V20 locked allocation: 60% liquidity, 10% airdrop, 20% burn, 10% vesting.
  const finalVaultBps = 3000;
  const finalAirdropBps = 1000;
  const finalAirdropVaultShareBps = Math.floor((finalAirdropBps * 10000) / finalVaultBps);
  const finalCreatorFeeBps = Math.max(150, Math.min(500, Math.round(Number(creatorFeeBps || 150))));
  // V12 SAFETY RULE:
  // NFT Bonding graduation must be atomic. Do not use the old 3-step flow
  // (create token -> create/fund vaults -> record collection), because closing
  // the wallet after tx #1 can leave a token without vaults/LP. The V12 path
  // simulates the full orchestrator transaction first, then asks for exactly
  // one signature. If any vault/LP/record step cannot be executed, no token is
  // created and no wallet signature is requested.
  if (window.Auronhood && window.Auronhood.enabled && window.Auronhood.graduateNFTBondingOneClick) {
    onLog && onLog('Preparing atomic NFT Bonding → Robinhood token graduation…');
    return await window.Auronhood.graduateNFTBondingOneClick({
      collection,
      name: tokenName,
      symbol: tokenSymbol,
      decimals: 18,
      supply: '1000000000',
      supplyCap: '1000000000',
      origin: 'nft-bonding',
      collectionAddress: collection,
      vaultBps: finalVaultBps,
      vestingBps: 1000,
      airdropBps: finalAirdropBps,
      airdropVaultShareBps: finalAirdropVaultShareBps,
      creatorFeeBps: finalCreatorFeeBps,
      startMcap: 5000,
      contractURI: meta || '',
      activateLiquidity: true,
      onLog
    });
  }
  throw new Error('The V20 graduation service is not ready. No transaction was sent.');
}

/* ============================================================
   Image compression (client-side) + upload ke R2, DATA-URL aware.
   Used by create-nft-art & create-nft-bonding: images that used to be
   stored as large data URLs in localStorage are now uploaded
   to R2 first (HD-safe 1280px WebP + thumbnail 512px WebP) -> only a small
   URL is stored, so the app stays lightweight.
   - GIF & video (mp4/webm/mov) are uploaded as-is (no compression).
   - SVG: the server rejects it -> automatically falls back to a data URL.
   ============================================================ */
const _IMG_PASS = { 'image/gif': true, 'image/svg+xml': true };

function _mimeOf(src, fallback) {
  if (typeof src === 'string' && src.indexOf('data:') === 0) {
    return src.slice(5, src.indexOf(';')) || fallback || '';
  }
  return (src && src.type) || fallback || '';
}
function _toBlob(src) { // data URL string OR Blob -> Blob
  if (src && typeof src !== 'string') return Promise.resolve(src);
  return fetch(src).then((r) => r.blob());
}
function _loadImg(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('image decode failed'));
    im.src = (typeof src === 'string') ? src : URL.createObjectURL(src);
  });
}
function _toWebpBlob(canvas, quality) {
  return new Promise((resolve) => {
    if (canvas.toBlob) { canvas.toBlob((b) => resolve(b), 'image/webp', quality); return; }
    try {
      const d = canvas.toDataURL('image/webp', quality);
      const bin = atob(d.split(',')[1]);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      resolve(new Blob([arr], { type: 'image/webp' }));
    } catch (_) { resolve(null); }
  });
}
// Resize (downscale-only) to maxSize on the longest side, encode WebP. Returns a Blob.
async function compressToWebp(src, maxSize = 1500, quality = 0.85) {
  const mime = _mimeOf(src);
  if (_IMG_PASS[mime]) return _toBlob(src);
  let img;
  try { img = await _loadImg(src); } catch (_) { return _toBlob(src); }
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  if (!w0 || !h0) return _toBlob(src);
  const scale = Math.min(1, maxSize / Math.max(w0, h0)); // never upscale
  const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await _toWebpBlob(c, quality);
  return (blob && blob.size) ? blob : _toBlob(src);
}
async function _putR2(blob, contentType) {
  const res = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': contentType }, body: blob });
  const j = await res.json();
  if (!j.ok) throw new Error('Upload failed. Please check your connection and try again.');
  return j.url;
}
// Upload one image (data URL / Blob / File) to R2. Returns { url, thumbUrl }.
// Full = 1280px WebP, thumbnail = 512px WebP by default. GIF/video/SVG are uploaded as-is.
async function uploadImage(src, opts) {
  const o = opts || {};
  const mime = _mimeOf(src, 'image/webp');
  // Video (mp4/webm/mov), GIF, SVG: uploaded as-is without compression.
  if (/^video\//.test(mime) || _IMG_PASS[mime]) {
    const raw = await _toBlob(src);
    const url = await _putR2(raw, mime || raw.type || 'application/octet-stream');
    return { url, thumbUrl: url };
  }
  const full = await compressToWebp(src, o.maxFull || 1280, o.fullQuality || 0.88);
  const url = await _putR2(full, full.type || 'image/webp');
  let thumbUrl = url;
  try {
    const thumb = await compressToWebp(src, o.maxThumb || 512, o.thumbQuality || 0.82);
    thumbUrl = await _putR2(thumb, thumb.type || 'image/webp');
  } catch (_) { thumbUrl = url; }
  return { url, thumbUrl };
}
async function uploadMetadata(metadata) {
  const blob = new Blob([JSON.stringify(metadata || {})], { type: 'application/json' });
  return _putR2(blob, 'application/json');
}

async function setArtCollectionURIs({ collection, baseURI, contractURI }) {
  await ensure();
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: collection, abi: ART_ABI,
    functionName: 'setCollectionURIs', args: [String(baseURI || ''), String(contractURI || '')]
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Failed to register collection metadata.');
  return { hash, receipt };
}

async function setBondingTokenBaseURI({ collection, tokenBase }) {
  await ensure();
  const hash = await walletClient.writeContract({
    account, chain: baseSepolia, address: collection, abi: BONDING_ABI,
    functionName: 'setTokenBaseURI', args: [String(tokenBase || '')]
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Failed to register per-token metadata.');
  return { hash, receipt };
}

window.AuronNFTWeb3 = {
  ready, connect, factoryAddress, assertFactoryV20, createArtCollection, createArtCollectionAndMint, createBondingCollection,
  mintArt, mintBonding, bondingState, graduate, setArtCollectionURIs, setBondingTokenBaseURI,
  uploadImage, uploadMetadata, compressToWebp
};
