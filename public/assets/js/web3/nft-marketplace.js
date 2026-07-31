import {
  createPublicClient, createWalletClient, custom, http,
  parseAbi, parseEther, formatEther, keccak256, encodePacked
} from '/assets/js/vendor/viem-2.js?v=2260716';
import { defineChain } from '/assets/js/vendor/viem-2.js?v=2260716';
import { AURON_CFG } from './config.js?v=20260730mainnet2';
import { requireSession } from '../core/wallet-session.js?v=20260730mainnet2';

const baseSepolia = defineChain({ id: Number(AURON_CFG.chainId), name: AURON_CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [AURON_CFG.rpc] } }, blockExplorers: { default: { name: 'Explorer', url: AURON_CFG.explorer } } });

const MARKET_ABI = parseAbi([
  'function platformFeeBps() view returns (uint96)',
  'function feeReceiver() view returns (address)',
  'function listingOf(address collection,uint256 tokenId) view returns (uint256)',
  'function listings(uint256 id) view returns (uint256 id,address seller,address collection,uint256 tokenId,uint256 amount,uint256 price,uint8 tokenType,bool active,uint64 createdAt)',
  'function getListingForAsset(address collection,uint256 tokenId) view returns ((uint256 id,address seller,address collection,uint256 tokenId,uint256 amount,uint256 price,uint8 tokenType,bool active,uint64 createdAt))',
  'function getBestOfferForAsset(address collection,uint256 tokenId) view returns ((uint256 id,address buyer,address collection,uint256 tokenId,uint256 amount,uint256 price,uint8 tokenType,uint64 expiresAt,bool active,uint64 createdAt))',
  'function listERC721(address collection,uint256 tokenId,uint256 price) returns (uint256)',
  'function listERC1155(address collection,uint256 tokenId,uint256 amount,uint256 price) returns (uint256)',
  'function cancelListing(uint256 listingId)',
  'function buy(uint256 listingId) payable',
  'function makeOfferERC721(address collection,uint256 tokenId,uint64 expiresAt) payable returns (uint256)',
  'function makeOfferERC1155(address collection,uint256 tokenId,uint256 amount,uint64 expiresAt) payable returns (uint256)',
  'function cancelOffer(uint256 offerId)',
  'function acceptOffer(uint256 offerId)',
  'function buySignedCollectionERC721(address seller,address collection,uint256 tokenId,uint256 price,uint256 nonce,uint64 deadline,bytes signature) payable',
  'function buySignedCollectionERC1155(address seller,address collection,uint256 tokenId,uint256 price,uint256 nonce,uint64 deadline,bytes signature) payable',
  'function lazyOrderHash(address seller,address collection,uint256 tokenId,uint256 amount,uint256 price,uint8 tokenType,uint256 nonce,uint64 deadline) view returns (bytes32)',
  'function collectionLazyOrderHash(address seller,address collection,uint256 price,uint8 tokenType,uint256 nonce,uint64 deadline) view returns (bytes32)',
  'function buySignedERC721(address seller,address collection,uint256 tokenId,uint256 price,uint256 nonce,uint64 deadline,bytes signature) payable',
  'function buySignedERC1155(address seller,address collection,uint256 tokenId,uint256 amount,uint256 price,uint256 nonce,uint64 deadline,bytes signature) payable'
]);
const MARKET_EVENTS_ABI = parseAbi([
  'event Listed(uint256 indexed listingId,address indexed seller,address indexed collection,uint256 tokenId,uint256 amount,uint256 price,uint8 tokenType)',
  'event ListingCancelled(uint256 indexed listingId)',
  'event Purchased(uint256 indexed listingId,address indexed buyer,address indexed seller,uint256 price)',
  'event OfferMade(uint256 indexed offerId,address indexed buyer,address indexed collection,uint256 tokenId,uint256 amount,uint256 price,uint8 tokenType,uint64 expiresAt)',
  'event OfferCancelled(uint256 indexed offerId)',
  'event OfferAccepted(uint256 indexed offerId,address indexed seller,address indexed buyer,uint256 price)'
]);
const ERC721_ABI = parseAbi([
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function getApproved(uint256 tokenId) view returns (address)',
  'function isApprovedForAll(address owner,address operator) view returns (bool)',
  'function setApprovalForAll(address operator,bool approved)'
]);
const ERC1155_ABI = parseAbi([
  'function balanceOf(address account,uint256 id) view returns (uint256)',
  'function isApprovedForAll(address account,address operator) view returns (bool)',
  'function setApprovalForAll(address operator,bool approved)'
]);

