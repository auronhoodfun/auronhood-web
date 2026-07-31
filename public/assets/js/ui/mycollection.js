/* ============================================================
   My Collection / Portfolio view (pf-*). Rendered into #mcRoot on
   both create-nft.html?tab=mine and portfolio.html.
   - Rarible-style hero (banner + avatar + worth, socials top-right)
   - Gear opens the Edit Profile modal (logic lives in portfolio.js)
   - Holding & Created tabs split into 2 columns (tokens | nfts)
   - Holding auto-detects ALL Robinhood tokens + NFTs via holdings.js
   ============================================================ */
(function(){
  var PKEY='auron-profile-v1', UKEY='auron-usernames-v1', CKEY='auron-collections-v1', TKEY='auron-trades-v1';
  function $(id){return document.getElementById(id);}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function jget(k){try{return JSON.parse(localStorage.getItem(k));}catch(e){return null;}}
  function wallet(){try{return (window.AuronWallet&&AuronWallet())||{connected:false,address:'',balanceEth:0};}catch(e){return {connected:false,address:'',balanceEth:0};}}
  function addr(){return String(wallet().address||'').toLowerCase();}
  function ethUsd(){try{return (window.AuronEthUsd&&+AuronEthUsd())||1577;}catch(e){return 1577;}}
  function usd(n){n=+n||0;return '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
  function short(a){a=a||'';return a?a.slice(0,6)+'\u2026'+a.slice(-4):'';}
  function allProf(){var m=jget(PKEY);return (m&&typeof m==='object')?m:{};}
  function profile(){var a=addr();if(!a)return {};return allProf()[a]||{};}
  function userTokens(){try{return (window.AURON&&AURON.userTokens)?AURON.userTokens():[];}catch(e){return [];}}
  function trades(){try{if(window.AuronTrades)return AuronTrades();}catch(e){}var a=jget(TKEY);a=Array.isArray(a)?a:[];var w=addr();return a.filter(function(t){return !w||String(t.wallet||'').toLowerCase()===w;}).sort(function(x,y){return (+y.ts||0)-(+x.ts||0);});}
  function myCollections(){var w=addr();var a=jget(CKEY);a=Array.isArray(a)?a:[];return a.filter(function(c){var o=((c.owner||c.by||'')+'').toLowerCase();return !w||o===w||o==='you'||o==='';});}
  function artItemsAll(){var out=[];myCollections().forEach(function(c){(c.artItems||[]).forEach(function(it){out.push({it:it,c:c});});});return out;}

  function avaStyle(p){if(p.avatar)return 'background-image:url('+esc(p.avatar)+')';var a=addr()||'auron';var h=0;for(var i=0;i<a.length;i++)h=(h*31+a.charCodeAt(i))>>>0;return 'background:linear-gradient(135deg,hsl('+(h%360)+',70%,60%),hsl('+((h+48)%360)+',66%,46%))';}
  function avaInit(p){if(p.name)return esc(p.name.trim().charAt(0).toUpperCase());var a=addr();return a?a.charAt(2).toUpperCase():'A';}

  function icCopy(){return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';}
  function icGear(){return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';}
  function socIcon(k){if(k==='x')return '<svg viewBox="0 0 24 24" fill="currentColor" width="17" height="17"><path d="M17.2 3h3.3l-7.2 8.2L22 21h-6.6l-5.2-6.8L4.3 21H1l7.7-8.8L2 3h6.8l4.7 6.2L17.2 3zm-1.2 16h1.8L8.1 4.9H6.2L16 19z"/></svg>';if(k==='tg')return '<svg viewBox="0 0 24 24" fill="currentColor" width="17" height="17"><path d="M21.9 4.3 18.7 19.6c-.24 1.07-.88 1.33-1.78.83l-4.92-3.63-2.37 2.28c-.26.26-.48.48-.99.48l.35-5.02 9.13-8.25c.4-.35-.09-.55-.62-.2L5.2 13.04l-4.86-1.52c-1.06-.33-1.08-1.06.22-1.57L20.53 2.8c.88-.33 1.65.2 1.37 1.5z"/></svg>';return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="17" height="17"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.6 6 3.6 9s-1 6.4-3.6 9c-2.6-2.6-3.6-6-3.6-9s1-6.4 3.6-9z"/></svg>';}

  function injectCss(){
    if($('mc2-css'))return;
    var s=document.createElement('style');s.id='mc2-css';
    s.textContent=[
      'body.mc-wide main.wrap{max-width:1600px!important;padding-left:16px;padding-right:22px}',
      'body[data-page="create-nft"].mc-wide main.wrap{max-width:1600px!important;padding-left:16px;padding-right:22px}',
      '#mineView{max-width:none!important;width:100%}',
      '.pf-hero{border-radius:18px;overflow:hidden;border:1px solid var(--line);background:var(--panel);margin-bottom:18px}',
      '.pf-banner{height:150px;background:linear-gradient(135deg,#CCFF00,#00A803);position:relative;background-size:cover;background-position:center}',
      '.pf-hbody{padding:0 20px 18px;position:relative}',
      '.pf-ava2{width:88px;height:88px;border-radius:24px;border:4px solid var(--panel);margin-top:-46px;background:linear-gradient(135deg,#CCFF00,#00A803);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:34px;background-size:cover;background-position:center;position:relative;cursor:pointer}',
      '.pf-name-row{display:flex;align-items:center;gap:8px;margin-top:10px}',
      '.pf-name{font-family:var(--display,Inter),sans-serif;font-size:24px;font-weight:800}',
      '.pf-user{color:var(--txt-3);font-size:13px}',
      '.pf-addr-row{display:flex;align-items:center;gap:8px;margin-top:4px;color:var(--txt-3);font-size:13px;font-family:var(--mono,ui-monospace,monospace)}',
      '.pf-copy{background:none;border:none;color:var(--txt-3);cursor:pointer;padding:2px;display:inline-flex}',
      '.pf-copy:hover{color:var(--txt)}',
      '.pf-desc{margin-top:10px;color:var(--txt);font-size:14px;max-width:640px;white-space:pre-wrap;max-height:4.5em;overflow-y:auto;line-height:1.5;padding-right:6px;word-break:break-word}',
      '.pf-name,.pf-user{word-break:break-word}',
      /* socials + gear together, top-right, aligned */
      '.pf-actions{position:absolute;right:16px;top:14px;display:flex;align-items:center;gap:10px;z-index:3}',
      '.pf-actions .pf-socials{margin:0;display:flex;gap:8px}',
      '.pf-actions .pf-gear{position:static}',
      '.pf-socials{display:flex;gap:8px}',
      '.pf-soc{width:34px;height:34px;border-radius:10px;border:1px solid var(--line);display:flex;align-items:center;justify-content:center;color:var(--txt-3);background:rgba(13,16,23,.55);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}',
      '.pf-soc:hover{color:var(--txt);border-color:var(--accent,#00A803)}',
      '.pf-soc svg{width:17px;height:17px}',
      '.pf-gear{position:absolute;right:16px;top:14px;width:38px;height:38px;border-radius:11px;border:1px solid var(--line);background:var(--panel-2);color:var(--txt);cursor:pointer;display:flex;align-items:center;justify-content:center;text-decoration:none}',
      /* worth: no box, small text (+5px over body), tabular */
      '.pf-worth{display:flex;gap:30px;flex-wrap:wrap;align-items:flex-end;margin-top:14px}',
      'body[data-page="portfolio"] .pf-worth>div,body[data-page="create-nft"] .pf-worth>div{background:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;border:none!important;border-radius:0!important;padding:0!important;min-width:0!important}',
      '.pf-worth>div{background:none;border:none;padding:0;min-width:0}',
      '.pf-worth .lab{font-size:11px;letter-spacing:.06em;text-transform:uppercase;opacity:.75;margin-bottom:3px}',
      '.pf-worth .val{font-size:19px!important;font-weight:800;line-height:1.2;font-family:var(--mono,ui-monospace,monospace);font-variant-numeric:tabular-nums}',
      '.pf-tabs{display:flex;gap:6px;margin:18px 0 12px;border-bottom:1px solid var(--line);overflow-x:auto}',
      '.pf-tab{background:none;border:none;color:var(--txt-3);font-weight:700;font-size:14px;padding:10px 14px;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;white-space:nowrap}',
      '.pf-tab.on{color:var(--txt);border-bottom-color:var(--accent,#00A803)}',
      '.pf-empty{padding:26px;text-align:center;color:var(--txt-3);font-size:14px}',
      '.pf-sec-lbl{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--txt-3);padding:12px 16px 4px;font-weight:700}',
      '.pf-trade{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--line)}',
      '.pf-badge{font-size:11px;font-weight:800;padding:3px 8px;border-radius:6px}',
      '.pf-badge.buy{background:rgba(34,197,94,.15);color:#22c55e}.pf-badge.sell{background:rgba(239,68,68,.15);color:#ef4444}',
      /* 2-column split for Holding / Created */
      '.mc2-cols{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}',
      '@media(max-width:960px){.mc2-cols{grid-template-columns:1fr}}',
      /* grids: Collection / On sale = exactly 4 per row */
      '.mc2-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}',
      '@media(max-width:1200px){.mc2-grid{grid-template-columns:repeat(3,1fr)}}',
      '@media(max-width:760px){.mc2-grid{grid-template-columns:repeat(2,1fr)}}',
      /* Collection tab: keep the SAME card size as other tabs, just show the FULL
         banner inside it (contain = whole banner visible, no crop, no resizing). */
      '.mc2-ccard .im{background-size:contain!important;background-repeat:no-repeat;background-position:center;background-color:var(--panel-2)}',
      '.mc2-grid-sm{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:12px}',
      '.mc2-load{padding:22px;text-align:center;color:var(--txt-3);font-size:13px}',
      '.mc2-card{border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel);text-decoration:none;color:inherit;display:block;transition:transform .15s ease,border-color .15s ease}',
      '.mc2-card:hover{transform:translateY(-3px);border-color:var(--accent,#00A803)}',
      '.mc2-card .im{height:118px;background-size:cover;background-position:center;background:var(--panel-2)}',
      '.mc2-card .bd{padding:8px 11px 10px}',
      '.mc2-card .nm{font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.mc2-card .sub{font-size:11px;color:var(--txt-3);margin-top:2px;font-family:var(--mono,ui-monospace,monospace)}',
      /* ROBINHOOD FIX (2026-07-14): the My Collections cards were rendered with .mc-pro-* classes that had no CSS anywhere. */
      '.mc-pro-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px}',
      '.mc-pro-card{border:1px solid var(--line);border-radius:18px;overflow:hidden;background:var(--panel);box-shadow:var(--shadow);transition:transform .16s ease,border-color .16s ease}',
      '.mc-pro-card:hover{transform:translateY(-3px);border-color:var(--accent,#00A803)}',
      '.mc-pro-cover{height:120px;background-size:cover;background-position:center;background-color:var(--panel-2)}',
      '.mc-pro-body{padding:0 14px 14px;position:relative}',
      '.mc-pro-logo{width:52px;height:52px;border-radius:14px;border:3px solid var(--panel);margin-top:-26px;background-size:cover;background-position:center;background-color:var(--panel-2)}',
      '.mc-pro-title{font-family:var(--display);font-weight:800;font-size:15px;margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.mc-pro-sub{font-size:11.5px;color:var(--txt-2);margin-top:2px}',
      '.mc-pro-stats{display:flex;gap:14px;margin:10px 0 12px}',
      '.mc-pro-stats span{display:flex;flex-direction:column;font-size:10.5px;color:var(--txt-3);text-transform:uppercase;letter-spacing:.04em}',
      '.mc-pro-stats b{font-size:13px;color:var(--txt);font-family:var(--display);margin-top:2px;text-transform:none;letter-spacing:0}',
      '.mc-pro-actions{display:flex;gap:8px}',
      '.mc-pro-actions a{flex:1;text-align:center;padding:9px 0;border-radius:11px;font-weight:700;font-size:12.5px;text-decoration:none;background:var(--action-bg);color:var(--action-fg);border:1px solid var(--action-bg)}',
      '.mc-pro-actions a.ghost{background:var(--control-bg);color:var(--txt);border:1px solid var(--control-border)}',
      '.mc-pro-actions a:hover{filter:brightness(1.08)}',
      /* Holding tab: token rows with Send/Swap actions + on-chain worth */
      '.mc-hrow{align-items:center}',
      '.mc-hrow .mc-hmeta{flex:1;min-width:0}',
      '.mc-acts{display:flex;gap:6px;margin-top:6px;justify-content:flex-end}',
      '.mc-mini{font-size:11px;font-weight:700;padding:5px 12px;border-radius:9px;border:1px solid var(--line);background:var(--panel-2);color:var(--txt);cursor:pointer;transition:border-color .15s,background .15s}',
      '.mc-mini:hover{border-color:var(--accent,#00A803)}',
      '.mc-mini.alt{background:var(--accent,#00A803);color:#fff;border-color:transparent}',
      '.mc-mini.alt:hover{filter:brightness(1.06)}',
      '.mc-send-f{display:flex;flex-direction:column;gap:14px;padding:20px}',
      '.mc-send-f label{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--txt-3);font-weight:700;margin-bottom:6px;display:block}',
      '.mc-send-f input{width:100%;background:var(--panel-2);border:1px solid var(--line);border-radius:12px;padding:12px 13px;color:var(--txt);font-family:var(--mono,ui-monospace,monospace);font-size:14px;outline:none;box-sizing:border-box}',
      '.mc-send-f input:focus{border-color:var(--accent,#00A803)}',
      '.mc-send-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}',
      '.mc-max{background:none;border:none;color:var(--accent,#00A803);font-weight:700;font-size:11px;cursor:pointer;padding:0 0 0 6px}'
    ].join('');
    document.head.appendChild(s);
  }

  var curTab='collection';

  function renderHero(){
    var p=profile();var W=wallet();
    var socials='';
    if(p.x)socials+='<a class="pf-soc" target="_blank" rel="noopener" href="https://x.com/'+esc(p.x)+'">'+socIcon('x')+'</a>';
    if(p.tg)socials+='<a class="pf-soc" target="_blank" rel="noopener" href="https://t.me/'+esc(p.tg)+'">'+socIcon('tg')+'</a>';
    if(p.web)socials+='<a class="pf-soc" target="_blank" rel="noopener" href="'+esc(p.web)+'">'+socIcon('web')+'</a>';
    var bannerStyle=p.banner?('background-image:url('+esc(p.banner)+')'):'';
    return '<div class="pf-hero">'+
      '<div class="pf-banner" style="'+bannerStyle+'"></div>'+
      '<div class="pf-hbody">'+
        '<div class="pf-actions">'+(socials?'<div class="pf-socials">'+socials+'</div>':'')+'<button class="pf-gear" title="Edit profile" aria-label="Edit profile" onclick="if(window.pfOpenSettings)pfOpenSettings();else if(window.connectWallet)connectWallet(this)">'+icGear()+'</button></div>'+
        '<div class="pf-ava2" style="'+avaStyle(p)+'" onclick="if(window.pfOpenSettings)pfOpenSettings()">'+(p.avatar?'':avaInit(p))+'</div>'+
        '<div class="pf-name-row"><span class="pf-name">'+esc(p.name||'Auron User')+'</span>'+(p.username?'<span class="pf-user">@'+esc(p.username)+'</span>':'')+'</div>'+
        '<div class="pf-addr-row"><span>'+short(W.address||addr())+'</span><button class="pf-copy" id="mc2Copy" title="Copy address">'+icCopy()+'</button></div>'+
        (p.description?'<div class="pf-desc">'+esc(p.description)+'</div>':'')+
        '<div class="pf-worth"><div><div class="mono dim lab">TOTAL VALUE</div><div class="val" id="pf-total">'+usd(0)+'</div></div>'+
        '<div><div class="mono dim lab">ETH (ROBINHOOD)</div><div class="val" id="pf-eth">0.0000</div></div></div>'+
      '</div>'+
    '</div>';
  }

  function updateWorth(){var W=wallet();var ethBal=+W.balanceEth||0;var ethVal=ethBal*ethUsd();var t=$('pf-total');if(t)t.textContent=usd(ethVal);var e=$('pf-eth');if(e)e.textContent=ethBal.toFixed(4);}

  function tokRow(tk,sub,right,href){var lg=tk.logo?('background-image:url('+esc(tk.logo)+');background-size:cover;background-position:center'):'';return '<a class="tr" href="'+(href||'javascript:void(0)')+'"><span class="av round" style="'+lg+'"></span><div><div class="nm">'+esc(tk.name||tk.symbol||'Token')+'</div><div class="sub">'+sub+'</div></div><div class="right">'+right+'</div></a>';}

  /* ---------- HOLDING (2 columns: tokens | nfts, on-chain) ---------- */
  function holdingHtml(){
    return '<div class="pf-sec-lbl" style="display:flex;justify-content:space-between;align-items:center;padding-top:4px">'+
        '<span>Total holding value</span><span class="val" id="mcHoldTotal" style="font-size:16px;font-weight:800;color:var(--txt)">'+usd(0)+'</span></div>'+
      '<div class="mc2-cols">'+
      '<div><div class="pf-sec-lbl">Tokens</div><div class="card"><div class="mk-list" id="mcHoldTok"></div></div></div>'+
      '<div><div class="pf-sec-lbl">NFTs</div><div id="mcHoldNft"></div></div>'+
    '</div>';
  }

  function heldRow(o){
    var lg=o.logo?('background-image:url('+esc(o.logo)+');background-size:cover;background-position:center'):'';
    var acts='<div class="mc-acts"><button class="mc-mini" data-act="send" data-kind="'+(o.kind||'tok')+'" data-token="'+esc(o.token||'')+'" data-sym="'+esc(o.symbol||'')+'" data-bal="'+(o.balNum||0)+'" data-dec="'+(o.dec||18)+'" data-name="'+esc(o.name||'')+'" data-logo="'+esc(o.logo||'')+'">Send</button>'+(o.kind==='tok'?'<button class="mc-mini alt" data-act="swap" data-token="'+esc(o.token||'')+'" data-sym="'+esc(o.symbol||'')+'" data-name="'+esc(o.name||'')+'" data-logo="'+esc(o.logo||'')+'">Swap</button>':'')+'</div>';
    return '<div class="tr mc-hrow"><span class="av round" style="'+lg+'"></span><div class="mc-hmeta"><div class="nm">'+esc(o.name||o.symbol||'Token')+'</div><div class="sub">'+(o.balTxt||'')+'</div></div><div class="right"><div class="price" id="'+o.worthId+'">'+(o.worthInit||'\u2014')+'</div>'+acts+'</div></div>';
  }

  function loadHoldings(){
    var W=wallet();var a=addr();var eu=ethUsd();var ethBal=+W.balanceEth||0;var ethVal=ethBal*eu;
    var tokEl=$('mcHoldTok');var nftEl=$('mcHoldNft');var totalEl=$('mcHoldTotal');var H=window.AuronHoldings;
    var keyReady=!!(H&&H.ready&&H.ready());
    var runningTotal=ethVal;
    function setTotal(){if(totalEl)totalEl.textContent=usd(runningTotal);}
    function addTotal(v){runningTotal+=(+v||0);setTotal();}
    setTotal();
    if(tokEl){
      var ethRow=heldRow({kind:'eth',name:'Ethereum',symbol:'ETH',balTxt:ethBal.toFixed(4)+' ETH \u00b7 Robinhood',balNum:ethBal,dec:18,worthId:'mcW-eth',worthInit:usd(ethVal)});
      tokEl.innerHTML=ethRow+'<div class="mc2-load" id="mcHoldTokMore">'+(keyReady?'Loading tokens\u2026':'')+'</div>';
      /* delegated actions on the stable container (survives inner re-render) */
      tokEl.onclick=function(e){var b=e.target.closest?e.target.closest('.mc-mini'):null;if(!b)return;var d=b.dataset;
        if(d.act==='send')mcOpenSend({kind:d.kind,token:d.token,symbol:d.sym,balNum:+d.bal||0,dec:+d.dec||18,name:d.name,logo:d.logo});
        else if(d.act==='swap')mcOpenSwap({token:d.token,symbol:d.sym,name:d.name,logo:d.logo});};
    }
    if(nftEl)nftEl.innerHTML='<div class="card"><div class="mc2-load">'+(keyReady?'Loading NFTs\u2026':'')+'</div></div>';
    /* TOKENS \u2014 REAL on-chain balances only. Launched tokens live in the Created tab, never here. */
    (H&&H.getTokens?H.getTokens(a):Promise.resolve({ready:false,tokens:[]})).then(function(res){
      var more=$('mcHoldTokMore');if(!more)return;
      if(res&&res.ready&&res.tokens&&res.tokens.length){
        more.outerHTML=res.tokens.map(function(t,i){var bn=parseFloat(String(t.balance).replace(/,/g,''))||0;return heldRow({kind:'tok',token:t.address,name:t.name,symbol:t.symbol,balTxt:esc(t.balance)+' $'+esc(t.symbol||''),balNum:bn,dec:+t.decimals||18,worthId:'mcW-t'+i,worthInit:'\u2026',logo:t.logo});}).join('');
        /* worth per token: quoteSell -> ETH -> USD (real on-chain). Pools we can't price show an em dash. */
        var W3=window.AuronWeb3;
        res.tokens.forEach(function(t,i){var bn=parseFloat(String(t.balance).replace(/,/g,''))||0;var el=$('mcW-t'+i);
          if(!(W3&&W3.quoteSell&&bn>0)){if(el)el.textContent='\u2014';return;}
          W3.quoteSell(t.address,bn).then(function(wei){var ethOut=+W3.formatEther(wei||0n);if(ethOut>0){var v=ethOut*eu;if(el)el.textContent=usd(v);addTotal(v);}else if(el)el.textContent='\u2014';}).catch(function(){if(el)el.textContent='\u2014';});});
      } else {
        more.outerHTML='<div class="mc2-load">'+(res&&res.ready?'No ERC-20 tokens held on this wallet.':'On-chain token detection is temporarily unavailable.')+'</div>';
      }
    }).catch(function(){var m=$('mcHoldTokMore');if(m)m.outerHTML='<div class="mc2-load">Failed to load tokens.</div>';});
    /* NFTS */
    (H&&H.getNfts?H.getNfts(a):Promise.resolve({ready:false,nfts:[]})).then(function(res){
      if(!nftEl)return;
      if(res&&res.ready&&res.nfts&&res.nfts.length){
        var _localArt=function(contract,tokenId){try{var all=(window.AURON_COLLECTIONS||[]).concat(window.AURON_DRAFT_COLLECTIONS||[]);var c=all.filter(function(x){return String(x.contract||'').toLowerCase()===String(contract||'').toLowerCase();})[0];if(!c)return {slug:'',art:''};var idx=Math.max(0,(+tokenId||1)-1);var arts=c.artItems||c.items||[];var it=arts[idx]||{};return {slug:c.slug||'',art:it.thumb||it.art||it.imageUrl||it.image||''};}catch(e){return {slug:'',art:''};}};
        nftEl.innerHTML='<div class="mc2-grid-sm">'+res.nfts.map(function(n){var loc=_localArt(n.contract,n.tokenId);var img=loc.art||n.image||'';var slug=n.slug||loc.slug||n.contract||'';var im=img?('background-image:url('+esc(img)+')'):'';var href='/nft-item?c='+encodeURIComponent(slug)+'&i='+encodeURIComponent(n.tokenId||'');return '<a class="mc2-card" href="'+href+'"><div class="im" style="'+im+'"></div><div class="bd"><div class="nm">'+esc(n.name)+'</div><div class="sub">'+esc(n.collection)+'</div></div></a>';}).join('')+'</div>';
      } else {
        var owned=artItemsAll().filter(function(x){return x.it&&String((x.it.owner||'')).toLowerCase()===a;});
        if(owned.length){nftEl.innerHTML='<div class="mc2-grid-sm">'+owned.map(function(x){var it=x.it,c=x.c;var im=(it.thumb||it.art)?('background-image:url('+esc(it.thumb||it.art)+')'):'';return '<a class="mc2-card" href="/nft-item?c='+encodeURIComponent(c.slug||'')+'&i='+encodeURIComponent(it.id||'')+'"><div class="im" style="'+im+'"></div><div class="bd"><div class="nm">'+esc(it.name||'Untitled')+'</div><div class="sub">'+esc(c.name||'')+'</div></div></a>';}).join('')+'</div>';}
        else nftEl.innerHTML='<div class="card"><div class="mc2-load">'+(res&&res.ready?'No NFTs held on this wallet.':'On-chain NFT detection is temporarily unavailable.')+'</div></div>';
      }
    }).catch(function(){if(nftEl)nftEl.innerHTML='<div class="card"><div class="mc2-load">Failed to load NFTs.</div></div>';});
  }

  /* ---------- SEND modal (native ETH or ERC-20 transfer to any address) ---------- */
  function mcOpenSend(o){
    var ov=$('mcSendOv');if(!ov){ov=document.createElement('div');ov.id='mcSendOv';ov.className='overlay';document.body.appendChild(ov);}
    var isEth=(o.kind==='eth');var sym=isEth?'ETH':(o.symbol||'TOKEN');var bal=+o.balNum||0;
    ov.innerHTML='<div class="modal sm"><div class="modal-head"><h2 style="font-size:16px">Send '+esc(sym)+'</h2><button class="icon-btn" id="mcSendX"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'+
      '<div class="mc-send-f">'+
        '<div><label>Recipient address</label><input id="mcSendTo" placeholder="0x\u2026" autocomplete="off" spellcheck="false"></div>'+
        '<div><div class="mc-send-row"><label style="margin:0">Amount</label><span class="mono dim" style="font-size:11px">Balance '+bal.toLocaleString('en-US',{maximumFractionDigits:6})+' '+esc(sym)+'<button class="mc-max" id="mcSendMax">MAX</button></span></div><input id="mcSendAmt" inputmode="decimal" placeholder="0.0"></div>'+
        (isEth?'<div class="mono dim" id="mcSendWorth" style="font-size:12px">\u2248 $0.00</div>':'')+
        '<button class="btn btn-primary btn-lg" id="mcSendGo" style="width:100%">Send '+esc(sym)+'</button>'+
        '<div class="placeholder-note">On-chain transfer on Robinhood Chain \u00b7 you pay network gas.</div>'+
      '</div></div>';
    ov.classList.add('open');
    var amtEl=$('mcSendAmt'),toEl=$('mcSendTo'),wEl=$('mcSendWorth');
    function upW(){if(!wEl)return;var n=+amtEl.value||0;wEl.textContent='\u2248 '+usd(n*ethUsd());}
    if(amtEl)amtEl.oninput=upW;
    var mx=$('mcSendMax');if(mx)mx.onclick=function(){if(amtEl){amtEl.value=bal;upW();}};
    var xb=$('mcSendX');if(xb)xb.onclick=function(){ov.classList.remove('open');};
    ov.onclick=function(e){if(e.target===ov)ov.classList.remove('open');};
    var go=$('mcSendGo');if(go)go.onclick=function(){mcDoSend(o,isEth,(toEl.value||'').trim(),(amtEl.value||'').trim(),this,ov);};
  }
  function mcDoSend(o,isEth,to,amt,btn,ov){
    var W3=window.AuronWeb3;
    if(!(W3&&W3.sendEth&&W3.sendToken)){toast('Wallet engine is still loading, try again in a moment.');return;}
    if(!/^0x[0-9a-fA-F]{40}$/.test(to)){toast('Enter a valid recipient address (0x\u2026).');return;}
    var n=+amt;if(!(n>0)){toast('Enter an amount first.');return;}
    if(n>(+o.balNum||0)+1e-9){toast('Amount exceeds your balance.');return;}
    var old=btn.textContent;btn.disabled=true;btn.textContent='Sending\u2026';
    (isEth?W3.sendEth({to:to,amountEth:amt}):W3.sendToken({token:o.token,to:to,amount:amt,decimals:o.dec})).then(function(res){
      toast('\u2705 Sent \u00b7 '+String(res&&res.hash||'').slice(0,10)+'\u2026');
      ov.classList.remove('open');
      setTimeout(function(){try{if($('mcHoldTok'))loadHoldings();}catch(e){}},600);
    }).catch(function(e){toast('Send failed: '+String(e&&e.shortMessage||e&&e.message||'error').slice(0,90));btn.disabled=false;btn.textContent=old;});
  }

  /* ---------- SWAP modal (buy/sell via Auron Router, real on-chain quotes) ---------- */
  function mcOpenSwap(o){
    var ov=$('mcSwapOv');if(!ov){ov=document.createElement('div');ov.id='mcSwapOv';ov.className='overlay';document.body.appendChild(ov);}
    var lg=o.logo?('background-image:url('+esc(o.logo)+');background-size:cover;background-position:center'):'';var sym=o.symbol||'Token';
    ov.innerHTML='<div class="modal sm"><div class="modal-head"><div class="row" style="gap:12px"><div class="av round" style="width:40px;height:40px;'+lg+'"></div><div><h2 style="font-size:16px">Swap '+esc(sym)+'</h2><div class="mono dim" style="font-size:12px">$'+esc(sym)+' \u00b7 Robinhood Chain</div></div></div><button class="icon-btn" id="mcSwapX"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'+
      '<div class="pad trade">'+
        '<div class="tabs"><button class="buy on" id="mcSwBuy">Buy</button><button class="sell" id="mcSwSell">Sell</button></div>'+
        '<div class="amount"><div class="row between"><span class="mono dim" style="font-size:11px">YOU PAY</span></div><div class="row" style="gap:8px"><input value="0.05" id="mcSwIn"><span class="mono pay-cur" id="mcSwCur">ETH</span></div></div>'+
        '<div class="amount"><div class="row between"><span class="mono dim" style="font-size:11px">YOU RECEIVE \u2248</span></div><div class="row" style="gap:8px"><input id="mcSwOut" readonly><span class="mono" id="mcSwOutCur" style="font-weight:700">$'+esc(sym)+'</span></div></div>'+
        '<button class="btn btn-primary btn-lg" style="width:100%;margin-top:12px" id="mcSwGo">Swap</button>'+
        '<div class="placeholder-note">Routes through the Auron Router.</div>'+
      '</div></div>';
    ov.classList.add('open');
    var side='buy',qid=0;var inEl=$('mcSwIn'),outEl=$('mcSwOut');var W3=window.AuronWeb3;
    function setSide(s){side=s;$('mcSwBuy').classList.toggle('on',s==='buy');$('mcSwSell').classList.toggle('on',s==='sell');$('mcSwCur').textContent=s==='buy'?'ETH':('$'+sym);$('mcSwOutCur').textContent=s==='buy'?('$'+sym):'ETH';calc();}
    function calc(){var amt=+inEl.value||0;if(!(amt>0)){outEl.value='';return;}if(!(W3&&W3.quoteBuy)){outEl.value='';return;}var id=++qid;outEl.value='\u2026';(side==='buy'?W3.quoteBuy(o.token,amt):W3.quoteSell(o.token,amt)).then(function(wei){if(id!==qid)return;var nn=+W3.formatEther(wei||0n);outEl.value=nn>0?nn.toLocaleString('en-US',{maximumFractionDigits:side==='buy'?2:6}):'';}).catch(function(){if(id===qid)outEl.value='';});}
    if(inEl)inEl.oninput=calc;
    $('mcSwBuy').onclick=function(){setSide('buy');};$('mcSwSell').onclick=function(){setSide('sell');};
    $('mcSwapX').onclick=function(){ov.classList.remove('open');};ov.onclick=function(e){if(e.target===ov)ov.classList.remove('open');};
    $('mcSwGo').onclick=function(){var btn=this;if(!(W3&&W3.buy)){toast('Swap engine is still loading.');return;}var amt=+inEl.value||0;if(!(amt>0)){toast('Enter an amount first.');return;}var old=btn.textContent;btn.disabled=true;btn.textContent='Swapping\u2026';(side==='buy'?W3.buy({token:o.token,ethAmount:amt,slippagePct:8}):W3.sell({token:o.token,tokenAmount:amt,slippagePct:8})).then(function(res){try{if(window.AuronRecordTrade){var outv=(outEl.value||'').replace(/,/g,'');AuronRecordTrade({addr:o.token,sym:sym,side:side,eth:side==='buy'?amt:(+outv||0),tokens:side==='buy'?(+outv||0):amt,hash:res&&res.hash});}}catch(e){}toast('\u2705 Swap complete \u00b7 '+String(res&&res.hash||'').slice(0,10)+'\u2026');ov.classList.remove('open');setTimeout(function(){try{if($('mcHoldTok'))loadHoldings();}catch(e){}},800);}).catch(function(e){toast('Swap failed: '+String(e&&e.shortMessage||e&&e.message||'error').slice(0,90));btn.disabled=false;btn.textContent=old;});};
    calc();
  }

  /* ---------- CREATED (2 columns: tokens | collections & nfts) ---------- */
  function createdHtml(){
    var a=addr();var cols=myCollections();
    var mine=userTokens().filter(function(t){return !t.creator||String(t.creator).toLowerCase()===a||t.isUser;});
    var tokInner;
    if(mine.length){var rows='';mine.forEach(function(tk){rows+=tokRow(tk,'$'+(tk.symbol||'')+' \u00b7 '+(tk.supply||0)+' supply','<div class="chg dim">'+(tk.official?'Official':'Public')+'</div>','/token?t='+tk.address);});tokInner='<div class="card"><div class="mk-list">'+rows+'</div></div>';}
    else tokInner='<div class="card"><div class="pf-empty">You haven’t created any tokens yet.</div></div>';
    var ccInner;
    if(cols.length){var colHtml=cols.map(function(c){var slug=c.slug||'';var lg=c.logo?('background-image:url('+esc(c.logo)+')'):((c.thumb||c.art)?('background-image:url('+esc(c.thumb||c.art)+')'):avaStyle({}));var mode=c.mode==='B'?'Art \u00b7 ERC-721':'Bonding \u00b7 ERC-1155';var href=c.configured?('/collection?c='+encodeURIComponent(slug)):((c.mode==='B'?'/create-nft-art':'/create-nft-bonding')+'?c='+encodeURIComponent(slug));return '<a class="tr" href="'+href+'"><span class="av round" style="'+lg+';background-size:cover;background-position:center"></span><div><div class="nm">'+esc(c.name||'Untitled')+'</div><div class="sub">'+esc(mode+(c.configured?'':' \u00b7 draft'))+'</div></div><div class="right"><div class="chg dim">'+(c.configured?'Live':'Setup')+'</div></div></a>';}).join('');ccInner='<div class="card"><div class="mk-list">'+colHtml+'</div></div>';}
    else ccInner='<div class="card"><div class="pf-empty">You haven’t created any collections/NFTs yet.</div></div>';
    return '<div class="mc2-cols">'+
      '<div><div class="pf-sec-lbl">Tokens</div>'+tokInner+'</div>'+
      '<div><div class="pf-sec-lbl">Collections &amp; NFTs</div>'+ccInner+'</div>'+
    '</div>';
  }

  function onsaleHtml(){
    var items=artItemsAll().filter(function(x){return x.it&&x.it.listed;});
    if(!items.length)return '<div class="card"><div class="pf-empty">You haven’t listed any NFTs yet. Your NFT listings will show up here.</div></div>';
    var cards=items.map(function(x){var it=x.it,c=x.c;var im=(it.thumb||it.art)?('background-image:url('+esc(it.thumb||it.art)+')'):'';var href='/nft-item?c='+encodeURIComponent(c.slug||'')+'&i='+encodeURIComponent(it.id||'');var price=it.price?(esc(it.price)+' ETH'):'\u2014';return '<a class="mc2-card" href="'+href+'"><div class="im" style="'+im+'"></div><div class="bd"><div class="nm">'+esc(it.name||'Untitled')+'</div><div class="sub">'+esc(c.name||'')+' \u00b7 '+price+'</div></div></a>';}).join('');
    return '<div class="mc2-grid">'+cards+'</div>';
  }

  function collectionHtml(){
    var cs=myCollections();
    if(!cs.length)return '<div class="card"><div class="pf-empty">No collections yet. Create a new collection to get started.</div></div>';
    var cards=cs.map(function(c){var slug=c.slug||'';var cover=c.banner||c.bannerImage||c.coverImage||c.thumb||c.art||c.logo||'assets/img/og-image.svg';var logo=c.logo||c.logoImage||c.thumb||cover;var mode=c.mode==='B'?'ERC-721 Art':'ERC-1155 Bonding';var n=(c.items&&c.items.length)||(c.artItems&&c.artItems.length)||0;var supply=+c.supply||+c.maxSupply||n||0;var minted=+c.minted||0;var href=c.configured?('/collection?c='+encodeURIComponent(slug)):((c.mode==='B'?'/create-nft-art':'/create-nft-bonding')+'?c='+encodeURIComponent(slug));return '<article class="mc-pro-card"><div class="mc-pro-cover" style="background-image:url('+esc(cover)+')"></div><div class="mc-pro-body"><div class="mc-pro-logo" style="background-image:url('+esc(logo)+')"></div><div class="mc-pro-title">'+esc(c.name||'Untitled')+'</div><div class="mc-pro-sub">'+mode+' · Robinhood Chain</div><div class="mc-pro-stats"><span>Items<b>'+n+'</b></span><span>Minted<b>'+minted+'/'+supply+'</b></span><span>Floor<b>'+esc(c.floor||'—')+'</b></span></div><div class="mc-pro-actions"><a href="'+href+'">Manage</a><a class="ghost" href="/collection?c='+encodeURIComponent(slug)+'">View</a></div></div></article>';}).join('');
    return '<div class="mc-pro-grid">'+cards+'</div>';
  }

  function activityHtml(){
    var tr=trades();
    if(!tr.length)return '<div class="card"><div class="pf-empty">No activity yet. Your trade & mint history will show up here.</div></div>';
    var rows=tr.map(function(t){var when=new Date(+t.ts||Date.now());var ago=when.toLocaleDateString('en-US',{month:'short',day:'numeric'})+' '+when.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});var isMint=t.kind==='mint';var lbl=isMint?'MINT':(t.side==='sell'?'SELL':'BUY');var cls=t.side==='sell'?'sell':'buy';var amtTxt=(+t.eth||0)>0?((+t.eth).toFixed(4)+' ETH'):((+t.tokens||0)>0?((+t.tokens).toLocaleString('en-US')+' '+esc(t.sym)):'\u2014');var link=t.hash?('https://robinhoodchain.blockscout.com/tx/'+t.hash):(isMint?('/collection?c='+encodeURIComponent(t.addr||'')):('/token?t='+t.addr));return '<div class="pf-trade"><span class="pf-badge '+cls+'">'+lbl+'</span><div style="flex:1"><div class="nm">'+esc(t.sym)+'</div><div class="sub dim" style="font-size:12px">'+ago+'</div></div><div class="right"><div class="mono">'+amtTxt+'</div><a class="mono dim" style="font-size:11px" href="'+link+'" target="_blank" rel="noopener">'+(t.hash?'view tx':(isMint?'view':'detail'))+'</a></div></div>';}).join('');
    return '<div class="card" style="padding-bottom:6px">'+rows+'</div>';
  }

  function renderTab(){
    var b=$('mc2Body');if(!b)return;
    try{
      if(curTab==='holding'){b.innerHTML=holdingHtml();loadHoldings();}
      else if(curTab==='onsale')b.innerHTML=onsaleHtml();
      else if(curTab==='created')b.innerHTML=createdHtml();
      else if(curTab==='collection')b.innerHTML=collectionHtml();
      else b.innerHTML=activityHtml();
    }catch(e){b.innerHTML='<div class="card"><div class="pf-empty">Failed to load data.</div></div>';}
    updateWorth();
  }

  function render(){
    var root=$('mcRoot');if(!root)return;
    injectCss();
    try{document.body.classList.add('mc-wide');}catch(e){}
    /* Force page container to match Explore width EXACTLY. Inline !important beats any cached/other CSS. */
    try{
      var _wrap=document.querySelector('main.wrap');
      if(_wrap){
        _wrap.style.setProperty('max-width','1600px','important');
        _wrap.style.setProperty('width','100%','important');
        _wrap.style.setProperty('align-self','stretch','important');
        _wrap.style.setProperty('margin-left','auto','important');
        _wrap.style.setProperty('margin-right','auto','important');
        _wrap.style.setProperty('padding-left','16px','important');
        _wrap.style.setProperty('padding-right','22px','important');
        _wrap.style.setProperty('box-sizing','border-box','important');
      }
      var _mv=$('mineView');
      if(_mv){_mv.style.setProperty('width','100%','important');_mv.style.setProperty('max-width','none','important');_mv.style.setProperty('margin','0','important');}
      root.style.setProperty('width','100%','important');
      root.style.setProperty('max-width','none','important');
      root.style.setProperty('margin','0','important');
    }catch(e){}
    var tabs=[['holding','Holding'],['created','Created'],['collection','My Collections'],['activity','Activity']];
    root.innerHTML=renderHero()+
      '<div class="pf-tabs" id="mc2Tabs">'+tabs.map(function(t){return '<button class="pf-tab'+(t[0]===curTab?' on':'')+'" data-t="'+t[0]+'">'+t[1]+'</button>';}).join('')+'</div>'+
      '<div id="mc2Body"></div>';
    var cp=$('mc2Copy');if(cp)cp.onclick=function(){try{navigator.clipboard.writeText(addr());}catch(e){}};
    var tb=$('mc2Tabs');if(tb)tb.onclick=function(e){var b=e.target.closest('button');if(!b)return;curTab=b.getAttribute('data-t');tb.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b);});renderTab();};
    renderTab();
  }

  window.AuronMyCollection={render:render,refresh:function(){if($('mcRoot'))render();}};
  window.addEventListener('auron:wallet',function(){if($('mcRoot')&&$('mc2Body'))render();});
  /* When the Edit Profile modal (portfolio.js) saves, it calls renderPfProfile(). Re-render our view too. */
  try{var _rp=window.renderPfProfile;window.renderPfProfile=function(){try{if(_rp)_rp();}catch(e){}try{if($('mcRoot'))render();}catch(e){}};}catch(e){}
})();
