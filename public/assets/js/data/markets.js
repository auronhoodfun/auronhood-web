/* ============================================================
   Auron — Data layer
   Live Robinhood markets via Auron registry (+ optional GMGN columns).
   ============================================================ */
/* Auron data layer — Robinhood tokens via Auron registry.
   Auron launches start empty. "Born" is inferred from each token's on-chain fingerprint. */
(function(){
/* One-time pre-mainnet reset: remove test token/NFT data without touching wallet,
   profile, theme, or deployed-contract configuration. */
const FRESH_RESET_KEY='auron-mainnet-fresh-reset-v2';
try{
  if(LS.getItem(FRESH_RESET_KEY)!=='done'){
    [
      'auron-user-tokens-v1','auron-auronhood-launches-v1','auron-tokens-v1',
      'auron-born-v1','auron-rh-txns-v1','auron-price-hist-v1',
      'auron-trades','auron-trades-v1','auron-migrated-7d-v1',
      'auron-collections-v1','auron-collections-v20-cache','auron-active-collection',
      'auron-nft-market-v1','auron-pending-nft-images-v2','auron-v20-migration-status'
    ].forEach(function(k){LS.removeItem(k);});
    try{sessionStorage.removeItem('auron-collections-snapshot-v1');}catch(_){}
    LS.setItem(FRESH_RESET_KEY,'done');
  }
}catch(_){}
function hashStr(s){s=String(s||'');let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
/* ---- persistent born cache: on-chain lookups are done once per address ---- */
const BORN_KEY='auron-born-v1';
let BORN_CACHE={};try{BORN_CACHE=JSON.parse(LS.getItem(BORN_KEY)||'{}')||{};}catch(e){BORN_CACHE={};}
function bornCacheSet(a,v){if(!a||!v)return;BORN_CACHE[a]=v;try{LS.setItem(BORN_KEY,JSON.stringify(BORN_CACHE));}catch(e){}}
const _bornTried=new Set();
function finalize(t){
  const a=String(t.address||('0x'+hashStr(t.symbol).toString(16))).toLowerCase();
  t.address=a;t.symbol=(t.symbol||'?').toUpperCase();t.change=t.h24=+t.h24||0;t.h1=+t.h1||0;t.h6=+t.h6||0;
  const h=hashStr(a);
  t.holders=t.holders||null;
  t.creator=t.creator||null;
  t.hue=h%360;t.hue2=(Math.floor(h/7))%360;
  t.description=t.description||null;
  t.auron=t.auron===true;
  t.born=t.born||BORN_CACHE[a]||null;
  t.bornChecked=true; /* static detection has run; enables Robinhood app last-resort badge for undetected */
  t.pool=t.pool||null;
  t.dex=t.dex||null;
  t.id=t.id||a;
  return t;
}
/* known launchpad fingerprints from legacy migration */
const ZORA_TOKEN='0x1111111111166b7fe7bd91427724b487980afc69';
const ZORA_FACTORY='0x777777751622c0d3258f214f9df38e35bf45baf3';
const CLANKER_TOKEN='0x1bc0c42215582d5a085795f4badbac3ff36d1bcb';
const VIRTUAL_TOKEN='0x0b3e328455c4059eeb9e3f84b5543f74e24e7e1b';
/* Born = where a token was really minted, inferred from on-chain fingerprints:
   - Clanker mints vanity addresses ending in b07
   - Bankr mints vanity addresses ending in ba3
   - Flaunch pairs against flETH
   - Virtuals pairs against VIRTUAL
   - Zora = ZORA token / Zora factory */
function detectBorn(baseAddr,baseSym,qsym,qaddr){
  baseAddr=String(baseAddr||'').toLowerCase();qaddr=String(qaddr||'').toLowerCase();
  qsym=String(qsym||'').toUpperCase();baseSym=String(baseSym||'').toUpperCase();
  if(baseAddr===ZORA_TOKEN||baseAddr===ZORA_FACTORY)return 'zora';
  if(baseAddr===CLANKER_TOKEN)return 'clanker';
  if(baseAddr===VIRTUAL_TOKEN)return 'virtuals';
  if(qsym==='FLETH'||baseSym==='FLETH')return 'flaunch';
  if(qsym==='VIRTUAL'||qaddr===VIRTUAL_TOKEN)return 'virtuals';
  if(qsym==='ZORA'||qaddr===ZORA_TOKEN)return 'zora';
  if(qsym==='CLANKER'||qaddr===CLANKER_TOKEN)return 'clanker';
  if(qsym==='BNKR'||qsym==='BANKR')return 'bankr';
  /* vanity-suffix fingerprints (last 3 hex chars of the token address) */
  if(/ba3$/.test(baseAddr))return 'bankr';
  if(/b07$/.test(baseAddr))return 'clanker';
  return null;
}
/* ===== Option A + Option B: on-chain born enrichment (browser-only, fail-safe) =====
   Option A: read the token contract's deployer / creation tx via Blockscout and
           match it against known launchpad factory contracts (FACTORY_MAP).
   Option B: scan the creation transaction calldata for a platformReferrer
           address from migrated launch sources.
   Every lookup is wrapped in try/catch and cached, so any failure (offline /
   rate-limit) leaves the token undetected and the Robinhood fallback covers it. */
const FACTORY_MAP={
  '0x777777751622c0d3258f214f9df38e35bf45baf3':'zora',
  '0xe85a59c628f7d27878aceb4bf3b35733630083a9':'clanker',
  '0x2a787b2362021cc3eea3c24c4748a6cd5b687382':'clanker',
  '0x375c15db32d28cecdcab5c03ab889bf15cbd2c5e':'clanker',
  '0x732560fa1d1a76350b1a500155ba978031b53833':'clanker',
  '0x9b84fce5dcd9a38d2d01d5d72373f6b6b067c3e1':'clanker',
  '0x250c9fb2b411b48273f69879007803790a6aea47':'clanker'
};
const BASEAPP_REF=['0xf3e758e61e5c4d34a0f90484899f2dee5cd08d04','0x0bc1bbdd685c1cf30dcc7e0b0fbe5e16bc1efca5','0xc110633aa90c39ac8305454d4340ac27a2a1bdf5'];
function bsGet(path){return fetch('https://robinhoodchain.blockscout.com/api/v2/'+path,{headers:{'Accept':'application/json'}}).then(r=>{if(!r.ok)throw new Error('http '+r.status);return r.json();});}
async function enrichOne(t){
  if(!t||!t.address||t.born||_bornTried.has(t.address))return;
  _bornTried.add(t.address);
  try{
    const info=await bsGet('addresses/'+t.address);
    const creator=String((info&&info.creator_address_hash)||'').toLowerCase();
    if(creator){t.creator=t.creator||creator;}
    if(creator&&FACTORY_MAP[creator]){t.born=FACTORY_MAP[creator];bornCacheSet(t.address,t.born);return;}
    const txh=info&&info.creation_tx_hash;
    if(!txh)return;
    const tx=await bsGet('transactions/'+txh);
    const to=String((tx&&tx.to&&tx.to.hash)||'').toLowerCase();
    if(FACTORY_MAP[to]){t.born=FACTORY_MAP[to];bornCacheSet(t.address,t.born);return;}
    const input=String((tx&&tx.raw_input)||'').toLowerCase();
    for(const ref of BASEAPP_REF){if(input.indexOf(ref.slice(2))>=0){t.born='zora';bornCacheSet(t.address,t.born);return;}}
  }catch(e){/* offline / rate-limited — leave undetected; Robinhood fallback covers it */}
}
async function enrichBorn(arr){
  // Born-origin detection (zora/clanker/etc. via FACTORY_MAP) only applies to
  // Base-chain tokens. On Robinhood Chain (4663) it never matches, so the per-token
  // Blockscout /addresses + /transactions lookups were pure waste — each hangs
  // 4-7s on mainnet Blockscout and made the whole page feel heavy. Skip entirely.
  return arr;
}
function fromPool(p,inc){
  const a=p.attributes||{};const rel=p.relationships||{};
  const btId=rel.base_token&&rel.base_token.data&&rel.base_token.data.id;
  const bt=inc[btId]||{};
  const addr=String(bt.address||btId||'').toLowerCase();
  const qtId=rel.quote_token&&rel.quote_token.data&&rel.quote_token.data.id;
  const qt=inc[qtId]||{};const qsym=String(qt.symbol||'').toUpperCase();const qaddr=String(qt.address||'').toLowerCase();
  const poolAddr=String(a.address||'').toLowerCase()||String(p.id||'').replace(/^base_/,'');
  const dexId=(rel.dex&&rel.dex.data&&rel.dex.data.id)||null;
  let img=bt.image_url;if(!img||/missing|null/i.test(img))img=null;
  const pc=a.price_change_percentage||{};const tx=a.transactions||{};const hh=tx.h24||{};
  const created=a.pool_created_at?Date.parse(a.pool_created_at):Date.now();
  return finalize({id:addr,address:addr,pool:poolAddr,dex:dexId,name:bt.name||a.name||'Token',symbol:bt.symbol||'?',image:img,
    born:detectBorn(addr,String(bt.symbol||'').toUpperCase(),qsym,qaddr),
    price:+a.base_token_price_usd||0,mc:+(a.market_cap_usd||a.fdv_usd||0),vol:+((a.volume_usd||{}).h24||0),
    liq:+(a.reserve_in_usd||0),h1:+(pc.h1||0),h6:+(pc.h6||0),h24:+(pc.h24||0),ageMs:created,
    txns:(+(hh.buys||0))+(+(hh.sells||0)),traders:(+(hh.buyers||0))+(+(hh.sellers||0))});
}
function gt(path){return fetch('https://api.geckoterminal.com/api/v2/networks/base/'+path,{headers:{'Accept':'application/json;version=20230203'}}).then(r=>{if(!r.ok)throw new Error('http '+r.status);return r.json();});}
/* ---- local cache (last good tokens) so no view ever blinks empty ---- */
const CACHE_KEY='auron-tokens-v1';
function saveCache(arr){try{LS.setItem(CACHE_KEY,JSON.stringify({at:Date.now(),t:(arr||[]).slice(0,120)}));}catch(e){}}
function loadCache(){try{const j=JSON.parse(LS.getItem(CACHE_KEY)||'null');if(j&&Array.isArray(j.t))return j.t.map(finalize);}catch(e){}return [];}
const MARKET_CLIENT_TTL=120000;
let LAST_MARKET_LOAD=0;
/* ---- rolling 7-day migrated history (accumulates across refreshes, like GMGN) ---- */
const MIG_KEY='auron-migrated-7d-v1';
function mergeMigrated(arr){
  let store={};try{store=JSON.parse(LS.getItem(MIG_KEY)||'{}')||{};}catch(e){store={};}
  const now=Date.now();
  (arr||[]).forEach(t=>{if(t&&t.born&&t.address)store[t.address]=t;});
  Object.keys(store).forEach(k=>{const ag=+(store[k]&&store[k].ageMs)||now;if(!store[k]||!store[k].born||now-ag>7*864e5)delete store[k];});
  try{LS.setItem(MIG_KEY,JSON.stringify(store));}catch(e){}
  return Object.values(store).map(finalize);
}
/* ---- backup market source #2: DexScreener (no key, CORS-open) ---- */
function ds(url){return fetch(url,{headers:{'Accept':'application/json'}}).then(r=>{if(!r.ok)throw new Error('http '+r.status);return r.json();});}
function dsNorm(p){
  if(!p||p.chainId!=='base')return null;
  const bt=p.baseToken||{},qt=p.quoteToken||{};
  const addr=String(bt.address||'').toLowerCase();if(!addr)return null;
  const pc=p.priceChange||{},tx=(p.txns&&p.txns.h24)||{};
  return finalize({id:addr,address:addr,pool:String(p.pairAddress||'').toLowerCase(),dex:p.dexId||null,
    name:bt.name||bt.symbol||'Token',symbol:bt.symbol||'?',image:(p.info&&p.info.imageUrl)||null,
    born:detectBorn(addr,String(bt.symbol||''),String(qt.symbol||''),String(qt.address||'')),
    price:+p.priceUsd||0,mc:+(p.marketCap||p.fdv||0),vol:+((p.volume||{}).h24||0),liq:+((p.liquidity||{}).usd||0),
    h1:+(pc.h1||0),h6:+(pc.h6||0),h24:+(pc.h24||0),ageMs:+p.pairCreatedAt||Date.now(),
    txns:(+(tx.buys||0))+(+(tx.sells||0)),traders:0});
}
async function dexscreener(){
  const addrs=new Set();
  const profs=await Promise.allSettled([
    ds('https://api.dexscreener.com/token-profiles/latest/v1'),
    ds('https://api.dexscreener.com/token-boosts/latest/v1')]);
  for(const r of profs){if(r.status!=='fulfilled'||!Array.isArray(r.value))continue;
    r.value.forEach(x=>{if(x&&x.chainId==='base'&&x.tokenAddress)addrs.add(String(x.tokenAddress).toLowerCase());});}
  if(!addrs.size)return [];
  const out=[],seen=new Set();const groups=[...addrs].slice(0,60);
  for(let i=0;i<groups.length;i+=30){
    const part=groups.slice(i,i+30);let j;
    try{j=await ds('https://api.dexscreener.com/latest/dex/tokens/'+part.join(','));}catch(e){continue;}
    const pairs=(j&&j.pairs)||[];const best=new Map();
    pairs.forEach(p=>{if(!p||p.chainId!=='base')return;const a=String((p.baseToken||{}).address||'').toLowerCase();if(!a)return;const liq=+((p.liquidity||{}).usd||0);const cur=best.get(a);if(!cur||liq>cur.liq)best.set(a,{p:p,liq:liq});});
    best.forEach(o=>{const t=dsNorm(o.p);if(t&&t.address&&!seen.has(t.address)){seen.add(t.address);out.push(t);}});
  }
  return out;
}
/* ---- source #0: cached server proxy (shared by all users + cached at the Cloudflare edge).
   Browsers fetching GT/DexScreener directly often hit rate-limits/CORS -> the list disappears.
   /api/markets returns the server-cached last-good result, so live data never goes blank. ---- */
function dsBest(pairs){
  const best=new Map();
  (pairs||[]).forEach(p=>{if(!p||p.chainId!=='base')return;const a=String((p.baseToken||{}).address||'').toLowerCase();if(!a)return;const liq=+((p.liquidity||{}).usd||0);const cur=best.get(a);if(!cur||liq>cur.liq)best.set(a,{p:p,liq:liq});});
  const out=[],seen=new Set();
  best.forEach(o=>{const t=dsNorm(o.p);if(t&&t.address&&!seen.has(t.address)){seen.add(t.address);out.push(t);}});
  return out;
}
function mergeServerPriceHistory(hist){
  if(!hist||typeof hist!=='object')return;
  try{
    const store=_phLoad();
    const cut=Date.now()-7*864e5;
    Object.keys(hist).forEach(addr=>{
      addr=String(addr||'').toLowerCase();
      const src=Array.isArray(hist[addr])?hist[addr]:[];
      if(!/^0x[0-9a-f]{40}$/.test(addr)||!src.length)return;
      const merged=(store[addr]||[]).concat(src).filter(x=>(+x.t||0)>=cut&&(+x.p||0)>0);
      const byT=new Map();
      merged.forEach(x=>byT.set(+x.t||0,{t:+x.t||0,p:+x.p||0}));
      store[addr]=[...byT.values()].sort((a,b)=>a.t-b.t).slice(-240);
    });
    _phSave(store);
  }catch(e){}
}
async function fetchViaProxy(){
  return []; // Robinhood: external legacy market feed disabled; tokens come from your own database.
  let j=null;
  try{const r=await fetch('/api/markets',{headers:{'Accept':'application/json'}});if(r.ok)j=await r.json();}catch(e){}
  if(!j||j.ok===false)return [];
  mergeServerPriceHistory(j.hist);
  const map=new Map();
  (j.gt||[]).forEach(payload=>{if(!payload)return;const inc={};(payload.included||[]).forEach(x=>{inc[x.id]=x.attributes;});(payload.data||[]).forEach(p=>{const t=fromPool(p,inc);if(t.address&&!map.has(t.address))map.set(t.address,t);});});
  if(map.size<10&&Array.isArray(j.ds)&&j.ds.length){dsBest(j.ds).forEach(t=>{if(t.address&&!map.has(t.address))map.set(t.address,t);});}
  return [...map.values()];
}
/* ===== Robinhood Chain network tokens via server proxy (Blockscout, no API key) ===== */
var _rhTxCache={};try{var _c=JSON.parse(LS.getItem('auron-rh-txns-v1')||'{}');if(_c&&Date.now()-(+_c.at||0)<600000)_rhTxCache=_c.map||{};}catch(e){}
var _rhTxRunning=false;
async function enrichRobinhoodTxns(tokens){
  if(_rhTxRunning)return;_rhTxRunning=true;
  try{
    var todo=(tokens||[]).filter(function(t){return t&&t.networkToken&&t.address&&_rhTxCache[t.address]==null;}).slice(0,60);
    if(!todo.length)return;
    var changed=false;
    for(var i=0;i<todo.length;i+=6){
      await Promise.all(todo.slice(i,i+6).map(async function(t){
        try{
          var r=await fetch('/api/robinhood/token-stats?address='+t.address,{headers:{'Accept':'application/json'}});
          var j=await r.json();
          if(j&&j.ok){_rhTxCache[t.address]=+j.txns||0;t.txns=+j.txns||0;if(+j.holders)t.holders=+j.holders;changed=true;}
        }catch(e){}
      }));
    }
    if(changed){
      try{LS.setItem('auron-rh-txns-v1',JSON.stringify({at:Date.now(),map:_rhTxCache}));}catch(e){}
      try{window.dispatchEvent(new Event('auron-tokens-changed'));}catch(e){}
    }
  }finally{_rhTxRunning=false;}
}
async function fetchRobinhoodTokens(){
  try{
    const r=await fetch('/api/robinhood/tokens',{headers:{'Accept':'application/json'}});
    if(!r.ok)return [];
    const j=await r.json();
    if(!(j&&j.ok&&Array.isArray(j.items)))return [];
    return j.items.map(function(t){
      const addr=String(t.address_hash||t.address||'').toLowerCase();
      if(!/^0x[0-9a-fA-F]{40}$/.test(addr))return null;
      const price=+t.exchange_rate||0;
      const supply=(+t.total_supply||0)/Math.pow(10,+t.decimals||18);
      const mc=+t.circulating_market_cap||(price>0&&supply>0?price*supply:0);
      return finalize({
        id:addr,address:addr,name:t.name||'Token',symbol:t.symbol||'?',
        image:(t.icon_url&&!/missing|null/i.test(t.icon_url))?t.icon_url:null,
        price:price,mc:mc,vol:+t.volume_24h||0,liq:0,
        h1:+t.change_1h||0,h6:+t.change_6h||0,h24:+t.change_24h||0,
        holders:+t.holders_count||null,txns:_rhTxCache[addr]||0,
        supply:String(Math.round(supply)),
        chainId:4663,onchain:true,networkToken:true,
        createdMs:0,ageMs:0
      });
    }).filter(Boolean);
  }catch(e){return [];}
}
async function loadTokens(){
  const now=Date.now();
  if(window.AURON&&window.AURON.tokens&&window.AURON.tokens.length&&now-LAST_MARKET_LOAD<MARKET_CLIENT_TTL){
    window.AURON.stale=false;
    return window.AURON.tokens;
  }
  LAST_MARKET_LOAD=now;
  const map=new Map();
  const add=t=>{if(t&&t.address&&!map.has(t.address))map.set(t.address,t);};
  /* Robinhood Chain mainnet registry tokens from Blockscout. These are external
     network assets for discovery; Auron-created records are merged separately. */
  try{(await fetchRobinhoodTokens()).forEach(add);}catch(e){console.warn('Auron: Robinhood token registry unavailable -',e.message);}
  /* shared trade feed (all users) for board metrics */
  try{_refreshServerTrades();}catch(e){}
  /* #1 GeckoTerminal directly (if the proxy is thin / there is no server) */
  if(false){/*gecko browser-direct disabled: CORS, use /api/markets proxy*/
    try{
      const res=await Promise.allSettled([
        gt('trending_pools?include=base_token,quote_token,dex&page=1'),
        gt('pools?include=base_token,quote_token,dex&page=1&sort=h24_volume_usd_desc'),
        gt('new_pools?include=base_token,quote_token,dex&page=1')]);
      for(const r of res){if(r.status!=='fulfilled'||!r.value)continue;const j=r.value;const inc={};
        (j.included||[]).forEach(x=>{inc[x.id]=x.attributes;});
        (j.data||[]).forEach(p=>add(fromPool(p,inc)));}
    }catch(e){console.warn('Auron: GeckoTerminal unavailable -',e.message);}
  }
  /* #2 DexScreener directly (backup) */
  if(false){/*dexscreener browser-direct disabled: CORS, use /api/markets proxy*/
    try{(await dexscreener()).forEach(add);}catch(e){console.warn('Auron: DexScreener unavailable -',e.message);}
  }
  const arr=[...map.values()];
  if(arr.length>=6){window.AURON.tokens=arr;window.AURON.live=true;window.AURON.error=false;
    try{arr.forEach(t=>{if(t&&(+t.price||0)>0&&(+t.vol||0)>0&&window.AURON.recordPrice)window.AURON.recordPrice(t.address||t.id,+t.price);});}catch(e){}
    saveCache(arr);mergeMigrated(arr);
    enrichBorn(arr).then(()=>{saveCache(arr);mergeMigrated(arr);}).catch(()=>{});
    return arr;}
  /* #3 last-good cache (localStorage) so the UI never goes empty */
  window.AURON.live=false;
  if(window.AURON.tokens&&window.AURON.tokens.length){window.AURON.error=false;window.AURON.stale=true;return window.AURON.tokens;}
  window.AURON.error=true;
  if(!window.AURON.tokens||!window.AURON.tokens.length){const c=loadCache();if(c.length){window.AURON.tokens=c;window.AURON.error=false;window.AURON.stale=true;}}
  return window.AURON.tokens;
}
window.AURON={tokens:loadCache(),live:false,get:function(id){id=String(id||'');const idl=id.toLowerCase();const u=(window.AURON&&window.AURON.userTokens)?window.AURON.userTokens():[];const inU=u.find(t=>t.id===id||String(t.address).toLowerCase()===idl)||u.find(t=>t.symbol.toLowerCase()===idl);if(inU)return inU;return this.tokens.find(t=>t.id===id)||this.tokens.find(t=>t.symbol.toLowerCase()===idl)||this.tokens[0];}};
window.AURON.migratedHistory=function(){return mergeMigrated([]);};

/* ===== REAL price history (from on-chain prices that were actually read) =====
   Used for the sparkline & HONEST change percentages -- not fabricated data.
   Stored per-device; every price read from the contract is recorded here. */
const PHIST_KEY='auron-price-hist-v1';
function _phLoad(){try{const j=JSON.parse(LS.getItem(PHIST_KEY)||'{}');return (j&&typeof j==='object')?j:{};}catch(e){return {};}}
function _phSave(o){try{LS.setItem(PHIST_KEY,JSON.stringify(o));}catch(e){}}
window.AURON.recordPrice=function(addr,priceUsd){addr=String(addr||'').toLowerCase();priceUsd=+priceUsd||0;if(!addr||!(priceUsd>0))return;const store=_phLoad();let arr=store[addr]||[];const now=Date.now();const last=arr[arr.length-1];if(!last||(now-(+last.t||0)>120000)||(Math.abs(priceUsd-(+last.p||0))/(((+last.p)||priceUsd))>0.005)){arr.push({t:now,p:priceUsd});}const cut=now-7*864e5;arr=arr.filter(x=>(+x.t||0)>=cut);if(arr.length>240)arr=arr.slice(arr.length-240);store[addr]=arr;Object.keys(store).forEach(k=>{if(!store[k]||!store[k].length)delete store[k];});_phSave(store);};
window.AURON.priceHistory=function(addr,sinceMs){addr=String(addr||'').toLowerCase();if(!addr)return [];let arr=(_phLoad()[addr])||[];if(sinceMs){const c=Date.now()-sinceMs;arr=arr.filter(x=>(+x.t||0)>=c);}return arr;};
window.AURON.changePct=function(addr,windowMs){const arr=window.AURON.priceHistory(addr);if(arr.length<2)return null;const cut=Date.now()-(windowMs||864e5);let base=null;for(let i=0;i<arr.length;i++){if((+arr[i].t||0)<=cut)base=arr[i];else break;}if(!base)base=arr[0];const first=+base.p||0,last=+arr[arr.length-1].p||0;if(!(first>0))return null;return (last-first)/first*100;};

/* ===== Auron user-created tokens =====
   Supabase V20 is the discovery/index source. localStorage is only a bounded cache
   and migration fallback; blockchain state remains authoritative. */
const USER_KEY='auron-user-tokens-v1';
const COLLECTION_KEY='auron-collections-v1';
function loadUserRaw(){try{const a=JSON.parse(LS.getItem(USER_KEY)||'[]');return Array.isArray(a)?a:[];}catch(e){return [];}}
function saveUserRaw(a){try{LS.setItem(USER_KEY,JSON.stringify((a||[]).slice(0,60)));}catch(e){}}
/* ROBINHOOD (2026-07-14): aggregate REAL local trade records per token so the board
   reflects actual activity (TXNS / 24H VOL / TRADERS / 1H / 24H / live price). */
var _serverTrades=[]; var _serverTradesAt=0;
function _refreshServerTrades(){
  if(Date.now()-_serverTradesAt<15000)return Promise.resolve(_serverTrades);
  _serverTradesAt=Date.now();
  return fetch('/api/trades?limit=1000',{headers:{'Accept':'application/json'}})
    .then(function(r){return r.ok?r.json():null;})
    .then(function(j){if(j&&j.ok&&Array.isArray(j.items)){_serverTrades=j.items.map(function(t){return {wallet:String(t.wallet_address||'').toLowerCase(),addr:String(t.token_address||'').toLowerCase(),side:t.side,eth:+t.eth_amount||0,tokens:+t.token_amount||0,px:+t.price_usd||0,ts:+new Date(t.created_at)||0,hash:t.tx_hash};});try{window.dispatchEvent(new Event('auron-tokens-changed'));}catch(e){}}return _serverTrades;})
    .catch(function(){return _serverTrades;});
}
var _tsCache={at:0,map:{}};
function _tradeStatsAll(){
  if(Date.now()-_tsCache.at<15000)return _tsCache.map;
  var map={};
  try{
    var localArr=[];try{localArr=JSON.parse(LS.getItem('auron-trades-v1')||'[]')||[];}catch(_e){localArr=[];}
    // Merge shared server trades (all users) with this browser's local trades, deduped by tx hash.
    var seen={},arr=[];
    _serverTrades.concat(localArr).forEach(function(t){var h=String(t.hash||'').toLowerCase();if(h&&seen[h])return;if(h)seen[h]=1;arr.push(t);});
    var now=Date.now(),eu=(window.AuronEthUsd&&+window.AuronEthUsd())||1777;
    arr.forEach(function(t){
      var a=String(t.addr||'').toLowerCase();if(!/^0x[0-9a-f]{40}$/.test(a))return;
      var m=map[a]=map[a]||{txns:0,vol:0,traders:{},lastPx:0,lastTs:0,px1h:0,px24h:0};
      var ts=+t.ts||0,age=now-ts;
      var px=(+t.eth>0&&+t.tokens>0)?(+t.eth/+t.tokens*eu):(+t.px||0);
      m.txns++;if(t.wallet)m.traders[String(t.wallet).toLowerCase()]=1;
      if(age<=864e5)m.vol+=(+t.eth||0)*eu;
      if(ts>m.lastTs){m.lastTs=ts;m.lastPx=px;}
      if(age>=36e5&&(!m.px1hTs||ts>m.px1hTs)){m.px1h=px;m.px1hTs=ts;}
      if(age>=864e5&&(!m.px24hTs||ts>m.px24hTs)){m.px24h=px;m.px24hTs=ts;}
    });
  }catch(e){}
  _tsCache={at:Date.now(),map:map};
  return map;
}
function finalizeUser(raw){const f=finalize(Object.assign({},raw));f.auron=true;f.born='auron';f.bornChecked=true;f.isUser=true;f.official=raw.official===true;f.verified=raw.official===true;f.createdMs=+raw.createdMs||f.ageMs;f.supply=raw.supply||null;f.routerFeeBps=(raw.routerFeeBps!=null&&isFinite(+raw.routerFeeBps))?+raw.routerFeeBps:null;f.creatorFeeBps=(raw.creatorFeeBps!=null&&isFinite(+raw.creatorFeeBps))?+raw.creatorFeeBps:f.routerFeeBps;f.socials=raw.socials||{};f.devBuyEth=+raw.devBuyEth||0;f.chainId=raw.chainId||null;f.txHash=raw.txHash||null;f.onchain=raw.onchain===true;f.vaultAddress=raw.vaultAddress||null;f.vestingAddress=raw.vestingAddress||null;f.airdropAddress=raw.airdropAddress||null;f.governanceBurnAddress=raw.governanceBurnAddress||null;f.auronhood=raw.auronhood===true;f.version=raw.version||null;f.launchStage=raw.launchStage||null;f.auronhoodProjectId=raw.auronhoodProjectId||null;f.auronhoodSalt=raw.auronhoodSalt||null;f.auronhoodVariant=raw.auronhoodVariant||null;f.testnetTokenAddress=raw.testnetTokenAddress||null;f.testnetStartedAt=raw.testnetStartedAt||null;f.testnetEndsAt=raw.testnetEndsAt||null;f.mainnetTokenAddress=raw.mainnetTokenAddress||null;f.mainnetLaunchedAt=raw.mainnetLaunchedAt||null;f.mainnetTxHash=raw.mainnetTxHash||null;f.origin=raw.origin||null;f.allocationPlan=raw.allocationPlan||null;f.airdropSchedule=raw.airdropSchedule||null;f.vaultPlan=raw.vaultPlan||null;f.liquidityPlan=raw.liquidityPlan||null;f.vaultBps=raw.vaultBps!=null?+raw.vaultBps:null;f.vestingBps=raw.vestingBps!=null?+raw.vestingBps:null;f.airdropBps=raw.airdropBps!=null?+raw.airdropBps:null;f.burnPoolBps=raw.burnPoolBps!=null?+raw.burnPoolBps:null;f.liquidityBps=raw.liquidityBps!=null?+raw.liquidityBps:null;f.tradingActive=raw.tradingActive===true;f.liquidityActive=raw.liquidityActive===true;f.liquidityPool=raw.liquidityPool||null;f.liquidityTxHash=raw.liquidityTxHash||null;f.startMcap=(raw.startMcap!=null&&isFinite(+raw.startMcap))?+raw.startMcap:null;f.liveStatsAt=(raw.liveStatsAt!=null&&isFinite(+raw.liveStatsAt))?+raw.liveStatsAt:null;f.statsSource=raw.statsSource||null;f.fairStock=raw.fairStock===true;f.pairSymbol=raw.pairSymbol||null;f.pairAddress=raw.pairAddress||null;
  if(f.auronhood&&(!f.startMcap||!(f.startMcap>0)))f.startMcap=5000; /* Mainnet launch FDV is fixed at USD $5K. */
  if(f.fairStock&&(!f.startMcap||!(f.startMcap>0)))f.startMcap=5000; /* FAIR STOCK: same $5K start FDV as Create Token */
  if((f.auronhood||f.fairStock)&&f.startMcap>0){const sup=+String(f.supply||'1000000000').replace(/,/g,'')||1000000000;if(!f.liveStatsAt){f.price=f.startMcap/sup;f.liq=f.fairStock?f.startMcap*.6:0;}f.mc=(+f.price>0)?(+f.price*sup):f.startMcap;}
  // apply REAL local trade activity (overrides static zeros)
  try{
    var _st=_tradeStatsAll()[String(f.address||'').toLowerCase()];
    if(_st&&_st.txns>0){
      f.txns=_st.txns;f.vol=_st.vol;f.traders=Object.keys(_st.traders).length;
      var supN=+String(f.supply||'1000000000').replace(/,/g,'')||1000000000;
      if(_st.lastPx>0){f.price=_st.lastPx;f.mc=_st.lastPx*supN;}
      if(_st.px1h>0&&_st.lastPx>0)f.h1=((_st.lastPx-_st.px1h)/_st.px1h)*100;
      if(_st.px24h>0&&_st.lastPx>0)f.h24=f.change=((_st.lastPx-_st.px24h)/_st.px24h)*100;
    }
  }catch(e){}
  return f;}
function loadCollectionsRaw(){try{const a=JSON.parse(LS.getItem(COLLECTION_KEY)||'[]');return Array.isArray(a)?a:[];}catch(e){return [];}}
function _feeNum(v){if(v==null||v==='')return null;if(typeof v==='string')v=v.replace('%','').trim();const n=parseFloat(v);return isFinite(n)?n:null;}
function pickCreatorFeeBps(token,collection){
  token=token||{};collection=collection||{};
  const bpsKeys=['creatorFeeBps','routerFeeBps','feeBps','tradingFeeBps','royaltyBps'];
  for(const src of [token,collection]){for(const k of bpsKeys){const n=_feeNum(src[k]);if(n!=null)return Math.max(0,Math.round(n));}}
  const pctKeys=['fee','creatorFee','creatorFeePercent','creatorFeePct','baseFee','tradingFee','royalty','roy'];
  for(const src of [token,collection]){for(const k of pctKeys){const n=_feeNum(src[k]);if(n!=null)return Math.max(0,Math.round(n*100));}}
  return null;
}
function bondingAddr(c,t){
  const a=String(c.graduatedToken||t.address||t.tokenAddress||c.tokenAddress||'').toLowerCase();
  if(/^0x[0-9a-f]{40}$/.test(a))return a;
  const seed=String(c.slug||c.name||t.symbol||Date.now());
  let h=hashStr('bonding-'+seed).toString(16);
  while(h.length<40)h+=hashStr(h+seed).toString(16);
  return '0x'+h.slice(0,37)+'b0d';
}
function collectionBondingRaw(c){
  if(!c||c.mode==='B')return null;
  const graduatedAddress=String(c.graduatedToken||'').toLowerCase();
  if(
    c.graduated!==true||
    !/^0x[0-9a-f]{40}$/.test(graduatedAddress)||
    graduatedAddress==='0x0000000000000000000000000000000000000000'
  )return null;
  const t=(c.token&&typeof c.token==='object')?c.token:{};
  const created=+c.createdAt||+c.created||+c.ts||Date.now();
  const sym=String(t.symbol||c.symbol||String(c.slug||c.name||'BOND').replace(/[^a-z0-9]/gi,'').slice(0,8)||'BOND').toUpperCase();
  const name=t.name||c.tokenName||((c.name||'Bonding')+' Token');
  const creatorFeeBps=pickCreatorFeeBps(t,c);
  return {
    address:bondingAddr(c,t),name:name,symbol:sym,image:t.image||c.logo||c.art||c.thumb||c.banner||null,
    description:t.desc||c.desc||null,supply:t.supply||'1000000000',routerFeeBps:creatorFeeBps,creatorFeeBps:creatorFeeBps,
    devBuyEth:+t.devbuy||0,socials:t.socials||{},official:!!c.official,creator:c.creator||c.owner||null,
    startMcap:+(t.mcap||0)||5000,price:(+(t.mcap||0)>0&&(+t.supply||1000000000)>0)?(+(t.mcap||0)/(+t.supply||1000000000)):(+t.price||0),mc:+(t.mcap||0)||5000,vol:+c.vol1d||0,liq:+c.liq||0,h1:0,h6:0,h24:+c.chg1d||0,
    txns:+c.minted||0,traders:+c.owners||0,holders:+c.owners||0,
    createdMs:created,ageMs:created,chainId:c.chainId||4663,txHash:c.graduationTx||c.txHash||null,
    onchain:!!(c.graduated||c.contract),contract:c.contract||null,collectionSlug:c.slug||'',collectionName:c.name||'',
    bonding:true,graduated:c.graduated===true,vaultAddress:c.vaultAddress||null,vestingAddress:c.vestingAddress||null,
    airdropAddress:c.airdropAddress||c.airdrop||null,governanceBurnAddress:c.governanceBurnAddress||null,
    allocationPlan:c.allocationPlan||null,airdropSchedule:c.airdropSchedule||null,vaultPlan:c.vaultPlan||null,liquidityPlan:c.liquidityPlan||null,tradingActive:c.tradingActive===true,liquidityActive:c.liquidityActive===true,liquidityPool:c.liquidityPool||null
  };
}
function finalizeBonding(raw){const f=finalizeUser(raw);f.bonding=true;f.graduated=raw.graduated===true;f.collectionSlug=raw.collectionSlug||'';f.collectionName=raw.collectionName||'';f.contract=raw.contract||null;return f;}
function newUserAddr(sym){let h=hashStr((sym||'')+'-'+Date.now()+'-'+Math.random()).toString(16);while(h.length<40)h+=hashStr(h).toString(16);return '0x'+h.slice(0,37)+'ace';}
let GLOBAL_USER_TOKENS=[];
window.AURON.userTokens=function(){
  const byAddr=new Map();
  GLOBAL_USER_TOKENS.forEach(t=>{const a=String((t&&t.address)||'').toLowerCase();if(a)byAddr.set(a,t);});
  loadUserRaw().forEach(t=>{const a=String((t&&t.address)||'').toLowerCase();if(a)byAddr.set(a,t);}); /* local wins: device's latest edit */
  return [...byAddr.values()].sort((a,b)=>(+b.createdMs||0)-(+a.createdMs||0)).map(finalizeUser);
};
window.AURON.bondingTokens=function(){
  const byAddr=new Map();
  loadCollectionsRaw().map(collectionBondingRaw).filter(Boolean).forEach(t=>{const a=String((t&&t.address)||'').toLowerCase();if(a)byAddr.set(a,t);});
  return [...byAddr.values()].sort((a,b)=>(+b.createdMs||0)-(+a.createdMs||0)).map(finalizeBonding);
};
window.AURON.launchpadTokens=function(){
  const u=window.AURON.userTokens?window.AURON.userTokens():[];
  const b=window.AURON.bondingTokens?window.AURON.bondingTokens():[];
  const byAddr=new Map();
  u.concat(b).forEach(t=>{const a=String((t&&t.address)||'').toLowerCase();if(a&&!byAddr.has(a))byAddr.set(a,t);});
  const list=[...byAddr.values()].sort((a,b)=>(+b.createdMs||0)-(+a.createdMs||0));
  return list;
};
window.AURON.launchpadPool=function(){return window.AURON.launchpadTokens();};
const _auronGet=window.AURON.get.bind(window.AURON);
window.AURON.get=function(id){id=String(id||'');const idl=id.toLowerCase();const lp=(window.AURON.launchpadTokens?window.AURON.launchpadTokens():[]);const inLp=lp.find(t=>t.id===id||String(t.address).toLowerCase()===idl)||lp.find(t=>String(t.symbol||'').toLowerCase()===idl);return inLp||_auronGet(id);};
window.AURON.addUserToken=function(obj){obj=obj||{};const raw={
  address:(obj.address||newUserAddr(obj.symbol)).toLowerCase(),
  name:obj.name||'Untitled',symbol:(obj.symbol||'?').toUpperCase(),image:obj.image||null,
  description:obj.description||null,supply:obj.supply||null,routerFeeBps:(obj.routerFeeBps!=null&&isFinite(+obj.routerFeeBps))?+obj.routerFeeBps:150,creatorFeeBps:(obj.creatorFeeBps!=null&&isFinite(+obj.creatorFeeBps))?+obj.creatorFeeBps:((obj.routerFeeBps!=null&&isFinite(+obj.routerFeeBps))?+obj.routerFeeBps:150),
  devBuyEth:+obj.devBuyEth||0,socials:obj.socials||{},official:(obj.official===true&&!!(window.isDevWallet&&window.isDevWallet())),creator:obj.creator||null,
  price:+obj.price||0,mc:+obj.mc||0,vol:0,liq:+obj.liq||0,startMcap:(obj.startMcap!=null&&isFinite(+obj.startMcap))?+obj.startMcap:null,h1:0,h6:0,h24:0,
  txns:0,traders:1,holders:1,createdMs:Date.now(),ageMs:Date.now(),
  chainId:obj.chainId||null,txHash:obj.txHash||null,onchain:obj.onchain===true,
  vaultAddress:obj.vaultAddress||null,vestingAddress:obj.vestingAddress||null,
  airdropAddress:obj.airdropAddress||null,governanceBurnAddress:obj.governanceBurnAddress||null,
  auronhood:obj.auronhood===true,version:obj.version||null,launchStage:obj.launchStage||null,auronhoodProjectId:obj.auronhoodProjectId||null,
  auronhoodSalt:obj.auronhoodSalt||null,auronhoodVariant:obj.auronhoodVariant||null,testnetTokenAddress:obj.testnetTokenAddress||null,
  testnetStartedAt:obj.testnetStartedAt||null,testnetEndsAt:obj.testnetEndsAt||null,mainnetTokenAddress:obj.mainnetTokenAddress||null,
  mainnetLaunchedAt:obj.mainnetLaunchedAt||null,mainnetTxHash:obj.mainnetTxHash||null,origin:obj.origin||null,
  allocationPlan:obj.allocationPlan||null,airdropSchedule:obj.airdropSchedule||null,vaultPlan:obj.vaultPlan||null,liquidityPlan:obj.liquidityPlan||null,vaultBps:obj.vaultBps!=null?+obj.vaultBps:null,vestingBps:obj.vestingBps!=null?+obj.vestingBps:null,airdropBps:obj.airdropBps!=null?+obj.airdropBps:null,burnPoolBps:obj.burnPoolBps!=null?+obj.burnPoolBps:null,liquidityBps:obj.liquidityBps!=null?+obj.liquidityBps:null,
  tradingActive:obj.tradingActive===true,liquidityActive:obj.liquidityActive===true,liquidityPool:obj.liquidityPool||null,liquidityTxHash:obj.liquidityTxHash||null,
  fairStock:obj.fairStock===true,pairSymbol:obj.pairSymbol||null,pairAddress:obj.pairAddress||null};
  const arr=loadUserRaw();arr.unshift(raw);saveUserRaw(arr);
  try{window.dispatchEvent(new Event('auron-tokens-changed'));}catch(e){}
  return finalizeUser(raw);};
window.AURON.updateUserToken=function(addr,patch){addr=String(addr||'').toLowerCase();patch=patch||{};const arr=loadUserRaw();let changed=false;for(let i=0;i<arr.length;i++){const a=String(arr[i].address||'').toLowerCase();if(a===addr||String(arr[i].testnetTokenAddress||'').toLowerCase()===addr||String(arr[i].mainnetTokenAddress||'').toLowerCase()===addr){arr[i]=Object.assign({},arr[i],patch);changed=true;}}
  if(changed){saveUserRaw(arr);try{window.dispatchEvent(new Event('auron-tokens-changed'));}catch(e){}}
  return changed;};
window.AURON.removeUserToken=function(addr){addr=String(addr||'').toLowerCase();saveUserRaw(loadUserRaw().filter(t=>String(t.address||'').toLowerCase()!==addr));try{window.dispatchEvent(new Event('auron-tokens-changed'));}catch(e){}};
/* auronPool = Auron launchpad tokens (Create Token + Bonding) then any live Robinhood token flagged auron */
window.AURON.auronPool=function(){const u=window.AURON.launchpadTokens?window.AURON.launchpadTokens():window.AURON.userTokens();const seen=new Set(u.map(t=>String(t.address).toLowerCase()));const live=(window.AURON.tokens||[]).filter(t=>t&&t.auron&&!seen.has(String(t.address).toLowerCase()));return u.concat(live);};

/* ===== GMGN (migrated / new tokens) via local Node proxy =====
   GMGN is Cloudflare-protected + backend-only, so the browser calls our own
   /api/gmgn/* proxy (served by server.js). If the proxy is absent (static
   hosting) or GMGN is unreachable, these return [] and the UI falls back to
   live Robinhood registry data — so columns are never empty. */
window.AURON.gmgn={migrated:[],newish:[],ready:false};
function normGmgn(x){
  if(!x||typeof x!=='object')return null;
  const addr=String(x.address||x.token_address||x.contract_address||x.contract||x.ca||x.mint||'').toLowerCase();
  const sym=String(x.symbol||x.ticker||x.token_symbol||'').toUpperCase();
  if(!addr&&!sym)return null;
  let created=x.created_timestamp||x.created_at||x.creation_timestamp||x.open_timestamp||x.pool_creation_timestamp;
  let ageMs=Date.now();
  if(created!=null){const n=+created;if(!isNaN(n)&&n>0)ageMs=n<1e12?n*1000:n;else{const p=Date.parse(created);if(!isNaN(p))ageMs=p;}}
  return finalize({
    address:addr||('0x'+hashStr(sym).toString(16)),
    name:x.name||x.token_name||sym||'Token',symbol:sym||'?',
    image:x.image||x.logo||x.logo_url||x.image_url||x.token_logo||null,
    price:+(x.price||x.price_usd||x.usd_price||0),
    mc:+(x.market_cap||x.marketcap||x.market_cap_usd||x.mc||x.fdv||x.usd_market_cap||0),
    vol:+(x.volume||x.volume_24h||x.volume_usd||x.v24h||x.vol||0),
    liq:+(x.liquidity||x.liquidity_usd||x.liq||0),
    h1:+(x.price_change_percent1h||x.price_change_1h||x.change_1h||x.h1||0),
    h6:+(x.price_change_percent6h||x.price_change_6h||x.change_6h||x.h6||0),
    h24:+(x.price_change_percent24h||x.price_change_24h||x.change_24h||x.h24||0),
    ageMs:ageMs,txns:+(x.swaps||x.swaps_24h||x.txns||0),traders:+(x.traders||x.holder_count||x.holders||0),
    born:x.born||x.launchpad||x.dex||null,migrated:true
  });
}
async function fetchGmgn(kind){
  try{
    const r=await fetch('/api/gmgn/'+kind,{headers:{'Accept':'application/json'}});
    if(!r.ok)return [];
    const j=await r.json();
    if(!j||j.ok===false)return [];
    let list=Array.isArray(j)?j:((j.data&&(j.data.list||j.data.tokens||j.data.rank||j.data.pairs))||j.tokens||j.list||j.rank||[]);
    if(!Array.isArray(list))return [];
    const out=[];const seen=new Set();
    for(const it of list){const t=normGmgn(it&&it.token?it.token:it);if(t&&t.address&&!seen.has(t.address)){seen.add(t.address);out.push(t);}}
    return out;
  }catch(e){return [];}
}
async function loadGmgn(){
  window.AURON.gmgn.migrated=[];
  window.AURON.gmgn.newish=[];
  window.AURON.gmgn.ready=true;return window.AURON.gmgn;
}
window.AURON.loadGmgn=loadGmgn;
/* ===== Global data (Supabase via /api/store): tokens & collections readable by all users/devices ===== */
var _tokensInflight=null;
window.AURON.loadGlobalTokens=function(){
  // coalesce: concurrent callers (page init + 30s tick + route change) share one request
  if(_tokensInflight)return _tokensInflight;
  _tokensInflight=(async function(){
  try{
    let items=[];
    const v20=await fetch('/api/v20/tokens',{headers:{'Accept':'application/json'}}).then(r=>r.ok?r.json():null).catch(()=>null);
    if(v20&&v20.ok&&Array.isArray(v20.items)){
      items=v20.items.map(x=>{
        const md=x.metadata||{};
        const isFS=x.source==='stock_launchpad'||md.fairStock===true;
        if(isFS){
          /* FAIR STOCK coin: same 60/5/10/25 V20 vault allocation, stock-quoted locked LP. */
          return {
            address:x.token_address,name:x.name,symbol:x.symbol,image:x.image_url,description:x.description,
            creator:x.creator_address,creatorFeeBps:0,routerFeeBps:0,chainId:x.chain_id||4663,txHash:x.launch_tx_hash,
            onchain:true,auronhood:false,origin:'stock-launchpad',createdMs:Date.parse(x.created_at)||Date.now(),
            fairStock:true,pairSymbol:md.pairSymbol||null,pairAddress:md.pairAddress||null,
            liquidityActive:x.liquidity_status==='active',tradingActive:x.trading_status==='active',
            liquidityAddress:x.liquidity_vault,airdropAddress:x.airdrop_vault,governanceBurnAddress:x.burn_vault,vestingAddress:x.vesting_vault,
            liquidityBps:6000,airdropBps:500,burnPoolBps:2500,vestingBps:1000,vaultBps:3000,
            supply:'1000000000',startMcap:5000,metadata:md
          };
        }
        return {
        address:x.token_address,name:x.name,symbol:x.symbol,image:x.image_url,description:x.description,
        creator:x.creator_address,creatorFeeBps:x.hook_fee_bps,chainId:x.chain_id||4663,txHash:x.launch_tx_hash,
        onchain:true,auronhood:true,version:'V20',origin:x.source||'launchpad',createdMs:Date.parse(x.created_at)||Date.now(),
        liquidityActive:x.liquidity_status==='active',tradingActive:x.trading_status==='active',
        liquidityAddress:x.liquidity_vault,airdropAddress:x.airdrop_vault,governanceBurnAddress:x.burn_vault,vestingAddress:x.vesting_vault,
        liquidityBps:6000,airdropBps:x.source==='nft_bonding'?1000:500,burnPoolBps:x.source==='nft_bonding'?2000:2500,vestingBps:1000,
        supply:'1000000000',startMcap:5000,metadata:x.metadata||{}
        };
      }).filter(x=>x.address);
    }else{
      const legacy=await fetch('/api/store/token',{headers:{'Accept':'application/json'}}).then(r=>r.ok?r.json():null).catch(()=>null);
      if(legacy&&legacy.ok&&Array.isArray(legacy.items))items=legacy.items.filter(x=>x&&x.address);
    }
    GLOBAL_USER_TOKENS=items;
    try{window.dispatchEvent(new Event('auron-tokens-changed'));}catch(e){}
  }catch(e){}
  finally{_tokensInflight=null;}
  })();
  return _tokensInflight;
};
const COLL_KEY='auron-collections-v1';
function loadCollRaw(){try{const a=JSON.parse(LS.getItem(COLL_KEY)||'[]');return Array.isArray(a)?a:[];}catch(e){return [];}}
window.AURON.saveCollection=function(c){return c||null;};
window.AURON.saveCollections=function(list){try{(list||[]).forEach(c=>window.AURON.saveCollection(c));}catch(e){}};
window.AURON.loadGlobalCollections=async function(){
  try{
    const r=await fetch('/api/v20/collections',{headers:{'Accept':'application/json'},cache:'no-store'});
    if(!r.ok)return;
    const j=await r.json();
    if(!(j&&j.ok&&Array.isArray(j.items)))return;
    try{LS.setItem('auron-collections-v20-cache',JSON.stringify(j.items.slice(0,1000)));}catch(e){}
    try{window.dispatchEvent(new CustomEvent('auron:collections-updated'));}catch(e){}
  }catch(e){}
};
// ROBINHOOD FIX (2026-07-13): AURON.ready used to resolve before the server token list
// (/api/v20/tokens) finished loading, so pages like token.html rendered "Token not found"
// for tokens that only exist server-side. Make ready wait for the first global-token load,
// capped at 4s so a slow/down API can never block first paint.
var _globalTokensFirstLoad;
try{_globalTokensFirstLoad=window.AURON.loadGlobalTokens();}catch(e){_globalTokensFirstLoad=Promise.resolve();}
window.AURON.ready=loadTokens().then(function(){
  return Promise.race([Promise.resolve(_globalTokensFirstLoad).catch(function(){}),new Promise(function(r){setTimeout(r,4000);})]);
});
window.AURON.refresh=loadTokens;
try{window.AURON.loadGlobalCollections();}catch(e){}
})();
