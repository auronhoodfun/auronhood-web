/* ============================================================
   Auron — Portfolio (profil, settings, holdings, history)
   Vanilla, no build. State di localStorage (profil per-wallet).
   ============================================================ */
(function(){
'use strict';
var PKEY='auron-profile-v1';       // map: address -> profile
var UKEY='auron-usernames-v1';     // map: username -> address (set-once global)
var TKEY='auron-trades-v1';        // array trade { addr,sym,side,eth,tokens,px,ts,hash }
var RESERVED=['auron','admin','official','support','team','root','mod','system','help','api'];

function wallet(){return window.AuronWallet?AuronWallet():{connected:false,address:'',balanceEth:0};}
function addr(){return String(wallet().address||'').toLowerCase();}
function isDev(){return !!(window.isDevWallet&&window.isDevWallet());}
function short(a){a=a||'';return a?a.slice(0,6)+'\u2026'+a.slice(-4):'';}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function ethUsd(){return (window.AuronEthUsd&&+AuronEthUsd())||1577;}
function usd(n){n=+n||0;return '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}

/* ---- stores ---- */
function allProf(){try{return JSON.parse(localStorage.getItem(PKEY))||{};}catch(e){return {};}}
function saveAllProf(m){try{localStorage.setItem(PKEY,JSON.stringify(m));}catch(e){}}
function profile(){var a=addr();if(!a)return {};return allProf()[a]||{};}
function saveProfile(p){var a=addr();if(!a)return;var m=allProf();m[a]=p;saveAllProf(m);window.__auronProfile=p;try{if(window.renderWallet)window.renderWallet();}catch(e){}}
window.AuronProfile=profile;

function userReg(){try{return JSON.parse(localStorage.getItem(UKEY))||{};}catch(e){return {};}}
function saveUserReg(m){try{localStorage.setItem(UKEY,JSON.stringify(m));}catch(e){}}

function trades(){try{var a=JSON.parse(localStorage.getItem(TKEY));return Array.isArray(a)?a:[];}catch(e){return [];}}
window.AuronTrades=function(){var a=addr();var v1=trades().filter(function(t){return String(t.wallet||'').toLowerCase()===a;});var legacy=[];try{var L=JSON.parse(localStorage.getItem('auron-trades'));if(Array.isArray(L))legacy=L.map(function(t){return {wallet:a,addr:t.addr||'',sym:String(t.sym||'?').toUpperCase(),side:(String(t.side||'buy').toLowerCase()==='sell'?'sell':'buy'),kind:t.kind||'trade',eth:+t.eth||0,tokens:+t.amt||+t.tokens||0,px:0,ts:+t.t||+t.ts||Date.now(),hash:t.tx||t.hash||null};});}catch(e){}return v1.concat(legacy).sort(function(x,y){return (+y.ts||0)-(+x.ts||0);});};
window.AuronRecordTrade=function(o){o=o||{};var arr=trades();arr.unshift({wallet:addr(),addr:String(o.addr||'').toLowerCase(),sym:(o.sym||'?').toUpperCase(),side:o.side==='sell'?'sell':'buy',eth:+o.eth||0,tokens:+o.tokens||0,px:+o.px||0,ts:Date.now(),hash:o.hash||null});try{localStorage.setItem(TKEY,JSON.stringify(arr.slice(0,300)));}catch(e){}if(window.renderTradeHistory)renderTradeHistory();};

/* ---- toast ---- */
function toast(m){var t=document.getElementById('pfToast');if(!t){t=document.createElement('div');t.id='pfToast';t.className='w-toast';document.body.appendChild(t);}t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(function(){t.classList.remove('on');},2600);}

/* ---- styles ---- */
function injectStyles(){if(document.getElementById('pf-css'))return;var s=document.createElement('style');s.id='pf-css';s.textContent=
'.pf-hero{border-radius:18px;overflow:hidden;border:1px solid var(--line,#232a36);background:var(--surface2,#12161f);margin-bottom:18px}'+
'.pf-banner{height:120px;background:linear-gradient(135deg,#CCFF00,#00A803);position:relative;background-size:cover;background-position:center}'+
'.pf-banner-cam{position:absolute;right:12px;top:12px;width:34px;height:34px;border-radius:9px;border:none;background:rgba(0,0,0,.45);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center}'+
'.pf-hbody{padding:0 20px 18px;position:relative}'+
'.pf-ava2{width:82px;height:82px;border-radius:22px;border:4px solid var(--surface2,#12161f);margin-top:-42px;background:linear-gradient(135deg,#CCFF00,#00A803);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:32px;background-size:cover;background-position:center;position:relative;cursor:pointer}'+
'.pf-ava2 .cam{position:absolute;right:-4px;bottom:-4px;width:26px;height:26px;border-radius:50%;background:var(--accent,#00A803);border:2px solid var(--surface2,#12161f);display:flex;align-items:center;justify-content:center;color:#fff}'+
'.pf-name-row{display:flex;align-items:center;gap:8px;margin-top:10px}'+
'.pf-name{font-family:var(--display,Inter),sans-serif;font-size:22px;font-weight:800}'+
'.pf-user{color:var(--dim,#8b93a7);font-size:13px}'+
'.pf-addr-row{display:flex;align-items:center;gap:8px;margin-top:4px;color:var(--dim,#8b93a7);font-size:13px;font-family:var(--mono,ui-monospace,monospace)}'+
'.pf-copy{background:none;border:none;color:var(--dim,#8b93a7);cursor:pointer;padding:2px;display:inline-flex}'+
'.pf-copy:hover{color:var(--text,#e8ecf3)}'+
'.pf-desc{margin-top:10px;color:var(--text,#e8ecf3);font-size:14px;max-width:640px;white-space:pre-wrap}'+
'.pf-socials{display:flex;gap:10px;margin-top:12px}'+
'.pf-soc{width:34px;height:34px;border-radius:10px;border:1px solid var(--line,#232a36);display:flex;align-items:center;justify-content:center;color:var(--dim,#8b93a7)}'+
'.pf-soc:hover{color:var(--text,#e8ecf3);border-color:var(--accent,#00A803)}'+
'.pf-gear{position:absolute;right:16px;top:14px;width:38px;height:38px;border-radius:11px;border:1px solid var(--line,#232a36);background:var(--surface,#0d1017);color:var(--text,#e8ecf3);cursor:pointer;display:flex;align-items:center;justify-content:center}'+
'.pf-worth{display:flex;gap:34px;flex-wrap:wrap;align-items:flex-end;margin-top:16px}'+
'.pf-worth .lab{font-size:11px;letter-spacing:.04em}'+
'.pf-worth .val{font-size:32px;font-weight:800;font-family:var(--mono,ui-monospace,monospace)}'+
'.pf-tabs{display:flex;gap:6px;margin:18px 0 12px;border-bottom:1px solid var(--line,#232a36)}'+
'.pf-tab{background:none;border:none;color:var(--dim,#8b93a7);font-weight:700;font-size:14px;padding:10px 14px;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}'+
'.pf-tab.on{color:var(--text,#e8ecf3);border-bottom-color:var(--accent,#00A803)}'+
'.pf-empty{padding:26px;text-align:center;color:var(--dim,#8b93a7);font-size:14px}'+
'.pf-trade{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--line,#232a36)}'+
'.pf-badge{font-size:11px;font-weight:800;padding:3px 8px;border-radius:6px}'+
'.pf-badge.buy{background:rgba(34,197,94,.15);color:#22c55e}.pf-badge.sell{background:rgba(239,68,68,.15);color:#ef4444}'+
'.pf-modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:1200;display:flex;align-items:center;justify-content:center;padding:16px}'+
'.pf-modal{width:100%;max-width:520px;max-height:90vh;overflow:auto;background:var(--surface2,#12161f);border:1px solid var(--line,#232a36);border-radius:18px}'+
'.pf-modal h3{margin:0;font-family:var(--display,Inter),sans-serif}'+
'.pf-mhead{display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid var(--line,#232a36)}'+
'.pf-mbody{padding:18px 20px;display:flex;flex-direction:column;gap:16px}'+
'.pf-f label{display:block;font-size:12px;font-weight:700;margin-bottom:6px;color:var(--text,#e8ecf3)}'+
'.pf-in{width:100%;padding:11px 12px;border:1px solid var(--line,#232a36);border-radius:11px;background:transparent;color:inherit;font-size:14px;font-family:inherit}'+
'.pf-in:disabled{opacity:.55;cursor:not-allowed}'+
'.pf-hint{font-size:11px;margin-top:5px}'+
'.pf-hint.ok{color:#22c55e}.pf-hint.bad{color:#ef4444}.pf-hint.dim{color:var(--dim,#8b93a7)}'+
'.pf-lock{font-size:10px;color:var(--dim,#8b93a7);margin-left:6px}'+
'.pf-linkrow{display:flex;gap:8px;align-items:center}'+
'.pf-linkrow .pf-in{flex:1}'+
'.pf-connect{white-space:nowrap;padding:10px 14px;border-radius:11px;border:1px solid var(--accent,#00A803);background:transparent;color:var(--accent,#8AFF8F);font-weight:700;cursor:pointer}'+'.pf-desc{max-height:4.5em;overflow-y:auto;line-height:1.5;padding-right:6px;word-break:break-word}.pf-name,.pf-user{word-break:break-word}.pf-worth{gap:14px;align-items:stretch}.pf-worth>div{background:rgba(13,16,23,.55);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border:1px solid var(--line,#232a36);border-radius:12px;padding:10px 16px;min-width:130px}.pf-worth .lab{font-size:11px;letter-spacing:.06em;text-transform:uppercase;opacity:.8;margin-bottom:3px}.pf-worth .val{font-size:26px;font-weight:800;line-height:1.15;font-variant-numeric:tabular-nums}.pf-socials .pf-soc{background:rgba(13,16,23,.55);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}.pf-socials .pf-soc svg{width:17px;height:17px}';document.head.appendChild(s);}

/* ---- icons ---- */
function icCopy(){return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';}
function icGear(){return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';}
function icCam(){return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5A2 2 0 0 1 5 6.5h2l1.2-1.8h7.6L18 6.5h1a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.2"/></svg>';}
function socIcon(k){var I=(typeof IC!=='undefined'&&IC)?IC:(window.IC||{});if(k==='x')return I.x||'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.2 3h3.3l-7.2 8.2L22 21h-6.6l-5.2-6.8L4.3 21H1l7.7-8.8L2 3h6.8l4.7 6.2L17.2 3zm-1.2 16h1.8L8.1 4.9H6.2L16 19z"/></svg>';if(k==='tg')return I.tg||'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.9 4.3 18.7 19.6c-.24 1.07-.88 1.33-1.78.83l-4.92-3.63-2.37 2.28c-.26.26-.48.48-.99.48l.35-5.02 9.13-8.25c.4-.35-.09-.55-.62-.2L5.2 13.04l-4.86-1.52c-1.06-.33-1.08-1.06.22-1.57L20.53 2.8c.88-.33 1.65.2 1.37 1.5z"/></svg>';if(k==='web')return I.globe||'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.6 6 3.6 9s-1 6.4-3.6 9c-2.6-2.6-3.6-6-3.6-9s1-6.4 3.6-9z"/></svg>';return k.toUpperCase();}

/* ---- avatar bg ---- */
function avaStyle(p){if(p.avatar)return 'background-image:url('+esc(p.avatar)+')';var a=addr()||'auron';var h=0;for(var i=0;i<a.length;i++)h=(h*31+a.charCodeAt(i))>>>0;return 'background:linear-gradient(135deg,hsl('+(h%360)+',70%,60%),hsl('+((h+48)%360)+',66%,46%))';}
function avaInit(p){if(p.name)return esc(p.name.trim().charAt(0).toUpperCase());var a=addr();return a?a.charAt(2).toUpperCase():'A';}

/* ============ RENDER PROFILE HEADER + WORTH ============ */
window.renderPfProfile=function(){
  injectStyles();
  var root=document.getElementById('pf-root');if(!root)return;
  var W=wallet();var p=profile();
  if(!W.connected){
    root.innerHTML='<div class="card pad" style="text-align:center"><div class="pf-empty">Connect your wallet to see your profile & holdings on Robinhood.</div><button class="btn btn-primary" onclick="connectWallet(this)">Connect Wallet</button></div>';
    var tabs=document.getElementById('pf-tabs');if(tabs)tabs.style.display='none';
    ['pf-holding','pf-created','pf-history'].forEach(function(id){var e=document.getElementById(id);if(e)e.innerHTML='';});
    return;
  }
  var verified=isDev();
  var socials='';
  if(p.x)socials+='<a class="pf-soc" target="_blank" rel="noopener" href="https://x.com/'+esc(p.x)+'">'+socIcon('x')+'</a>';
  if(p.tg)socials+='<a class="pf-soc" target="_blank" rel="noopener" href="https://t.me/'+esc(p.tg)+'">'+socIcon('tg')+'</a>';
  if(p.web)socials+='<a class="pf-soc" target="_blank" rel="noopener" href="'+esc(p.web)+'">'+socIcon('web')+'</a>';
  var bannerStyle=p.banner?('background-image:url('+esc(p.banner)+')'):'';
  root.innerHTML=
  '<div class="pf-hero">'+
    '<div class="pf-banner" style="'+bannerStyle+'"></div>'+
    '<div class="pf-hbody">'+
      '<button class="pf-gear" title="Settings" onclick="pfOpenSettings()">'+icGear()+'</button>'+
      '<div class="pf-ava2" style="'+avaStyle(p)+'" onclick="pfOpenSettings()">'+(p.avatar?'':avaInit(p))+'<span class="cam">'+icCam()+'</span></div>'+
      '<div class="pf-name-row"><span class="pf-name">'+esc(p.name||'Auron User')+'</span>'+(verified&&window.verifiedCheck?verifiedCheck(18):'')+(p.username?'<span class="pf-user">@'+esc(p.username)+'</span>':'')+'</div>'+
      '<div class="pf-addr-row"><span>'+short(W.address)+'</span><button class="pf-copy" title="Copy address" onclick="pfCopyAddr()">'+icCopy()+'</button></div>'+
      (p.description?'<div class="pf-desc">'+esc(p.description)+'</div>':'')+
      (socials?'<div class="pf-socials">'+socials+'</div>':'')+
      '<div class="pf-worth"><div><div class="mono dim lab">TOTAL VALUE</div><div class="val" id="pf-total">'+usd(0)+'</div></div>'+
      '<div><div class="mono dim lab">ETH (ROBINHOOD)</div><div class="val" id="pf-eth">0.0000</div></div></div>'+
    '</div>'+
  '</div>';
  var tabsEl=document.getElementById('pf-tabs');if(tabsEl)tabsEl.style.display='flex';
  pfRenderTab();
};

/* ============ TABS ============ */
var curTab='holding';
window.pfTab=function(t){curTab=t;var tabs=document.querySelectorAll('.pf-tab');tabs.forEach(function(b){b.classList.toggle('on',b.getAttribute('data-t')===t);});pfRenderTab();};
function pfRenderTab(){
  ['holding','created','history'].forEach(function(id){var e=document.getElementById('pf-'+id);if(e)e.style.display=(id===curTab?'block':'none');});
  if(curTab==='holding')pfRenderHolding();
  else if(curTab==='created')pfRenderCreated();
  else renderTradeHistory();
}

function row(tk,sub,right,href){return '<a class="tr" href="'+(href||'javascript:void(0)')+'">'+(window.avatar?avatar(tk,'av round'):'<span class="av round"></span>')+'<div><div class="nm">'+esc(tk.name||tk.symbol)+' '+(window.tokenTags?tokenTags(tk):'')+'</div><div class="sub">'+sub+'</div></div><div class="right">'+right+'</div></a>';}

function pfRenderHolding(){
  var el=document.getElementById('pf-holding');if(!el)return;var W=wallet();
  var eu=ethUsd();var ethBal=+W.balanceEth||0;var ethVal=ethBal*eu;var runTot=ethVal;
  var ethRow='<a class="tr" href="javascript:void(0)"><div class="av round glass" style="--gh:220"><span class="gtk">ETH</span></div><div><div class="nm">Ethereum</div><div class="sub">'+ethBal.toFixed(4)+' ETH \u00b7 Robinhood</div></div><div class="right"><div class="price">'+usd(ethVal)+'</div><div class="mc-acts"><button class="mc-mini" id="pfEthSend">Send</button></div></div></a>';
  el.innerHTML='<div class="card"><div class="mk-list" id="pfHoldList">'+ethRow+'<div id="pfTokMore" class="mc2-load">Loading tokens\u2026</div></div></div>';
  var ethBtn=document.getElementById('pfEthSend');if(ethBtn)ethBtn.onclick=function(){if(window.mcOpenSend)mcOpenSend({kind:'eth',token:'',symbol:'ETH',balNum:ethBal,dec:18,name:'Ethereum',logo:''})}; var pt=document.getElementById('pf-total');if(pt)pt.textContent=usd(runTot);
  var pe=document.getElementById('pf-eth');if(pe)pe.textContent=ethBal.toFixed(4);
  var H=window.AuronHoldings;var a=addr();
  (H&&H.getTokens?H.getTokens(a):Promise.resolve({ready:false,tokens:[]})).then(function(res){
    var more=document.getElementById('pfTokMore');if(!more)return;
    if(res&&res.ready&&res.tokens&&res.tokens.length){
      more.outerHTML=res.tokens.map(function(tk,i){
        var bn=parseFloat(String(tk.balance).replace(/,/g,''))||0;
        var lg=tk.logo?('background-image:url('+esc(tk.logo)+');background-size:cover;background-position:center'):'';
        var sa="if(window.mcOpenSend)mcOpenSend({kind:'tok',token:'"+esc(tk.address||'')+"',symbol:'"+esc(tk.symbol||'')+"',balNum:"+bn+",dec:"+(+tk.decimals||18)+",name:'"+esc(tk.name||'')+"',logo:'"+esc(tk.logo||'')+"'})";
        var sw="if(window.mcOpenSwap)mcOpenSwap({token:'"+esc(tk.address||'')+"',symbol:'"+esc(tk.symbol||'')+"',name:'"+esc(tk.name||'')+"',logo:'"+esc(tk.logo||'')+"'})";
        var acts='<div class="mc-acts"><button class="mc-mini" onclick="'+sa+'">Send</button><button class="mc-mini alt" style="margin-left:4px" onclick="'+sw+'">Swap</button></div>';
        return '<a class="tr" href="/token?t='+encodeURIComponent(tk.address||'')+'"><span class="av round" style="'+lg+'"></span><div><div class="nm">'+esc(tk.name||tk.symbol||'Token')+'</div><div class="sub">'+esc(tk.balance)+' $'+esc(tk.symbol||'')+'</div></div><div class="right"><div class="price" id="pfW-t'+i+'">\u2026</div>'+acts+'</div></a>';
      }).join('');
      var W3=window.AuronWeb3;
      res.tokens.forEach(function(tk,i){var bn=parseFloat(String(tk.balance).replace(/,/g,''))||0;var elw=document.getElementById('pfW-t'+i);
        if(!(W3&&W3.quoteSell&&bn>0)){if(elw)elw.textContent='\u2014';return;}
        W3.quoteSell(tk.address,bn).then(function(wei){var ethOut=+W3.formatEther(wei||0n);if(ethOut>0){var v=ethOut*eu;if(elw)elw.textContent=usd(v);runTot+=v;var tt=document.getElementById('pf-total');if(tt)tt.textContent=usd(runTot);}else if(elw)elw.textContent='\u2014';}).catch(function(){if(elw)elw.textContent='\u2014';});
      });
    }else{
      var more2=document.getElementById('pfTokMore');
      if(more2)more2.outerHTML=(res&&res.ready?'':'<div class="mc2-load" style="opacity:.55;font-size:12px">Token balance unavailable.</div>');
    }
  }).catch(function(){var m=document.getElementById('pfTokMore');if(m)m.outerHTML='';});
}

function pfRenderCreated(){
  var el=document.getElementById('pf-created');if(!el)return;var a=addr();var _cols=[];try{_cols=JSON.parse(localStorage.getItem('auron-collections-v1'))||[];if(!Array.isArray(_cols))_cols=[];}catch(e){_cols=[];}
  var mine=((window.AURON&&AURON.userTokens)?AURON.userTokens():[]).filter(function(t){return !t.creator||String(t.creator).toLowerCase()===a||t.isUser;});
  var _colHtml='';
  if(_cols.length){_colHtml=_cols.map(function(c){var slug=c.slug||'';var bimg=c.banner||c.art||c.thumb||c.logo||'';var im=bimg?('background-image:url('+esc(bimg)+');background-size:cover;background-position:center;background-repeat:no-repeat'):'';var mode=c.mode==='B'?'Art \u00b7 ERC-721':'Bonding \u00b7 ERC-1155';var href=c.configured?('/collection?c='+encodeURIComponent(slug)):((c.mode==='B'?'/create-nft-art':'/create-nft-bonding')+'?c='+encodeURIComponent(slug));return '<a class="mc2-ccard" href="'+href+'"><div class="im" style="'+im+'"></div><div class="bd"><div class="nm">'+esc(c.name||'Untitled')+'</div><div class="sub">'+esc(mode+(c.configured?'':' \u00b7 draft'))+'</div></div></a>';}).join('');}
  if(!mine.length&&!_cols.length){el.innerHTML='<div class="card"><div class="pf-empty">You haven’t created anything yet. Make a collection/NFT or Create Token to get started.</div></div>';return;}
  var rows='';mine.forEach(function(tk){rows+=row(tk,'$'+tk.symbol+' \u00b7 '+(window.fmtNum?fmtNum(+tk.supply||0):(tk.supply||0))+' supply',(tk.official?(window.verifiedCheck?verifiedCheck(15):'\u2605'):'')+'<div class="chg dim">'+(tk.official?'Official':'Public')+'</div>','/token?t='+tk.address);});
  var _tokHtml=mine.length?('<div class="card"><div class="pf-sec-lbl">Tokens</div><div class="mk-list">'+rows+'</div></div>'):'';var _ccHtml=_colHtml?('<div class="card" style="margin-bottom:14px"><div class="pf-sec-lbl">Collections &amp; NFTs</div><div class="mc2-grid" style="padding:8px 0">'+_colHtml+'</div></div>'):'';el.innerHTML=_ccHtml+_tokHtml;
}

window.renderTradeHistory=function(){
  var el=document.getElementById('pf-history');if(!el)return;
  var tr=window.AuronTrades?AuronTrades():[];
  if(!tr.length){el.innerHTML='<div class="card"><div class="pf-empty">No transactions yet. Your trade history (buy/sell) will show up here.</div></div>';return;}
  var rows='';tr.forEach(function(t){var when=new Date(+t.ts||Date.now());var ago=when.toLocaleDateString('en-US',{month:'short',day:'numeric'})+' '+when.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});var isMint=t.kind==='mint';var lbl=isMint?'MINT':(t.side==='sell'?'SELL':'BUY');var cls=t.side==='sell'?'sell':'buy';var amtTxt=(+t.eth||0)>0?((+t.eth).toFixed(4)+' ETH'):((+t.tokens||0)>0?((+t.tokens).toLocaleString('en-US')+' '+esc(t.sym)):'\u2014');var link=t.hash?('https://robinhoodchain.blockscout.com/tx/'+t.hash):(isMint?('/collection?c='+encodeURIComponent(t.addr||'')):('/token?t='+t.addr));rows+='<div class="pf-trade"><span class="pf-badge '+cls+'">'+lbl+'</span><div style="flex:1"><div class="nm">'+esc(t.sym)+'</div><div class="sub dim" style="font-size:12px">'+ago+'</div></div><div class="right"><div class="mono">'+amtTxt+'</div><a class="mono dim" style="font-size:11px" href="'+link+'" target="_blank" rel="noopener">'+(t.hash?'view tx':(isMint?'view':'detail'))+'</a></div></div>';});
  el.innerHTML='<div class="card" style="padding-bottom:6px">'+rows+'</div>';
};

/* ============ COPY ============ */
window.pfCopyAddr=function(){var a=wallet().address||'';if(!a)return;if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(a).then(function(){toast('Address copied');}).catch(function(){toast(a);});}else toast(a);};

/* ============ SETTINGS MODAL ============ */
window.pfOpenSettings=function(){
  injectStyles();var p=profile();var host=document.getElementById('pf-settings');if(!host){host=document.createElement('div');host.id='pf-settings';document.body.appendChild(host);}
  var userLock=!!p.usernameSet;var xLock=!!p.xSet;var tgLock=!!p.tgSet;
  host.innerHTML=
  '<div class="pf-modal-bg" onclick="if(event.target===this)pfCloseSettings()"><div class="pf-modal">'+
    '<div class="pf-mhead"><h3>Edit Profile</h3><button class="pf-copy" onclick="pfCloseSettings()" style="font-size:20px">\u00d7</button></div>'+
    '<div class="pf-mbody">'+
      '<div class="pf-f"><label>Profile photo</label><div class="pf-linkrow"><input class="pf-in" id="pfs-ava" placeholder="Image URL or upload" value="'+esc(p.avatar||'')+'"><button class="pf-connect" onclick="document.getElementById(\'pfs-ava-file\').click()">Upload</button></div><input type="file" id="pfs-ava-file" accept="image/*" hidden onchange="pfPickImg(event,\'pfs-ava\')"></div>'+
      '<div class="pf-f"><label>Banner</label><div class="pf-linkrow"><input class="pf-in" id="pfs-banner" placeholder="Banner URL or upload" value="'+esc(p.banner||'')+'"><button class="pf-connect" onclick="document.getElementById(\'pfs-banner-file\').click()">Upload</button></div><input type="file" id="pfs-banner-file" accept="image/*" hidden onchange="pfPickImg(event,\'pfs-banner\')"></div>'+
      '<div class="pf-f"><label>Nickname</label><input class="pf-in" id="pfs-name" maxlength="32" placeholder="Display name" value="'+esc(p.name||'')+'"></div>'+
      '<div class="pf-f"><label>Username'+(userLock?'<span class="pf-lock">\ud83d\udd12 set once, locked</span>':'<span class="pf-lock">set once, can’t be changed</span>')+'</label><input class="pf-in" id="pfs-user" '+(userLock?'disabled':'')+' maxlength="15" placeholder="letters/numbers/_ (3\u201315)" value="'+esc(p.username||'')+'" oninput="pfUserCheck()"><div class="pf-hint dim" id="pfs-user-hint">3\u201315 characters. Once set it can’t be changed.</div></div>'+
      '<div class="pf-f"><label>Description</label><textarea class="pf-in" id="pfs-desc" rows="3" maxlength="280" placeholder="Short bio">'+esc(p.description||'')+'</textarea></div>'+
      '<div class="pf-f"><label>X / Twitter'+(xLock?'<span class="pf-lock">\ud83d\udd12 connected</span>':'')+'</label><div class="pf-linkrow"><input class="pf-in" id="pfs-x" '+(xLock?'disabled':'')+' placeholder="your X handle" value="'+esc(p.x||'')+'">'+(xLock?'':'<button class="pf-connect" onclick="pfConnectX()">Connect X</button>')+'</div><div class="pf-hint dim">Verify via Privy (set once).</div></div>'+
      '<div class="pf-f"><label>Telegram'+(tgLock?'<span class="pf-lock">\ud83d\udd12 locked</span>':'<span class="pf-lock">set once</span>')+'</label><input class="pf-in" id="pfs-tg" '+(tgLock?'disabled':'')+' placeholder="Telegram username" value="'+esc(p.tg||'')+'"></div>'+
      '<div class="pf-f"><label>Website</label><input class="pf-in" id="pfs-web" placeholder="https://..." value="'+esc(p.web||'')+'"></div>'+
      '<button class="btn btn-primary" onclick="pfSaveSettings()">Save</button>'+
    '</div>'+
  '</div></div>';
};
window.pfCloseSettings=function(){var h=document.getElementById('pf-settings');if(h)h.innerHTML='';};
window.pfPickImg=async function(ev,targetId){var f=ev.target.files&&ev.target.files[0];if(!f)return;try{var url='';if(window.AuronWeb3&&AuronWeb3.uploadImage){var up=await AuronWeb3.uploadImage(f,{maxFull:1920,maxThumb:640,fullQuality:.90,thumbQuality:.84});url=up.url||up.thumbUrl||'';}if(!url)throw new Error('Upload failed');var el=document.getElementById(targetId);if(el)el.value=url;toast('Image uploaded');}catch(e){toast('Upload failed. Please try again.');}};

window.pfUserCheck=function(){var el=document.getElementById('pfs-user');var h=document.getElementById('pfs-user-hint');if(!el||!h)return;var r=pfValidateUser(el.value);h.className='pf-hint '+(el.value?(r.ok?'ok':'bad'):'dim');h.textContent=el.value?r.msg:'3\u201315 characters. Once set it can’t be changed.';};
function pfValidateUser(v){v=(v||'').toLowerCase().trim();if(!/^[a-z0-9_]{3,15}$/.test(v))return {ok:false,msg:'3\u201315 lowercase letters / numbers / _'};if(RESERVED.indexOf(v)>=0)return {ok:false,msg:'Username reserved by the system'};var reg=userReg();if(reg[v]&&reg[v]!==addr())return {ok:false,msg:'Already taken by someone else'};return {ok:true,msg:'Available \u2713'};}

window.pfConnectX=function(){var p=profile();if(p.xSet){toast('X already connected');return;}
  if(window.AuronLinkX){toast('Connecting X\u2026');AuronLinkX().then(function(handle){if(handle){p=profile();p.x=String(handle).replace(/^@/,'');p.xSet=true;saveProfile(p);pfOpenSettings();toast('X connected: @'+p.x);}else toast('Failed / cancelled');}).catch(function(){toast('Failed to connect X');});return;}
  toast('Log in with Privy first to connect X.');};

window.pfSaveSettings=function(){
  var p=profile();var g=function(id){var e=document.getElementById(id);return e?e.value.trim():'';};
  p.avatar=g('pfs-ava')||null;p.banner=g('pfs-banner')||null;p.name=g('pfs-name')||null;p.description=g('pfs-desc')||null;p.web=g('pfs-web')||null;
  // username set-once
  if(!p.usernameSet){var uv=g('pfs-user').toLowerCase();if(uv){var r=pfValidateUser(uv);if(!r.ok){toast(r.msg);return;}p.username=uv;p.usernameSet=true;var reg=userReg();reg[uv]=addr();saveUserReg(reg);}}
  // telegram set-once
  if(!p.tgSet){var tv=g('pfs-tg').replace(/^@/,'');if(tv){p.tg=tv;p.tgSet=true;}}
  saveProfile(p);pfCloseSettings();renderPfProfile();toast('Profile saved');
};

/* ---- boot ---- */
function boot(){injectStyles();renderPfProfile();}
if(window.AURON&&AURON.ready&&AURON.ready.then)AURON.ready.then(boot);else document.addEventListener('DOMContentLoaded',boot);
window.addEventListener('auron:wallet',function(){renderPfProfile();});
window.addEventListener('auron-tokens-changed',function(){pfRenderTab();});
})();
