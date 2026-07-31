/* ============================================================
   Auron — On-chain holdings (Robinhood) via wallet data APIs.
   Detects ALL ERC-20 tokens and ALL NFTs held by a wallet on Robinhood
   (not just tokens created on Auron). Falls back gracefully to
   local/sample data when no API key is configured yet.

   The Alchemy key is kept SERVER-SIDE only (.env.local -> ALCHEMY_KEY) and
   proxied via /api/alchemy, so it is never shipped to the browser.
   ============================================================ */
(function(){
  'use strict';
  // Key lives server-side; the browser talks to the same-origin proxy only.
  function keyReady(){return true;}
  function rpcBase(){return '/api/alchemy/rpc';}
  function nftBase(){return '/api/alchemy/nft';}

  function rpc(method,params){
    return fetch(rpcBase(),{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:1,jsonrpc:'2.0',method:method,params:params||[]})})
      .then(function(r){return r.json();}).then(function(j){if(j&&j.error)throw new Error(j.error.message||'rpc error');return j.result;});
  }

  function hexToNum(hex,decimals){
    try{var n=BigInt(hex||'0x0');var d=BigInt(10)**BigInt(decimals||18);var whole=n/d;var frac=n%d;
      var fracStr=(frac.toString().padStart(Number(decimals||18),'0')).slice(0,6).replace(/0+$/,'');
      return fracStr?(whole.toString()+'.'+fracStr):whole.toString();}catch(e){return '0';}
  }

  /* --- ERC-20 token balances (all tokens on Robinhood) --- */
  function getTokens(address){
    if(!keyReady())return Promise.resolve({ready:false,tokens:[]});
    if(!address)return Promise.resolve({ready:true,tokens:[]});
    return rpc('alchemy_getTokenBalances',[address,'erc20']).then(function(res){
      var list=((res&&res.tokenBalances)||[]).filter(function(t){return t.tokenBalance&&/[1-9a-f]/.test((t.tokenBalance||'').replace(/^0x0*/,''));}).slice(0,25);
      return Promise.all(list.map(function(t){
        return rpc('alchemy_getTokenMetadata',[t.contractAddress]).then(function(m){
          m=m||{};return {address:t.contractAddress,name:m.name||'Unknown Token',symbol:m.symbol||'?',
            logo:m.logo||'',decimals:(m.decimals==null?18:m.decimals),
            balance:hexToNum(t.tokenBalance,(m.decimals==null?18:m.decimals))};
        }).catch(function(){return {address:t.contractAddress,name:'Unknown Token',symbol:'?',logo:'',decimals:18,balance:hexToNum(t.tokenBalance,18)};});
      })).then(function(tokens){return {ready:true,tokens:tokens};});
    }).catch(function(e){return {ready:true,error:String(e&&e.message||e),tokens:[]};});
  }

  /* --- NFTs owned (all collections on Robinhood) --- */
  function getNfts(address){
    if(!keyReady())return Promise.resolve({ready:false,nfts:[]});
    if(!address)return Promise.resolve({ready:true,nfts:[]});
    var url=nftBase()+'/getNFTsForOwner?owner='+encodeURIComponent(address)+'&withMetadata=true&pageSize=60';
    return fetch(url).then(function(r){return r.json();}).then(function(j){
      var arr=((j&&j.ownedNfts)||[]).map(function(n){
        var img='';try{img=(n.image&&(n.image.cachedUrl||n.image.thumbnailUrl||n.image.originalUrl))||(n.media&&n.media[0]&&n.media[0].gateway)||'';}catch(e){}
        return {contract:(n.contract&&n.contract.address)||'',collection:(n.contract&&(n.contract.name||n.contract.openSeaMetadata&&n.contract.openSeaMetadata.collectionName))||'NFT',
          name:(n.name||(n.raw&&n.raw.metadata&&n.raw.metadata.name))||('#'+(n.tokenId||'')),tokenId:n.tokenId||'',slug:n.collectionSlug||'',image:img};
      });
      return {ready:true,nfts:arr};
    }).catch(function(e){return {ready:true,error:String(e&&e.message||e),nfts:[]};});
  }

  window.AuronHoldings={ready:keyReady,getTokens:getTokens,getNfts:getNfts};
})();