const publicClient = createPublicClient({ chain: baseSepolia, transport: http(AURON_CFG.rpc || 'https://rpc.mainnet.chain.robinhood.com') });
let walletClient = null;
let account = null;

function _persisted(){ try { return JSON.parse(localStorage.getItem('auron-deployed-v1') || '{}'); } catch (_) { return {}; } }
function isAddr(v){ return /^0x[0-9a-fA-F]{40}$/.test(String(v || '')); }
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
function isUsableAddr(v){ return isAddr(v) && String(v).toLowerCase() !== ZERO_ADDRESS; }
function address(){
  const persisted = _persisted().nftMarketplace;
  if (isUsableAddr(persisted)) return persisted;
  return isUsableAddr(AURON_CFG.nftMarketplace) ? AURON_CFG.nftMarketplace : '';
}
function ready(){ return isUsableAddr(address()); }
function fmt(v){ try { return formatEther(BigInt(v || 0)); } catch (_) { return '0'; } }
function normListing(l){
  if (!l || !BigInt(l.id || l[0] || 0)) return null;
  const out = {
    id: BigInt(l.id ?? l[0]), seller: l.seller ?? l[1], collection: l.collection ?? l[2],
    tokenId: BigInt(l.tokenId ?? l[3]), amount: BigInt(l.amount ?? l[4]), price: BigInt(l.price ?? l[5]),
    tokenType: Number(l.tokenType ?? l[6]), active: Boolean(l.active ?? l[7]), createdAt: BigInt(l.createdAt ?? l[8] ?? 0)
  };
  out.priceEth = fmt(out.price);
  return out.active ? out : null;
}
function normOffer(o){
  if (!o || !BigInt(o.id || o[0] || 0)) return null;
  const out = {
    id: BigInt(o.id ?? o[0]), buyer: o.buyer ?? o[1], collection: o.collection ?? o[2],
    tokenId: BigInt(o.tokenId ?? o[3]), amount: BigInt(o.amount ?? o[4]), price: BigInt(o.price ?? o[5]),
    tokenType: Number(o.tokenType ?? o[6]), expiresAt: BigInt(o.expiresAt ?? o[7] ?? 0), active: Boolean(o.active ?? o[8]), createdAt: BigInt(o.createdAt ?? o[9] ?? 0)
  };
  out.priceEth = fmt(out.price);
  return out.active ? out : null;
}
async function connect(){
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
async function ensure(){
  if (!ready()) throw new Error('The NFT marketplace is not live on Robinhood Chain yet.');
  const code = await publicClient.getBytecode({ address: address() }).catch(() => null);
  if (!code || code === '0x') throw new Error('The NFT marketplace address has no active contract.');
  if (!account || !walletClient) await connect();
  return account;
}
async function tx(hash){
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('Transaction reverted.');
  return { hash, receipt };
}
async function ensureApproval721(collection, tokenId){
  await ensure();
  const market = address();
  const holder = await publicClient.readContract({ address: collection, abi: ERC721_ABI, functionName: 'ownerOf', args: [BigInt(tokenId)] });
  if (String(holder).toLowerCase() !== String(account).toLowerCase()) throw new Error('This NFT is not in your connected wallet.');
  const [all, approved] = await Promise.all([
    publicClient.readContract({ address: collection, abi: ERC721_ABI, functionName: 'isApprovedForAll', args: [account, market] }).catch(()=>false),
    publicClient.readContract({ address: collection, abi: ERC721_ABI, functionName: 'getApproved', args: [BigInt(tokenId)] }).catch(()=>null)
  ]);
  if (!all && String(approved || '').toLowerCase() !== market.toLowerCase()) {
    await publicClient.simulateContract({ account, address: collection, abi: ERC721_ABI, functionName: 'setApprovalForAll', args: [market, true] });
    const h = await walletClient.writeContract({ account, chain: baseSepolia, address: collection, abi: ERC721_ABI, functionName: 'setApprovalForAll', args: [market, true] });
    await tx(h);
  }
  return true;
}
async function ensureApproval1155(collection, tokenId, amount){
  await ensure();
  const market = address();
  const bal = await publicClient.readContract({ address: collection, abi: ERC1155_ABI, functionName: 'balanceOf', args: [account, BigInt(tokenId)] });
  if (bal < BigInt(amount || 1)) throw new Error('You do not have enough NFT balance to list or accept this offer.');
  const all = await publicClient.readContract({ address: collection, abi: ERC1155_ABI, functionName: 'isApprovedForAll', args: [account, market] }).catch(()=>false);
  if (!all) {
    await publicClient.simulateContract({ account, address: collection, abi: ERC1155_ABI, functionName: 'setApprovalForAll', args: [market, true] });
    const h = await walletClient.writeContract({ account, chain: baseSepolia, address: collection, abi: ERC1155_ABI, functionName: 'setApprovalForAll', args: [market, true] });
    await tx(h);
  }
  return true;
}
async function ownerOf721(collection, tokenId){
  return publicClient.readContract({ address: collection, abi: ERC721_ABI, functionName: 'ownerOf', args: [BigInt(tokenId)] });
}
async function balanceOf1155(collection, owner, tokenId){
  return publicClient.readContract({ address: collection, abi: ERC1155_ABI, functionName: 'balanceOf', args: [owner, BigInt(tokenId)] });
}
async function getListing(collection, tokenId){
  if (!ready() || !isAddr(collection)) return null;
  const l = await publicClient.readContract({ address: address(), abi: MARKET_ABI, functionName: 'getListingForAsset', args: [collection, BigInt(tokenId)] }).catch(()=>null);
  const listing = normListing(l);
  if (!listing) return null;
  if (!listing.seller || String(listing.seller).toLowerCase() === '0x0000000000000000000000000000000000000000') return null;
  if (listing.price <= 0n || listing.amount <= 0n) return null;
  if (Number(listing.tokenType) === 2) {
    if (listing.amount !== 1n) return null;
    const [bal, approved] = await Promise.all([
      publicClient.readContract({ address: collection, abi: ERC1155_ABI, functionName: 'balanceOf', args: [listing.seller, BigInt(tokenId)] }).catch(()=>0n),
      publicClient.readContract({ address: collection, abi: ERC1155_ABI, functionName: 'isApprovedForAll', args: [listing.seller, address()] }).catch(()=>false)
    ]);
    if (bal < listing.amount || !approved) return null;
  }
  return listing;
}
async function getBestOffer(collection, tokenId){
  if (!ready() || !isAddr(collection)) return null;
  const o = await publicClient.readContract({ address: address(), abi: MARKET_ABI, functionName: 'getBestOfferForAsset', args: [collection, BigInt(tokenId)] }).catch(()=>null);
  return normOffer(o);
}
async function list({ collection, tokenId, standard='ERC721', amount=1, priceEth }){
  await ensure();
  const price = parseEther(String(priceEth || 0));
  if (price <= 0n) throw new Error('Enter a valid ETH price.');
  const is1155 = String(standard).includes('1155');
  // Auron bonding ERC1155 items are unique units. Public listing amount is always one.
  if (is1155) amount = 1;
  if (is1155) await ensureApproval1155(collection, tokenId, 1);
  else await ensureApproval721(collection, tokenId);
  const request = {
    account, chain: baseSepolia, address: address(), abi: MARKET_ABI,
    functionName: is1155 ? 'listERC1155' : 'listERC721',
    args: is1155 ? [collection, BigInt(tokenId), 1n, price] : [collection, BigInt(tokenId), price]
  };
  await publicClient.simulateContract(request);
  const h = await walletClient.writeContract(request);
  return tx(h);
}
async function cancelListing(listingId){
  await ensure();
  const h = await walletClient.writeContract({ account, chain: baseSepolia, address: address(), abi: MARKET_ABI, functionName: 'cancelListing', args: [BigInt(listingId)] });
  return tx(h);
}
async function buy(listing){
  await ensure();
  const l = typeof listing === 'object' ? listing : { id: BigInt(listing), price: 0n };
  const h = await walletClient.writeContract({ account, chain: baseSepolia, address: address(), abi: MARKET_ABI, functionName: 'buy', args: [BigInt(l.id)], value: BigInt(l.price || 0) });
  return tx(h);
}
async function makeOffer({ collection, tokenId, standard='ERC721', amount=1, priceEth, days=7 }){
  await ensure();
  const value = parseEther(String(priceEth || 0));
  if (value <= 0n) throw new Error('Enter a valid offer amount.');
  const expiry = BigInt(Math.floor(Date.now()/1000) + Math.max(1, Number(days||7)) * 86400);
  const is1155 = String(standard).includes('1155');
  const h = await walletClient.writeContract({
    account, chain: baseSepolia, address: address(), abi: MARKET_ABI,
    functionName: is1155 ? 'makeOfferERC1155' : 'makeOfferERC721',
    args: is1155 ? [collection, BigInt(tokenId), BigInt(amount||1), expiry] : [collection, BigInt(tokenId), expiry],
    value
  });
  return tx(h);
}
async function acceptOffer(offer, standard){
  await ensure();
  const is1155 = String(standard || (Number(offer.tokenType) === 2 ? 'ERC1155' : 'ERC721')).includes('1155');
  if (is1155) await ensureApproval1155(offer.collection, offer.tokenId, offer.amount || 1);
  else await ensureApproval721(offer.collection, offer.tokenId);
  const h = await walletClient.writeContract({ account, chain: baseSepolia, address: address(), abi: MARKET_ABI, functionName: 'acceptOffer', args: [BigInt(offer.id)] });
  return tx(h);
}
async function cancelOffer(offerId){
  await ensure();
  const h = await walletClient.writeContract({ account, chain: baseSepolia, address: address(), abi: MARKET_ABI, functionName: 'cancelOffer', args: [BigInt(offerId)] });
  return tx(h);
}

async function lazyListingsRemoved(){
  throw new Error('Off-chain lazy listings are no longer supported. Use the on-chain List transaction.');
}
function noLazyOrder(){ return null; }

async function feeInfo(){
  if (!ready()) return null;
  const [bps, receiver] = await Promise.all([
    publicClient.readContract({ address: address(), abi: MARKET_ABI, functionName: 'platformFeeBps' }).catch(()=>0n),
    publicClient.readContract({ address: address(), abi: MARKET_ABI, functionName: 'feeReceiver' }).catch(()=>null)
  ]);
  return { platformFeeBps: Number(bps || 0), feeReceiver: receiver };
}

/* ---- REAL on-chain history (OpenSea-style): read marketplace events for a collection ---- */
async function collectionHistory(collection, opts) {
  if (!ready()) return [];
  try {
    const latest = await publicClient.getBlockNumber();
    const span = BigInt((opts && opts.blocks) || 60000);
    const fromBlock = latest > span ? latest - span : 0n;
    const logs = await publicClient.getLogs({ address: address(), events: MARKET_EVENTS_ABI, fromBlock, toBlock: latest });
    const rows = [];
    const target = String(collection || '').toLowerCase();
    for (const lg of logs) {
      const a = lg.args || {};
      const evCol = String(a.collection || '').toLowerCase();
      if (target && evCol && evCol !== target) continue;
      const map = { Listed: 'List', ListingCancelled: 'Cancel', Purchased: 'Sale', OfferMade: 'Offer', OfferCancelled: 'Offer cancelled', OfferAccepted: 'Sale' };
      rows.push({
        event: map[lg.eventName] || lg.eventName,
        tokenId: a.tokenId != null ? String(a.tokenId) : '',
        price: a.price != null ? fmt(a.price) : '',
        from: String(a.seller || a.buyer || ''),
        to: String(a.buyer || ''),
        block: Number(lg.blockNumber || 0),
        tx: lg.transactionHash || ''
      });
    }
    // timestamp per block (dedup)
    const uniq = [...new Set(rows.map(r => r.block))];
    const times = {};
    await Promise.all(uniq.slice(0, 40).map(async (b) => { try { const blk = await publicClient.getBlock({ blockNumber: BigInt(b) }); times[b] = Number(blk.timestamp) * 1000; } catch (_) {} }));
    rows.forEach(r => { r.ts = times[r.block] || 0; });
    rows.sort((x, y) => y.block - x.block);
    return rows;
  } catch (e) { console.warn('[AuronNFTMarket] history failed:', e && e.message); return []; }
}
async function assetHistory(collection, tokenId) {
  const rows = await collectionHistory(collection);
  const t = String(tokenId);
  return rows.filter(r => !r.tokenId || r.tokenId === t);
}

window.AuronNFTMarket = {
  ready, address, connect, account: () => account, getListing, getBestOffer, list, cancelListing, buy,
  makeOffer, acceptOffer, cancelOffer, ownerOf721, balanceOf1155, collectionHistory, assetHistory,
  signCollectionLazyListing: lazyListingsRemoved, getLazyCollectionOrder: noLazyOrder, buyLazyCollection: lazyListingsRemoved,
  signItemLazyListing: lazyListingsRemoved, getLazyItemOrder: noLazyOrder, cancelLazyItemOrder: lazyListingsRemoved, buyLazyItem: lazyListingsRemoved,
  feeInfo, formatEth: fmt
};
window.dispatchEvent(new Event('auron:nftmarket:ready'));
console.log('[AuronNFTMarket] ready:', ready() ? address() : 'not deployed');
