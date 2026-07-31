/* Auron NFT Supply + Reveal + Gallery Fix */
(function(){
  'use strict';
  var STORE='auron-collections-v1';
  var PENDING='auron-pending-nft-images-v2';
  var MARK='auron-nft-supply-reveal-applied';
  function now(){return Date.now();}
  function isArr(x){return Array.isArray(x);}
  function first(){for(var i=0;i<arguments.length;i++){var v=arguments[i];if(typeof v==='string'&&v.trim())return v;}return '';}
  function readCols(){try{var a=JSON.parse(localStorage.getItem(STORE)||'[]');return Array.isArray(a)?a:[];}catch(e){return [];}}
  function saveCols(a){try{localStorage.setItem(STORE,JSON.stringify(a));}catch(e){console.warn('[Auron NFT] collection save failed',e);}try{if(window.AURON&&AURON.saveCollections)AURON.saveCollections(a);}catch(_){}}
  function slugify(s){return String(s||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||('collection-'+Date.now().toString(36));}
  function durationDays(c){var d=String(c&&c.duration||'7');if(d==='1')return 1;if(d==='30')return 30;if(d==='90')return 90;if(d==='custom')return null;return 7;}
  function revealAt(c){
    if(!c)return 0;
    if(+c.revealAt)return +c.revealAt;
    var start=+c.createdAt||+c.created||+c.ts||now();
    if(c.durationDate){var t=Date.parse(c.durationDate+'T23:59:59');if(isFinite(t))return t;}
    var d=durationDays(c);return d?start+d*86400000:start+7*86400000;
  }
  function shouldReveal(c){
    if(!c||c.mode!=='A')return true;
    if(c.revealMode==='now'||c.revealAfterMint===false)return true;
    var supply=+c.supply||+c.maxSupply||0;
    var minted=+c.minted||0;
    return (supply>0&&minted>=supply)||now()>=revealAt(c);
  }
  function imgOf(c){return first(c.itemImage,c.imageUri,c.art,c.thumb,c.logoImage,c.logo,c.coverImage,c.bannerImage,c.banner,c.mysteryImage,c.mystery);}
  function normalizeItem(c,it,i){
    it=it||{};var id=it.tokenId||it.id||i+1;var art=first(it.imageUri,it.itemImage,it.art,it.image,it.thumb,imgOf(c));var thumb=first(it.thumb,it.imageUri,it.art,it.image,art);
    return Object.assign({},it,{id:id,tokenId:it.tokenId||id,name:it.name||((c.name||'NFT')+' #'+id),art:art,image:art,imageUri:art,itemImage:art,thumb:thumb,bg:it.bg||'#0e0f13',tier:it.tier||'Common',rank:+it.rank||i+1,traits:it.traits||{Type:c.mode==='A'?'Bonding NFT':'Art NFT',Tier:(it.tier||'Common')},listed:!!it.listed,price:+it.price||+c.floorNum||+c.price||0,last:it.last||((+it.price||+c.floorNum||+c.price)>0?((+it.price||+c.floorNum||+c.price)+' ETH'):'Mint'),owner:it.owner||c.owner||c.creator||c.by||'',creator:it.creator||c.creator||c.owner||c.by||'',standard:it.standard||(c.mode==='A'?'ERC1155':'ERC721')});
  }
  function publicMintedItems(c,artItems){
    artItems=isArr(artItems)?artItems:[];

    var supply=Math.max(
      +c.supply||0,
      +c.maxSupply||0,
      artItems.length
    );

    var minted=Math.max(
      0,
      Math.min(+c.minted||0,supply)
    );

    if(minted===0)return [];

    var mode=String(c.revealMode||'end');

    var immediateReveal=
      mode==='now' ||
      mode==='afterMint' ||
      mode==='rightAfterMint' ||
      mode==='right_after_mint' ||
      mode==='perMint' ||
      mode==='per_mint' ||
      c.revealRightAfterMint===true;

    if(immediateReveal || shouldReveal(c)){
      return artItems.slice(0,minted);
    }

    var mysteryImage=first(
      c.mysteryImage,
      c.mystery,
      c.logoImage,
      c.logo,
      c.thumb
    );

    var publicItems=[];

    for(var i=0;i<minted;i++){
      publicItems.push(normalizeItem(c,{
        id:i+1,
        tokenId:i+1,
        name:(c.name||'NFT')+' #'+(i+1),
        art:mysteryImage,
        thumb:mysteryImage,
        image:mysteryImage,
        unrevealed:true,
        listed:false,
        traits:{Status:'Unrevealed'}
      },i));
    }

    return publicItems;
  }

  function normalizeCollection(c){
    if(!c||typeof c!=='object')return c;
    var logo=first(c.logoImage,c.logo,c.thumb,c.itemImage,c.imageUri,c.art,c.coverImage,c.bannerImage,c.banner,c.mysteryImage,c.mystery);
    var item=first(c.itemImage,c.imageUri,c.art,c.thumb,logo,c.coverImage,c.bannerImage,c.banner,c.mysteryImage,c.mystery);
    var banner=first(c.bannerImage,c.banner,c.coverImage,c.mysteryImage,c.mystery,item,logo);
    c.logoImage=c.logo=logo;c.itemImage=c.imageUri=c.art=item;c.bannerImage=c.banner=c.coverImage=banner;c.thumb=first(c.thumb,logo,item,banner);
    if(c.mode==='A'){
      var base=[];
      if(isArr(c.artItems)&&c.artItems.length)base=c.artItems;
      else if(isArr(c.uploadedImages)&&c.uploadedImages.length)base=c.uploadedImages.map(function(u,i){return typeof u==='string'?{id:i+1,art:u,thumb:u}:u;});
      else if(isArr(c.items)&&c.items.length)base=c.items;
      if(base.length){
        base=base.map(function(it,i){return normalizeItem(c,typeof it==='string'?{art:it}:it,i);}).filter(function(x){return first(x.art,x.thumb);});
        c.artItems=base;
        c.imageCount=base.length;
        c.supply=base.length;
        c.maxSupply=base.length;
        c.minted=Math.min(+c.minted||0,c.supply);
        c.floorNum=(c.floorNum!=null)?+c.floorNum:(+c.price||0);
        c.floor=(+c.floorNum>0?(+c.floorNum).toFixed(4)+' ETH':'Free');
        c.revealAt=revealAt(c);
        c.items=publicMintedItems(c,base);
        c.revealed=shouldReveal(c);
        c.unrevealed=!c.revealed;
      }
    }else if(c.mode==='B'){
      var its=[];if(isArr(c.artItems))its=its.concat(c.artItems);if(isArr(c.items))its=its.concat(c.items);
      var seen={};its=its.map(function(it,i){return normalizeItem(c,it,i);}).filter(function(it){var k=String(it.id);if(seen[k])return false;seen[k]=1;return first(it.art,it.thumb);});
      if(its.length){var artMax=Math.max(+c.maxSupply||0,+c.supply||0,its.length);var minted=Math.max(0,Math.min(+c.minted||0,artMax));c.artItems=its;c.supply=artMax;c.maxSupply=artMax;c.minted=minted;c.items=shouldReveal(c)?its.slice(0,minted):[];}
    }
    return c;
  }
  function applyPending(){
    var p=null;try{p=JSON.parse(sessionStorage.getItem(PENDING)||'null');}catch(e){p=null;}
    if(!p||!p.slug||!isArr(p.images)||!p.images.length)return false;
    var arr=readCols();var changed=false;
    arr.forEach(function(c){if(c.slug!==p.slug)return;
      var items=p.images.map(function(url,i){return normalizeItem(c,{id:i+1,tokenId:i+1,name:(c.name||'NFT')+' #'+(i+1),art:url,thumb:(p.thumbs&&p.thumbs[i])||url,owner:c.owner||c.creator||c.by||'',traits:{Type:'Bonding NFT'}},i);});
      c.artItems=items;c.uploadedImages=p.images.slice();c.imageCount=items.length;c.supply=items.length;c.maxSupply=items.length;c.minted=Math.min(+c.minted||0,items.length);c.itemImage=c.imageUri=c.art=items[0].art;c.thumb=items[0].thumb;c.logoImage=c.logo=first(c.logoImage,c.logo,items[0].thumb,items[0].art);
      c.mysteryImage=c.mystery=first(c.mysteryImage,c.mystery,p.mystery,items[0].art);c.bannerImage=c.banner=c.coverImage=first(c.bannerImage,c.banner,c.coverImage,c.mysteryImage,items[0].art);
      c.revealMode=p.revealMode||c.revealMode||'end';c.revealAt=+p.revealAt||revealAt(c);c.items=publicMintedItems(c,items);changed=true;
    });
    if(changed){saveCols(arr);try{sessionStorage.removeItem(PENDING);}catch(_){}}
    return changed;
  }
  function normalizeAll(){var arr=readCols();if(!arr.length)return false;var next=arr.map(normalizeCollection);saveCols(next);try{window.__AURON_NFT_NORMALIZED=true;}catch(_){}return true;}
  // Run early on collection/explore pages before inline render uses AURON_COLLECTIONS.
  var pendingChanged=applyPending();
  normalizeAll();
  if((pendingChanged||!sessionStorage.getItem(MARK)) && /\/collection(\.html)?$/i.test(location.pathname)){
    try{sessionStorage.setItem(MARK,'1');}catch(_){}
    if(pendingChanged){try{if(/\/collection(\.html)?$/i.test(location.pathname)){var k='auron-supply-reveal-reloaded:'+String(c&&c.slug||location.search);if(sessionStorage.getItem(k)==='1')return;sessionStorage.setItem(k,'1');}}catch(_e){}location.reload();return;}
  }

  function dialog(type,title,message){if(window.AuronDialog)AuronDialog({type:type||'info',title:title,message:message});else alert(title+'\n'+message);}
  function uploadProgress(status, pct){
    pct=Math.max(0,Math.min(100,Math.round(pct||0)));
    if(!status)return;
    status.className='sig-status auron-upload-percent';
    status.innerHTML='<span class="auron-upload-track" style="--p:'+pct+'"><span class="auron-upload-fill"></span></span><span class="auron-upload-copy"><strong>Uploading media · '+pct+'%</strong><em>Keep this tab open</em></span>';
  }
  async function uploadOne(src,idx,total,status){
    if(!window.AuronNFTWeb3||!AuronNFTWeb3.uploadImage)throw new Error('The upload service is not ready yet. Please try again.');
    uploadProgress(status, total?((idx-1)/total*100):0);
    var out=await AuronNFTWeb3.uploadImage(src,{maxFull:1920,maxThumb:640,fullQuality:.90,thumbQuality:.84});
    uploadProgress(status, total?(idx/total*100):100);
    return {url:out.url,thumbUrl:out.thumbUrl||out.url};
  }
  function installCreateBondingGuard(){
    if(!/\/create-nft-bonding(\.html)?$/i.test(location.pathname))return;
    var $=function(id){return document.getElementById(id);};
    var cap=$('f-cap');if(cap){cap.readOnly=true;cap.setAttribute('title','Supply follows uploaded artwork count.');}
    function syncCap(){var n=(window.__nftArts&&window.__nftArts.length)||0;if(cap&&n){cap.value=n;try{cap.dispatchEvent(new Event('input',{bubbles:true}));}catch(_){}}}
    setInterval(syncCap,500);
    var note=document.createElement('div');note.className='cn-help auron-supply-note';note.textContent='Supply follows your uploaded artwork count. Example: upload 10 images = 10 mintable items. Auron will not create empty or dummy NFT items.';
    if(cap&&cap.parentNode&&!document.querySelector('.auron-supply-note'))cap.parentNode.appendChild(note);
    var _orig=function(){return window.signAndCreate;};
    var tries=0;var timer=setInterval(function(){tries++;if(typeof window.signAndCreate!=='function'){if(tries>80)clearInterval(timer);return;}clearInterval(timer);var original=window.signAndCreate;if(original.__auronSupplyRevealWrapped)return;
      window.signAndCreate=async function(){
        var st=$('sigStatus'),btn=$('sigBtn');
        var arts=(window.__nftArts||[]).filter(Boolean);
        if(arts.length<10){dialog('error','Artwork required','Upload at least 10 artworks. The NFT supply will match the number of uploaded images.');return;}
        if(arts.length>1000){dialog('error','Too many artworks','Bonding collections support a maximum of 1,000 uploaded artworks.');return;}
        if(cap){cap.value=arts.length;}
        try{
          if(btn)btn.disabled=true;
          var urls=[],thumbs=[];
          for(var i=0;i<arts.length;i++){
            if(/^https?:\/\//i.test(String(arts[i]))){urls.push(arts[i]);thumbs.push(arts[i]);continue;}
            var u=await uploadOne(arts[i],i+1,arts.length,st);urls.push(u.url);thumbs.push(u.thumbUrl);
          }
          window.__nftArts=urls;window.__nftArt=urls[0]||'';
          var name=($('f-name')&&$('f-name').value||'Untitled').trim()||'Untitled';
          var slug=(new URLSearchParams(location.search)).get('c')||slugify(name);
          var dur=($('f-dur')&&$('f-dur').value)||'7';var created=now();var reveal=($('f-reveal')&&$('f-reveal').value)||'end';
          var days=dur==='1'?1:dur==='30'?30:dur==='90'?90:7;var ra=created+days*86400000;if(dur==='custom'&&$('f-durdate')&&$('f-durdate').value){var dd=Date.parse($('f-durdate').value+'T23:59:59');if(isFinite(dd))ra=dd;}
          var mysteryUrl=window.__mysteryMedia||'';
          if(mysteryUrl&&!/^https?:\/\//i.test(String(mysteryUrl))){
            var mysteryUpload=await uploadOne(mysteryUrl,arts.length+1,arts.length+1,st);
            mysteryUrl=mysteryUpload.url||'';
            window.__mysteryMedia=mysteryUrl;
          }
          sessionStorage.setItem(PENDING,JSON.stringify({slug:slug,images:urls,thumbs:thumbs,count:urls.length,createdAt:created,revealMode:reveal,revealAt:ra,mystery:mysteryUrl}));
          if(st){st.className='sig-status';st.textContent='Ready. Confirm collection deployment in wallet.';}
          return await original.apply(this,arguments);
        }catch(e){if(btn)btn.disabled=false;if(st){st.className='sig-status';st.textContent='';}if(window.AuronNotifyError)AuronNotifyError(e);else dialog('error','Upload failed',e&&e.message||String(e));}
      };
      window.signAndCreate.__auronSupplyRevealWrapped=true;
    },100);
  }
  function installUiCopy(){
    if(!/\/create-nft-bonding(\.html)?$/i.test(location.pathname))return;
    var h=document.querySelector('#durHint');
    if(h){var old=window.updDurHint;setTimeout(function(){ if(h.textContent) h.textContent=h.textContent.replace('Mint stays open','Mint window stays open').replace('Minimum 24 hours.','Minimum 24 hours. When it ends or sells out, artwork reveals and the collection can graduate.');},400);}
  }
  function applyCss(){
    if(document.getElementById('auron-nft-reveal-css'))return;
    var s=document.createElement('style');s.id='auron-nft-reveal-css';s.textContent='\n.cl-banner.auron-media-fit,.nb-slide{background-size:cover!important;background-repeat:no-repeat!important;background-position:var(--media-position,center)!important;background-color:#080a0f!important}.nfc-img,.col-av,.t6,.nt-logo,.cl-logo{background-size:cover!important;background-position:var(--media-position,center)!important;background-repeat:no-repeat!important}.mint-media{background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important;background-color:#080a0f!important}.auron-supply-note{margin-top:8px;color:var(--txt-2)}.auron-reveal-note{margin:12px 0;padding:12px 14px;border:1px solid rgba(255,255,255,.12);border-radius:14px;background:rgba(255,255,255,.045);font-size:13px;color:var(--txt-2)}\n';document.head.appendChild(s);
  }
  function addRevealNote(){
    if(!/\/collection(\.html)?$/i.test(location.pathname))return;
    
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){applyCss();installCreateBondingGuard();installUiCopy();addRevealNote();});else{applyCss();installCreateBondingGuard();installUiCopy();addRevealNote();}
})();

;(function(){try{var st=document.createElement('style');st.textContent=`
.auron-upload-percent{display:flex!important;align-items:center!important;justify-content:center!important;gap:12px!important;white-space:normal!important;line-height:1.15!important;margin-top:14px!important;color:var(--txt-2)!important}.auron-upload-track{width:150px;height:10px;border-radius:999px;background:var(--chip,#EEF2F8);border:1px solid var(--line,#E5E9F0);overflow:hidden;flex:0 0 150px}.auron-upload-fill{display:block;height:100%;width:calc(var(--p)*1%);min-width:6%;border-radius:999px;background:linear-gradient(90deg,var(--accent,#00C805),#B9FF66);transition:width .25s ease;position:relative;overflow:hidden}.auron-upload-fill:after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 20%,rgba(255,255,255,.55) 50%,transparent 80%);transform:translateX(-100%);animation:auronUpShine 1.1s linear infinite}@keyframes auronUpShine{to{transform:translateX(100%)}}.auron-upload-copy{display:flex;flex-direction:column;gap:2px;min-width:0}.auron-upload-copy strong{font-size:13px;color:var(--txt);white-space:nowrap}.auron-upload-copy em{font-style:normal;font-size:11px;color:var(--txt-2);white-space:nowrap}@media(max-width:520px){.auron-upload-percent{gap:8px}.auron-upload-copy em{display:none}.auron-upload-copy strong{font-size:12px}.auron-upload-track{width:110px;flex-basis:110px}}
`;document.head.appendChild(st);}catch(_){}})();
