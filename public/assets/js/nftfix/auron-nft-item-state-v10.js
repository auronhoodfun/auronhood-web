(function(){
  'use strict';
  if(window.__AURON_NFT_ITEM_STATE_V10__) return;
  window.__AURON_NFT_ITEM_STATE_V10__ = true;

  const COLL_KEY='auron-collections-v1';
    const STATE_KEY='auron-nft-item-state-v10';
  const PATCH='[Auron NFT Item-State V10]';
  const $=id=>document.getElementById(id);
  const qa=(s,r=document)=>Array.from(r.querySelectorAll(s));
  const lc=v=>String(v||'').toLowerCase();
  const short=a=>{a=String(a||'');return /^0x/i.test(a)&&a.length>12?a.slice(0,6)+'…'+a.slice(-4):(a||'—');};
  const money=v=>{v=Number(v||0);return isFinite(v)&&v>0?v.toFixed(6).replace(/0+$/,'').replace(/\.$/,'')+' ETH':'—';};
  const load=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k)||'');return v==null?d:v;}catch(_){return d;}};
  const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch(_){}};
  const me=()=>{try{return lc((window.AuronWallet&&window.AuronWallet().address)||'');}catch(_){return '';}};
  const mine=(a)=>!!me() && lc(a)===me();
  const cols=()=>{const a=load(COLL_KEY,[]);return Array.isArray(a)?a:[];};
  const saveCols=a=>{save(COLL_KEY,a);try{window.AURON&&AURON.saveCollections&&AURON.saveCollections(a);}catch(_){}};
  /* Legacy lazy order caches are intentionally not used as source of truth in V20. */
  const chainId=()=>String((window.AURON_CFG&&window.AURON_CFG.chainId)||4663);
  const listingKey=(collection,tid,seller)=>[chainId(),lc(collection),String(tid||1),lc(seller||'')].join(':');
  const itemKey=(c,tid,seller)=>listingKey(colKey(c),tid,seller||((window.AuronWallet&&window.AuronWallet().address)||(c&&c.owner)||(c&&c.creator)||(c&&c.by)||''));
  const colKey=c=>lc((c&&(/^0x/.test(String(c.contract||''))?c.contract:(c.contract||c.collection||c.address||c.slug||c.name)))||'');
  const findCollection=slug=>{
    try{window.AURON_REBUILD_COLLECTIONS&&window.AURON_REBUILD_COLLECTIONS();}catch(_){ }
    if(window.AURON_findCollection){const c=window.AURON_findCollection(slug);if(c)return c;}
    return cols().find(c=>c&&(c.slug===slug||lc(c.contract)===lc(slug)||lc(c.address)===lc(slug)))||null;
  };
  const rawCollection=slug=>cols().find(c=>c&&(c.slug===slug||lc(c.contract)===lc(slug)||lc(c.address)===lc(slug)))||null;
  const arrays=c=>['items','artItems','mintedItems','bondingItems'].filter(k=>Array.isArray(c&&c[k])).map(k=>c[k]);
  function artworkList(c){
    let out=[]; arrays(c).forEach(a=>{out=out.concat(a||[])});
    if(!out.length){const arts=c&&((Array.isArray(c.artworks)&&c.artworks)||(Array.isArray(c.artwork)&&c.artwork)||(Array.isArray(c.artImages)&&c.artImages)||[]); out=(arts||[]).map((img,i)=>({id:i+1,image:img,art:img,thumb:img}));}
    const seen={}; return out.filter((it,i)=>{const id=String(it.id??it.tokenId??(i+1)); if(seen[id])return false; seen[id]=1; return true;});
  }
  function tokenId(c,it,i){return String(it.tokenId??it.id??(i+1));}
  function rarity(c,it,i){
    const n=Math.max(1, Number(c.supply||c.maxSupply||artworkList(c).length||1));
    const rank=Number(it.rank||i+1)||i+1;
    let tier=(it.traits&&it.traits.Tier)||it.tier||it.rarityTier;
    if(!tier){const p=rank/n;tier=p<=.01?'Mythic':p<=.05?'Legendary':p<=.15?'Epic':p<=.40?'Rare':'Common';}
    const mult={Common:1,Rare:2,Epic:4,Legendary:8,Mythic:20}[tier]||1;
    return {tier,rank,mult};
  }
  function normalize(c,it,i){
    it=it||{}; const id=tokenId(c,it,i); const r=rarity(c,it,i);
    const img=it.imageUri||it.image||it.art||it.thumb||it.itemImage||c.itemImage||c.imageUri||c.art||c.coverImage||c.mysteryImage||c.logoImage||c.logo||c.bannerImage||c.banner||'';
    const owner=it.owner||c.owner||c.creator||c.by||'';
    return Object.assign({},it,{id,tokenId:id,name:it.name||((c.name||'NFT')+' #'+id),image:img,art:img,thumb:it.thumb||img,owner,standard:it.standard||c.standard||(c.mode==='A'?'ERC1155':'ERC721'),rank:r.rank,tier:r.tier,rewardMultiplier:r.mult,traits:Object.assign({},it.traits||{}, {Tier:r.tier,'Reward multiplier':r.mult+'x'})});
  }
  function findState(c,tid){
    const all=load(STATE_KEY,{}), prefix=[chainId(),colKey(c),String(tid||1)].join(':')+':';
    const meKey=itemKey(c,tid);
    if(all[meKey]) return all[meKey];
    const k=Object.keys(all).find(x=>x.indexOf(prefix)===0 && all[x] && all[x].listed===true);
    return k?all[k]:{};
  }
  function merged(c,it,i){
    it=normalize(c,it,i); const tid=tokenId(c,it,i); const st=findState(c,tid);
    const listed=st.listed===true;
    const price=listed?Number(st.price||0):0;
    return Object.assign({},it,{listed,price,listingId:st.listingId||'',owner:st.owner||it.owner||c.owner||c.creator||c.by||'',seller:st.seller||''});
  }
  function updateItem(c,tid,patch){
    const k=itemKey(c,tid,patch.seller||patch.owner); const s=load(STATE_KEY,{}); s[k]=Object.assign({},s[k]||{},patch); save(STATE_KEY,s);
    const a=cols(); a.forEach(col=>{if(!(col&&(col.slug===c.slug||lc(col.contract)===lc(c.contract))))return; ['items','artItems','mintedItems','bondingItems'].forEach(key=>{if(!Array.isArray(col[key]))return; col[key]=col[key].map((x,i)=>String(x.id??x.tokenId??(i+1))===String(tid)?Object.assign({},x,patch):x);});}); saveCols(a);
  }
  function stableHTML(el,html){
    if(!el) return false;
    if(el.dataset.auronV10Html===html) return false;
    el.dataset.auronV10Html=html; el.innerHTML=html; return true;
  }
  async function signList(c,it,price){
    const contract=c.contract||c.collection||c.address; const tid=it.tokenId||it.id; const standard=it.standard||c.standard||(c.mode==='A'?'ERC1155':'ERC721');
    if(!/^0x[0-9a-fA-F]{40}$/.test(String(contract||''))) throw new Error('Collection contract is unavailable.');
    if(!window.AuronNFTMarket||!AuronNFTMarket.list) throw new Error('Marketplace is not ready.');
    return AuronNFTMarket.list({collection:contract,tokenId:tid,standard,amount:1,priceEth:price});
  }
  async function cancelList(c,it){
    const contract=c.contract||c.collection||c.address; const tid=it.tokenId||it.id;
    if(!window.AuronNFTMarket) throw new Error('Marketplace is not ready.');
    const listing=await AuronNFTMarket.getListing(contract,tid);
    if(!listing) throw new Error('No active on-chain listing found.');
    return AuronNFTMarket.cancelListing(listing.id);
  }
  async function buyListed(c,it){
    const contract=c.contract||c.collection||c.address; const tid=it.tokenId||it.id;
    if(!window.AuronNFTMarket) throw new Error('Marketplace is not ready.');
    const listing=await AuronNFTMarket.getListing(contract,tid);
    if(!listing) throw new Error('No active on-chain listing found.');
    return AuronNFTMarket.buy(listing);
  }
  async function syncListing(c,it){
    const contract=c.contract||c.collection||c.address; const tid=it.tokenId||it.id;
    if(!window.AuronNFTMarket||!AuronNFTMarket.getListing||!/^0x[0-9a-fA-F]{40}$/.test(String(contract||''))) return;
    const listing=await AuronNFTMarket.getListing(contract,tid);
    updateItem(c,tid,{listed:!!listing,price:listing?Number(listing.priceEth||0):0,listingId:listing?String(listing.id):'',seller:listing?listing.seller:'',owner:listing?listing.seller:''});
  }
  function dialog(type,title,msg){ if(window.AuronDialog)return AuronDialog({type,title,message:msg}); alert((title?title+'\n':'')+(msg||'')); }

  function mountItem(){
    if(!/\/nft-item(\.html)?$/.test(location.pathname)) return;
    const q=new URLSearchParams(location.search), slug=q.get('c'), tid=String(q.get('i')||1); const C=findCollection(slug); if(!C) return;
    const item0=artworkList(C).map((it,i)=>normalize(C,it,i)).find(it=>String(it.tokenId||it.id)===tid)||artworkList(C).map((it,i)=>normalize(C,it,i))[0]; if(!item0)return;
    let it=merged(C,item0,Number(tid)-1); const owner=it.owner; const isMine=mine(owner); const listed=!!it.listed; const price=Number(it.price||0);
    const marketReady=!!(window.AuronNFTMarket&&AuronNFTMarket.ready&&AuronNFTMarket.ready());
    const ownerLine=document.getElementById('ndOwner'); if(ownerLine) ownerLine.innerHTML='Owned by <b>'+short(owner)+'</b> · Tier <b>'+it.tier+'</b> · Reward <b>'+it.rewardMultiplier+'x</b> · Rarity rank <b>#'+it.rank+'</b>';
    const traits=document.getElementById('ndTraits'); if(traits) stableHTML(traits, Object.keys(it.traits||{}).map(k=>'<div class="nd-trait"><span class="tk">'+k+'</span><span class="tv">'+it.traits[k]+'</span></div>').join(''));
    const host=document.getElementById('ndPrice'); if(!host)return;
    let html='<div class="auron-market-v10"><div class="auron-market-v10-head"><b>On-chain marketplace</b><span>Robinhood Chain</span></div>'+
      '<div class="auron-market-v10-grid"><div><span>Status</span><b>'+(listed?'Listed':'Not listed')+'</b></div><div><span>Owner</span><b>'+short(owner)+'</b></div><div><span>Standard</span><b>'+it.standard+'</b></div><div><span>Token ID</span><b>#'+it.tokenId+'</b></div></div>'+
      '<div class="auron-market-v10-price"><span>Current price</span><b>'+money(price)+'</b></div>';
    if(isMine && !listed && marketReady){html+='<div class="auron-market-v10-action"><label>List price</label><div class="auron-eth-input"><input id="v10ListPrice" inputmode="decimal" value="0.001"><span>ETH</span></div><button id="v10ListBtn" type="button">List for sale</button><p>This lists only NFT #'+it.tokenId+'. Other NFTs in this collection stay unchanged.</p></div>';}
    else if(isMine && !listed){html+='<div class="auron-market-v10-action muted"><label>Listing unavailable</label><p>The NFT marketplace is not live on Robinhood Chain yet.</p></div>';}
    else if(isMine && listed){html+='<div class="auron-market-v10-action"><label>Current listing</label><div class="auron-market-v10-big">'+money(price)+'</div><button id="v10CancelBtn" type="button">Cancel listing</button><p>Cancel removes this item listing only.</p></div>';}
    else if(!isMine && listed){html+='<div class="auron-market-v10-action"><label>Price</label><div class="auron-market-v10-big">'+money(price)+'</div><button id="v10BuyBtn" type="button">Buy Now</button></div>';}
    else {html+='<div class="auron-market-v10-action muted"><label>No active listing</label><p>This NFT is not listed for sale.</p></div>';}
    html+='<div id="v10MarketStatus" class="auron-market-v10-status"></div></div>';
    stableHTML(host,html);
    const st=document.getElementById('v10MarketStatus'); const status=(m,c)=>{if(st){st.className='auron-market-v10-status '+(c||'');st.textContent=m||'';}};
    const lb=document.getElementById('v10ListBtn'); if(lb)lb.onclick=async()=>{const v=Number((document.getElementById('v10ListPrice')||{}).value||0); if(!(v>0)){status('Enter a valid ETH price.','err');return;} try{status('Confirm approval/listing transaction in wallet…'); await signList(C,it,v); updateItem(C,it.tokenId,{listed:true,price:v,owner:me()||owner}); status('Listed. Refreshing item state…','ok'); await syncListing(C,it); mountItem();}catch(e){status((e&&e.message)||'Listing failed.','err');}};
    const cb=document.getElementById('v10CancelBtn'); if(cb)cb.onclick=async()=>{try{status('Confirm cancel transaction in wallet…'); await cancelList(C,it); updateItem(C,it.tokenId,{listed:false,price:0}); status('Listing cancelled.','ok'); await syncListing(C,it); mountItem();}catch(e){status((e&&e.message)||'Cancel failed.','err');}};
    const bb=document.getElementById('v10BuyBtn'); if(bb)bb.onclick=async()=>{try{status('Confirm on-chain purchase in wallet…'); await buyListed(C,it); updateItem(C,it.tokenId,{listed:false,price:0,owner:me(),seller:''}); await syncListing(C,it); mountItem();}catch(e){status((e&&e.message)||'Buy failed.','err');}};
    if(!host.dataset.v20ListingSync){host.dataset.v20ListingSync='1';syncListing(C,it).then(function(){setTimeout(function(){mountItem();},0);}).catch(function(){});}
  }

  function mountCollection(){
    if(!/\/collection(\.html)?$/.test(location.pathname)) return;
    const slug=new URLSearchParams(location.search).get('c'); const C=findCollection(slug); if(!C) return; const grid=document.getElementById('clGrid'); if(!grid)return;
    const items=artworkList(C).map((it,i)=>merged(C,it,i)); items.sort((a,b)=>(b.listed?1:0)-(a.listed?1:0)||Number(a.rank||a.id)-Number(b.rank||b.id));
    const html=items.map(it=>{const price=it.listed?money(it.price):'—'; const status=it.listed?'Buy Now':(it.minted?'View':'Mint'); return '<a class="nfc '+(it.listed?'is-listed':'')+'" href="/nft-item?c='+encodeURIComponent(C.slug)+'&i='+encodeURIComponent(it.tokenId)+'"><div class="nfc-img" style="background-image:url(\''+(it.thumb||it.image||'')+'\')"></div><div class="nfc-body"><div class="nfc-by">#'+it.tokenId+(it.listed?'<span class="listed-badge">Listed</span>':'')+'</div><div class="nfc-ttl">'+it.name+'</div><div class="nfc-foot"><div class="nfc-cell"><span class="lbl">Price</span><span class="val">'+price+'</span></div><div class="nfc-cell r"><span class="lbl">Status</span><span class="val">'+status+'</span></div></div>'+(it.listed?'<div class="nfc-action">Buy Now</div>':'')+'</div></a>';}).join('')||'<div class="col-empty">No items yet.</div>';
    stableHTML(grid,html);
    if(!grid.dataset.v20PerTokenSync && window.AuronNFTMarket&&AuronNFTMarket.getListing){
      grid.dataset.v20PerTokenSync='1';
      Promise.all(items.slice(0,80).map(x=>syncListing(C,x).catch(()=>null))).then(()=>{grid.dataset.v20PerTokenSynced='1'; mountCollection();}).catch(()=>{});
    }
    /* ROBINHOOD FIX (2026-07-14): this second "Creator Tools" toggle duplicated the one
       rendered by collection.html and only contained a removed bulk-listing stub. */
  }

  function boot(){try{mountCollection();mountItem();console.log(PATCH,'active');}catch(e){console.warn(PATCH,e);}}
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot,{once:true}); else boot();
  window.addEventListener('auron:nftmarket:ready',()=>{try{mountItem();}catch(_){ }},{once:true});
})();
