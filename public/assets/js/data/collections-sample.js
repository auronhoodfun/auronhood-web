/* Auron collections source.
   Local-test mode: every collection the user creates (bonding OR art) is
   normalized with safe defaults and made visible across the app — even before
   an on-chain contract exists — so creators can test the full flow locally.
   On-chain collections still work exactly the same (contract/txHash kept). */
(function(){
  var key='auron-collections-v1';
  var serverCacheKey='auron-collections-v20-cache';
  var cached=[];

  function num(v,d){v=+v;return isFinite(v)?v:(d||0);}
  function isOnchain(c){return !!(c&&c.chainId===4663&&/^0x[0-9a-fA-F]{40}$/.test(c.contract||'')&&c.txHash);}

  /* Build a normalized item grid so collection.html / nft-item.html never crash
     on missing fields. Art collections use their artItems; bonding collections
     have no per-item grid (mint flow), so items stays []. */
  function mkItems(c){
    var src=[];
    if(Array.isArray(c.items)&&c.items.length){
      src=c.items.slice();
    }else{
      if(Array.isArray(c.artItems))src=src.concat(c.artItems);
      if(Array.isArray(c.mintedItems))src=src.concat(c.mintedItems);
      if(Array.isArray(c.bondingItems))src=src.concat(c.bondingItems);
    }
    return src.map(function(it,idx){
      it=it||{};
      var price=num(it.price,0);
      var id=(c.mode==='B'&&it.tokenId!=null&&it.tokenId!=='')?it.tokenId:((it.id!=null&&it.id!=='')?it.id:(idx+1));
      // nft-item.html uses numeric URL ids, so numeric-looking ids stay numeric.
      if(/^\d+$/.test(String(id)))id=+id;
      return {
        id:id,
        name:it.name||((c.name||'Item')+' #'+(idx+1)),
        art:it.art||it.image||it.imageUri||it.thumb||c.itemImage||c.imageUri||c.art||c.coverImage||c.bannerImage||c.banner||c.logoImage||c.logo||'',
        thumb:it.thumbnailUrl||it.thumb||it.image_thumb_url||it.thumb_url||it.image||it.imageUri||it.art||c.thumb||c.itemImage||c.logoImage||c.logo||c.art||c.coverImage||c.bannerImage||c.banner||'',
        listed:(it.listed!=null)?!!it.listed:(price>0),
        price:price,
        rank:num(it.rank,idx+1),
        tier:it.tier||'Common',
        traits:(it.traits&&typeof it.traits==='object')?it.traits:{},
        last:it.last||'\u2014',
        owner:it.owner||c.owner||c.creator||c.by||'',
        tokenId:it.tokenId!=null?it.tokenId:1,
        standard:it.standard||c.standard||(c.mode==='B'?'ERC721':'ERC1155'),
        txHash:it.txHash||it.mintTx||'',
        mintedAt:num(it.mintedAt||it.createdAt||it.ts,0),
        bg:it.bg||'#0e0f13'
      };
    });
  }

  function normalize(c){
    if(!c||typeof c!=='object')return null;
    var supply=num(c.supply,0);
    var minted=num(c.minted,0);
    // floor / mint price: prefer explicit floorNum, else bonding mint price.
    var floorNum=(c.floorNum!=null)?num(c.floorNum,0):num(c.price,0);
    var floorTxt=c.floor||(floorNum>0?(floorNum+' ETH'):'Free');
    var items=mkItems(c);
    if(c.mode==='B'&&items.length){supply=items.length;minted=Math.max(minted,items.length);}
    var listed=items.filter(function(i){return i.listed;}).length;
    var royalty=c.royalty;
    if(royalty==null)royalty=(c.roy!=null?c.roy:0)+'%';
    else if(typeof royalty==='number')royalty=royalty+'%';
    var out={
      // identity
      slug:c.slug||'',name:c.name||'Untitled Collection',mode:(c.mode==='B'?'B':'A'),
      standard:c.standard||(c.mode==='B'?'ERC721':'ERC1155'),graduationStandard:c.graduationStandard||(c.mode==='B'?'':'Robinhood Token'),
      symbol:c.symbol||'',cat:c.cat||'PFPs',by:c.by||'you',owner:c.owner||c.creator||'',
      official:!!c.official,desc:c.desc||'',
      // media
      banner:c.bannerImage||c.banner||c.coverImage||c.art||c.logoImage||c.logo||'',logo:c.logoImage||c.logo||c.thumb||c.art||'',art:c.itemImage||c.imageUri||c.art||c.coverImage||c.logoImage||c.logo||'',mystery:c.mysteryImage||c.mystery||'',
      thumb:c.thumb||c.logoImage||c.logo||c.itemImage||c.art||c.coverImage||c.bannerImage||c.banner||'',
      // economics / stats (safe defaults so *.toLocaleString() never throws)
      supply:supply,minted:minted,
      floorNum:floorNum,floor:floorTxt,
      topOffer:c.topOffer||'\u2014',
      vol1d:num(c.vol1d,0),vol1dTxt:c.vol1dTxt||'\u2014',
      volAll:(c.volAll!=null?c.volAll:0),
      sales1d:num(c.sales1d,0),
      owners:num(c.owners,minted>0?1:0),
      royalty:royalty,
      chg1d:num(c.chg1d,0),chg7d:num(c.chg7d,0),
      // grid
      items:items,
      // timing
      createdAt:num(c.createdAt||c.created||c.ts,Date.now()),ts:num(c.ts||c.created||c.createdAt,Date.now()),
      // status
      paused:!!c.paused,graduated:c.graduated===true,
      onchain:isOnchain(c)
    };
    // Preserve every remaining field verbatim (token, contract, txHash, chainId,
    // maxPerWallet, duration, curve, revealMode, vault, lp, tiers, artItems, etc.)
    for(var k in c){if(!(k in out))out[k]=c[k];}
    return out;
  }

  function fromServer(row){
    row=row||{};
    var meta=(row.metadata&&typeof row.metadata==='object')?row.metadata:{};
    var serverItems=(Array.isArray(row.items)?row.items:[]).map(function(it,idx){
      var tokenId=it.token_id!=null?it.token_id:(it.tokenId!=null?it.tokenId:(idx+1));
      var image=it.image_url||it.imageUrl||it.image||it.art||'';
      var attrs=Array.isArray(it.attributes)?it.attributes.reduce(function(out,a){if(a&&a.trait_type!=null)out[a.trait_type]=a.value;return out;},{}):((it.attributes&&typeof it.attributes==='object')?it.attributes:{});
      return {
        id:tokenId,tokenId:tokenId,
        name:it.name||((row.name||'NFT')+' #'+tokenId),art:image,image:image,imageUri:image,thumb:it.thumbnail_url||it.thumbnailUrl||image,
        desc:it.description||'',traits:attrs,tier:it.rarity_tier||it.rarityTier||'Common',rank:Number(it.rarity_rank||it.rarityRank||idx+1),rewardMultiplier:Number(it.reward_multiplier||it.rewardMultiplier||1),
        owner:it.owner_address||it.ownerAddress||row.creator_address||'',standard:it.standard||row.standard||'ERC721',listed:false,price:0,txHash:it.mint_tx_hash||it.txHash||'',mintedAt:Date.parse(it.updated_at||'')||0
      };
    });
    return normalize({
      slug:meta.slug||String(row.collection_address||'').toLowerCase(),
      name:row.name||'Untitled Collection',symbol:row.symbol||'',desc:row.description||'',
      mode:row.collection_type==='art'?'B':'A',standard:row.standard||'ERC1155',
      owner:row.creator_address||'',creator:row.creator_address||'',contract:row.collection_address||'',
      chainId:Number(row.chain_id||4663),txHash:row.create_tx_hash||'',onchain:true,
      supply:row.collection_type==='art'?(serverItems.length||Number(row.supply||0)):Number(row.supply||0),price:Number(row.mint_price_wei||0)/1e18,
      maxSupply:Number(meta.maxSupply||row.supply||0),minted:row.collection_type==='art'?(serverItems.length||Number(row.supply||0)):Number(meta.totalSupply||0),
      logoImage:row.image_url||'',thumb:row.thumbnail_url||row.image_thumb_url||row.image_url||'',bannerImage:row.banner_url||'',coverImage:row.cover_url||'',bannerPos:meta.bannerPos||'center',logoPos:meta.logoPos||'center',
      metadataUrl:row.metadata_url||'',token:{fee:Number(row.hook_fee_bps||150)/100},
      items:(function(){
        var minted=row.collection_type==='art'?(serverItems.length||Number(row.supply||0)):Number(meta.totalSupply||0);
        var maxSupply=Number(meta.maxSupply||row.supply||0);
        var revealMode=meta.revealMode||'end';
        if(row.collection_type==='art'||revealMode==='now')return serverItems;
        if(revealMode==='afterMint')return serverItems.slice(0,minted);
        return minted>=maxSupply?serverItems:[];
      })(),
      artItems:serverItems,
      revealMode:meta.revealMode||'end',
      revealAfterMint:meta.revealAfterMint!==false,
      revealRightAfterMint:meta.revealRightAfterMint===true,
      graduated:row.graduation_status==='graduated',graduatedToken:row.graduated_token||'',
      createdAt:Date.parse(row.created_at||'')||Date.now(),source:'supabase',syncPending:false,
      epochs:meta.epochs||10,epochDays:meta.epochDays||10
    });
  }

  function readServerCache(){ return window.__AURON_REMOTE_COLLECTION_ROWS||[]; }

  // Rebuild the normalized list straight from localStorage. Called on load, on
  // every AURON_findCollection() lookup, and on SPA route changes so that
  // collection.html / nft-item.html always see the freshest data even without a
  // full page reload (SPA navigation does not re-run this src script).
  function build(){
    var remote=readServerCache().map(fromServer).filter(Boolean);
    var localRaw=[];try{localRaw=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(localRaw))localRaw=[];}catch(e){localRaw=[];}
    var local=localRaw.map(normalize).filter(Boolean);
    var merged=remote.slice();var positions={};
    function mergeId(c){return String((c&&c.contract)||(c&&c.slug)||'').toLowerCase();}
    merged.forEach(function(c,i){var id=mergeId(c);if(id)positions[id]=i;});
    local.forEach(function(localCollection){var id=mergeId(localCollection);if(id&&positions[id]!=null){var remoteCollection=merged[positions[id]]||{};merged[positions[id]]=normalize(Object.assign({},remoteCollection,localCollection));}else if(id){positions[id]=merged.length;merged.push(localCollection);}});
    // ROBINHOOD FIX (2026-07-14): drafts (created locally but not deployed on-chain yet)
    // must never appear in the public marketplace lists. They stay available to their
    // creator via AURON_DRAFT_COLLECTIONS (My Collections + direct detail links).
    var publicList=[],draftList=[];
    merged.forEach(function(c){((c&&(c.onchain||c.source==='supabase'))?publicList:draftList).push(c);});
    window.AURON_COLLECTIONS=publicList;
    window.AURON_DRAFT_COLLECTIONS=draftList;
    return publicList;
  }

  /* Instant paint: last known server rows are snapshotted per browser session, so
     navigation and reloads render collections (and their images) immediately while
     a single deduped refresh runs in the background. */
  var COLS_SNAP_KEY='auron-collections-snapshot-v1';
  var REFRESH_MIN_MS=30000;
  var _refreshing=null,_lastRefreshAt=0;
  try{
    var _snap=JSON.parse(sessionStorage.getItem(COLS_SNAP_KEY)||'null');
    if(_snap&&Array.isArray(_snap.items)&&!window.__AURON_REMOTE_COLLECTION_ROWS){window.__AURON_REMOTE_COLLECTION_ROWS=_snap.items;}
  }catch(_e){}
  function refreshFromServer(force){
    var now=Date.now();
    if(_refreshing)return _refreshing;
    if(!force&&now-_lastRefreshAt<REFRESH_MIN_MS)return Promise.resolve();
    _refreshing=(async function(){
      try{
        var r=await fetch('/api/v20/collections',{headers:{'Accept':'application/json'},cache:'no-store'});
        var j=await r.json();
        if(!r.ok||!j.ok||!Array.isArray(j.items))return;
        _lastRefreshAt=Date.now();
        window.__AURON_REMOTE_COLLECTION_ROWS=j.items.slice(0,1000);
        try{sessionStorage.setItem(COLS_SNAP_KEY,JSON.stringify({at:_lastRefreshAt,items:window.__AURON_REMOTE_COLLECTION_ROWS}));}catch(_e){}
        build();
        try{window.dispatchEvent(new CustomEvent('auron:collections-updated'));}catch(_e){}
      }catch(_e){}
      finally{_refreshing=null;}
    })();
    return _refreshing;
  }

  window.__AURON_NFT_LOCAL_TEST=false;
  window.AURON_REBUILD_COLLECTIONS=build;
  build();
  if(window.__AURON_REMOTE_COLLECTION_ROWS){try{window.dispatchEvent(new CustomEvent('auron:collections-updated'));}catch(_e){}}
  refreshFromServer(true);
  window.AURON_findCollection=function(slug){
    build(); // fresh read every lookup (SPA-safe)
    // detail lookups also see drafts so creators can open/resume their own draft
    var list=(window.AURON_COLLECTIONS||[]).concat(window.AURON_DRAFT_COLLECTIONS||[]);
    return list.filter(function(c){
      return c.slug===slug||String(c.contract||'').toLowerCase()===String(slug||'').toLowerCase();
    })[0]||null;
  };
  try{window.addEventListener('auron:route',function(){build();refreshFromServer();});}catch(e){}
})();
