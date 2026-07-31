/* Auron NFT Reveal Mode: Right After Mint
   Adds reveal mode where each minted item reveals immediately and can show in collection/item marketplace while unminted items stay hidden behind cover.
*/
(function(){
  'use strict';
  var STORE='auron-collections-v1';
  function now(){return Date.now();}
  function isArr(x){return Array.isArray(x);}
  function first(){for(var i=0;i<arguments.length;i++){var v=arguments[i];if(typeof v==='string'&&v.trim())return v;}return '';}
  function read(){try{var a=JSON.parse(localStorage.getItem(STORE)||'[]');return Array.isArray(a)?a:[];}catch(e){return [];}}
  function save(a){try{localStorage.setItem(STORE,JSON.stringify(a));}catch(e){}try{if(window.AURON&&AURON.saveCollections)AURON.saveCollections(a);}catch(_){}}
  function durationDays(c){var d=String(c&&c.duration||'7');if(d==='1')return 1;if(d==='30')return 30;if(d==='90')return 90;if(d==='custom')return null;return 7;}
  function revealAt(c){
    if(!c)return 0;
    if(+c.revealAt)return +c.revealAt;
    var start=+c.createdAt||+c.created||+c.ts||now();
    if(c.durationDate){var t=Date.parse(c.durationDate+'T23:59:59');if(isFinite(t))return t;}
    var d=durationDays(c);return d?start+d*86400000:start+7*86400000;
  }
  function afterMintMode(c){return ['afterMint','rightAfterMint','right_after_mint','perMint','per_mint'].indexOf(String(c&&c.revealMode||''))>=0 || c.revealRightAfterMint===true;}
  function ended(c){var s=+c.supply||+c.maxSupply||0,m=+c.minted||0;return (s>0&&m>=s)||now()>=revealAt(c);}
  function artItems(c){
    var arr=[];
    if(isArr(c.artItems)&&c.artItems.length)arr=c.artItems;
    else if(isArr(c.uploadedImages)&&c.uploadedImages.length)arr=c.uploadedImages.map(function(u,i){return typeof u==='string'?{id:i+1,art:u,thumb:u}:u;});
    else if(isArr(c.items)&&c.items.length)arr=c.items;
    return arr.map(function(it,i){
      if(typeof it==='string')it={art:it};
      var id=it.id||it.tokenId||i+1;
      var art=first(it.imageUri,it.itemImage,it.art,it.image,it.thumb,c.itemImage,c.imageUri,c.logoImage,c.coverImage);
      var thumb=first(it.thumb,it.imageUri,it.itemImage,it.art,it.image,art);
      return Object.assign({},it,{id:id,tokenId:it.tokenId||id,name:it.name||((c.name||'NFT')+' #'+id),art:art,image:art,imageUri:art,itemImage:art,thumb:thumb,traits:it.traits||{Type:'Bonding NFT',Status:'Revealed'},standard:it.standard||'ERC1155',creator:it.creator||c.creator||c.owner||c.by||'',owner:it.owner||c.owner||c.creator||c.by||''});
    }).filter(function(x){return first(x.art,x.thumb);});
  }
  function normalizeAfterMint(){
    var arr=read(); if(!arr.length)return false; var changed=false;
    arr.forEach(function(c){
      if(!c||c.mode!=='A')return;
      var arts=artItems(c); if(!arts.length)return;
      var supply=arts.length; if((+c.supply||0)!==supply || (+c.maxSupply||0)!==supply){c.supply=supply;c.maxSupply=supply;changed=true;}
      c.artItems=arts; c.uploadedImages=arts.map(function(x){return x.art;}); c.imageCount=supply;
      c.logoImage=c.logo=first(c.logoImage,c.logo,arts[0].thumb,arts[0].art);
      c.itemImage=c.imageUri=c.art=first(c.itemImage,c.imageUri,c.art,arts[0].art);
      c.bannerImage=c.banner=c.coverImage=first(c.bannerImage,c.banner,c.coverImage,c.mysteryImage,c.mystery,c.itemImage,c.logoImage);
      if(afterMintMode(c)){
        var minted=Math.max(0,Math.min(+c.minted||0,supply));
        c.revealMode='afterMint';
        c.revealRightAfterMint=true;
        if(ended(c)){
          c.items=arts.slice(0,supply); c.revealed=true; c.unrevealed=false;
        }else{
          c.items=arts.slice(0,minted); c.revealed=minted>0; c.unrevealed=minted<supply;
          c.revealStatus = minted>0 ? ('Revealed '+minted+' / '+supply+' minted items') : 'Waiting for first mint';
        }
        changed=true;
      }
    });
    if(changed)save(arr); return changed;
  }
  function installCreateOption(){
    if(!/\/create-nft-bonding(\.html)?$/i.test(location.pathname))return;
    var tries=0, t=setInterval(function(){
      tries++;
      var sel=document.getElementById('f-reveal');
      if(!sel){if(tries>80)clearInterval(t);return;}
      clearInterval(t);
      if(![...sel.options].some(function(o){return o.value==='afterMint';})){
        var opt=document.createElement('option');
        opt.value='afterMint';
        opt.textContent='Right after mint';
        sel.insertBefore(opt, sel.firstChild);
      }
      if(!sel.value || sel.value==='end') sel.value='afterMint';
      var host=sel.closest('.field,.form-row,.cn-field')||sel.parentNode;
      if(host&&!document.querySelector('.auron-reveal-after-mint-help')){
        var n=document.createElement('div');
        n.className='cn-help auron-reveal-after-mint-help';
        n.textContent='Right after mint: every minted item reveals immediately and can be listed or traded. Unminted items stay hidden behind the cover until sold out or mint ends.';
        host.appendChild(n);
      }
    },100);
  }
  function patchSessionStorage(){
    // If the previous upload wrapper stores pending images, ensure the selected new mode is preserved.
    if(!/\/create-nft-bonding(\.html)?$/i.test(location.pathname))return;
    var orig=sessionStorage.setItem;
    if(orig.__auronRevealAfterMintPatched)return;
    sessionStorage.setItem=function(k,v){
      try{
        if(k==='auron-pending-nft-images-v2'){
          var p=JSON.parse(v); var sel=document.getElementById('f-reveal');
          if(sel&&sel.value==='afterMint'){p.revealMode='afterMint';p.revealRightAfterMint=true;v=JSON.stringify(p);} 
        }
      }catch(e){}
      return orig.call(this,k,v);
    };
    sessionStorage.setItem.__auronRevealAfterMintPatched=true;
  }
  function addCollectionNote(){
    // Intentionally quiet: reveal mode is handled by small badges/card state, not a large notice.
    return;
  }
  function css(){
    if(document.getElementById('auron-reveal-after-mint-css'))return;
    var s=document.createElement('style');s.id='auron-reveal-after-mint-css';
    s.textContent='.auron-after-mint-note{display:none!important}.auron-reveal-after-mint-help{margin-top:8px;color:var(--txt-2);font-size:12.5px;line-height:1.45}';
    document.head.appendChild(s);
  }
  function run(){css();patchSessionStorage();installCreateOption();normalizeAfterMint();addCollectionNote();setTimeout(normalizeAfterMint,600);setInterval(normalizeAfterMint,4000);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
})();
