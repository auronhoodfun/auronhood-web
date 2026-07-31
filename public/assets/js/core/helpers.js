/* ============================================================
   Auron — DOM + formatting helpers
   DOM query helpers, hashing, and number / price / date formatters.
   ============================================================ */
/* ============================================================
   ROBINHOOD IMAGE PROXY (2026-07-14)
   Some ISPs (e.g. XL Axiata) block Cloudflare's public pub-*.r2.dev host, so R2-hosted
   images silently fail to load. This rewrites every such image URL to same-origin /api/img,
   which the server relays from R2's S3 API (not blocked) — HD, byte-identical, cached.
   Works for both <img src> and inline background-image, on existing and future DOM nodes.
   ============================================================ */
(function(){
  var RX=/https?:\/\/pub-[a-z0-9]+\.r2\.dev\/([^"')\s]+)/ig;
  window.AuronImg=function(u){u=String(u||'');var m=u.match(/https?:\/\/pub-[a-z0-9]+\.r2\.dev\/(.+)$/i);return m?('/media/'+m[1].replace(/[?#].*$/,'')):u;};
  /* thumbnail variant of a /media image: server resizes + caches, so grids/tiles
     download ~20KB instead of the full-resolution artwork (videos left untouched) */
  window.AuronThumb=function(u,w){u=window.AuronImg(u);if(!/^\/media\//.test(u)||/\.(mp4|webm|mov)(\?|$)/i.test(u))return u;w=+w||320;return u+(u.indexOf('?')>=0?'&':'?')+'w='+w;};
  function fixEl(el){
    try{
      if(el.tagName==='IMG'&&el.src&&/pub-[a-z0-9]+\.r2\.dev/i.test(el.getAttribute('src')||'')){el.src=window.AuronImg(el.getAttribute('src'));}
      var st=el.getAttribute&&el.getAttribute('style');
      if(st&&/pub-[a-z0-9]+\.r2\.dev/i.test(st)){el.setAttribute('style',st.replace(RX,'/media/$1'));}
    }catch(e){}
  }
  function scan(root){
    try{
      (root||document).querySelectorAll('img[src*="r2.dev"],[style*="r2.dev"]').forEach(fixEl);
    }catch(e){}
  }
  function boot(){
    scan(document);
    try{
      var mo=new MutationObserver(function(muts){
        muts.forEach(function(m){
          if(m.type==='attributes'&&m.target)fixEl(m.target);
          (m.addedNodes||[]).forEach(function(n){if(n.nodeType===1){fixEl(n);if(n.querySelectorAll)scan(n);}});
        });
      });
      mo.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['src','style']});
    }catch(e){}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();

/* ============ Auron shared engine ============ */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const LS=window.localStorage;
const AUR_TAG='<span class="tag-auron">Auron</span>';


/* ---- formatters ---- */
const _SUB='₀₁₂₃₄₅₆₇₈₉';
const subNum=x=>String(x).split('').map(d=>_SUB[+d]||d).join('');
const fmtUsd=n=>{n=+n||0;const sg=n<0?'-':'';n=Math.abs(n);return sg+(n>=1e9?'$'+(n/1e9).toFixed(2)+'B':n>=1e6?'$'+(n/1e6).toFixed(2)+'M':n>=1e3?'$'+(n/1e3).toFixed(1)+'K':'$'+n.toFixed(2));};
function fmtPrice(n){n=+n||0;if(n<=0)return '$0';
  if(n>=1)return '$'+n.toLocaleString('en-US',{maximumFractionDigits:2});
  if(n>=0.01)return '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6});
  if(n>=0.0001)return '$'+n.toFixed(6).replace(/0+$/,'').replace(/\.$/,'');
  const e=Math.floor(Math.log10(n));const zeros=Math.max(1,-e-1);
  let sig=(n/Math.pow(10,e)).toPrecision(3).replace(/0+$/,'').replace(/\.$/,'').replace('.','');
  return '$0.0'+subNum(zeros)+sig;}
const fmtChg=c=>{const v=+c||0;return Math.abs(v)<0.005?'0%':((v>0?'+':'')+v.toFixed(2)+'%');};
const chgCls=c=>{const v=+c||0;return Math.abs(v)<0.005?'flat':(v>0?'pos':'neg');};
const fmtNum=n=>{n=+n||0;return n>=1e9?(n/1e9).toFixed(1)+'B':n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e3?(n/1e3).toFixed(1)+'K':''+Math.round(n);};
function fmtAge(ms){const d=Date.now()-(+ms||Date.now());const s=d/1000;if(s<60)return Math.max(1,Math.floor(s))+'s';const m=s/60;if(m<60)return Math.floor(m)+'m';const h=m/60;if(h<24)return Math.floor(h)+'h';const dd=h/24;if(dd<30)return Math.floor(dd)+'d';return Math.floor(dd/30)+'mo';}


/* ===== Auron shared trade recorder (added): works on token page too ===== */
(function(){function _addr(){try{return (window.AuronWallet?String(AuronWallet().address||''):'').toLowerCase();}catch(e){return '';}}
window.AuronTrades=window.AuronTrades||function(){try{var a=_addr();var loc=JSON.parse(LS.getItem('auron-trades-v1'))||[];if(!Array.isArray(loc))loc=[];var srv=(window.__auronServerTradesAll||[]);var seen={},arr=[];srv.concat(loc).forEach(function(t){var h=String(t.hash||'').toLowerCase();if(h&&seen[h])return;if(h)seen[h]=1;arr.push(t);});return arr.filter(function(t){return String(t.wallet||'').toLowerCase()===a;}).sort(function(x,y){return (+y.ts||0)-(+x.ts||0);});}catch(e){return [];}};
window.AuronRefreshServerTrades=window.AuronRefreshServerTrades||function(){try{fetch('/api/trades?limit=1000',{headers:{'Accept':'application/json'}}).then(function(r){return r.ok?r.json():null;}).then(function(j){if(j&&j.ok&&Array.isArray(j.items)){window.__auronServerTradesAll=j.items.map(function(t){return {addr:String(t.token_address||'').toLowerCase(),wallet:String(t.wallet_address||'').toLowerCase(),side:t.side,eth:+t.eth_amount||0,tokens:+t.token_amount||0,px:+t.price_usd||0,ts:+new Date(t.created_at)||0,hash:t.tx_hash};});try{window.dispatchEvent(new Event('auron-trades-changed'));}catch(e){}}}).catch(function(){});}catch(e){}};
try{window.AuronRefreshServerTrades();}catch(e){}
window.AuronRecordTrade=window.AuronRecordTrade||function(o){try{o=o||{};var a=_addr();var arr=JSON.parse(LS.getItem('auron-trades-v1'))||[];if(!Array.isArray(arr))arr=[];arr.unshift({wallet:a,addr:String(o.addr||'').toLowerCase(),sym:(o.sym||'?').toUpperCase(),side:o.side==='sell'?'sell':'buy',eth:+o.eth||0,tokens:+o.tokens||0,px:+o.px||0,ts:Date.now(),hash:o.hash||null});LS.setItem('auron-trades-v1',JSON.stringify(arr.slice(0,300)));if(window.renderTradeHistory)renderTradeHistory();}catch(e){}};})();


/* ===== Auron swap error -> friendly English message (patch8) ===== */
(function(){
function _esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];});}
window.AuronSwapError=window.AuronSwapError||function(e){
  var raw=String((e&&(e.shortMessage||e.details||e.message))||e||'').toLowerCase();
  var full=String((e&&(e.message||e.details||e.shortMessage))||e||'');
  function M(t,m,tip){return {title:t,message:m,tip:tip};}
  if(/max transaction gas limit|gas limit|out of gas|exceeds block gas|intrinsic gas/.test(raw))
    return M('Trade too large for one transaction','Selling your entire balance at once moves the price across too many levels and needs more gas than a single transaction allows.','Please sell in smaller portions - try the 25% or 50% buttons, then repeat until the position is closed.');
  if(/user rejected|user denied|denied|user cancel|rejected the request|action_rejected|4001/.test(raw))
    return M('Transaction cancelled','You declined the request in your wallet, so nothing was submitted.','No funds were moved. Confirm the transaction in your wallet whenever you are ready.');
  if(/insufficient funds|insufficient balance|exceeds balance|transfer amount exceeds/.test(raw))
    return M('Insufficient balance','You do not have enough to cover this trade plus the network fee.','Add more ETH to your wallet or lower the amount, then try again.');
  if(/slippage/.test(raw))
    return M('Price moved too much','The price shifted beyond your slippage tolerance before the trade could settle.','Increase your slippage tolerance or reduce the trade size, then try again.');
  if(/in_xfer|allowance|transferfrom|approval|approve/.test(raw))
    return M('Token approval needed','The token could not be transferred to the router.','Approve the token in your wallet first, then confirm the swap.');
  if(/eth_xfer|out_xfer/.test(raw))
    return M('Payout could not complete','The pool was unable to complete the payout for this trade.','Try a smaller amount, or try again in a moment.');
  if(/no_pool/.test(raw))
    return M('Liquidity not active yet','This token does not have an active Robinhood/WETH pool for the router yet.','Activate liquidity first, or refresh the token page if activation just completed.');
  if(/target_not_allowed|not_pm|zero_in|fee_too_high/.test(raw))
    return M('Swap route unavailable','This swap route is not available for this token right now.','Please try again later, or reach out to support if it keeps happening.');
  var reason='';var mm=full.match(/reason:\s*([^\n]+)/i);if(mm)reason=mm[1].trim();
  if(!reason)reason=(e&&e.shortMessage)?String(e.shortMessage):(full.split('\n')[0]||'Unexpected error');
  return M('Swap failed',reason.slice(0,180),'Please try again. If it keeps happening, try a smaller amount or refresh the page.');
};
window.AuronShowSwapError=window.AuronShowSwapError||function(el,e){
  if(typeof el==='string')el=document.getElementById(el);
  if(!el)return;
  if(!e){el.hidden=true;el.innerHTML='';return;}
  var i=window.AuronSwapError(e);
  el.innerHTML='<span class="swap-err-ic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 8v5"></path><path d="M12 16.4h.01"></path></svg></span><span class="swap-err-tx"><b>'+_esc(i.title)+'</b><span>'+_esc(i.message)+'</span><em>'+_esc(i.tip)+'</em></span>';
  el.hidden=false;
};
})();


/* ===== Auron notifications (toasts) - patch9 ===== */
(function(){
if(window.AuronNotify)return;
function _esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];});}
var CK='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>';
var AL='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 8v5"></path><path d="M12 16.4h.01"></path></svg>';
var IN='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v5"></path><path d="M12 7.6h.01"></path></svg>';
window.AuronNotify=function(o){
  o=o||{};var type=(o.type==='error')?'error':(o.type==='info'?'info':'success');
  var host=document.getElementById('auron-toasts');
  if(!host){host=document.createElement('div');host.id='auron-toasts';host.className='auron-toasts';document.body.appendChild(host);}
  var el=document.createElement('div');el.className='auron-toast '+type;
  var ic=type==='success'?CK:(type==='error'?AL:IN);
  var link=o.txHash?('<a class="at-link" href="https://robinhoodchain.blockscout.com/tx/'+_esc(o.txHash)+'" target="_blank" rel="noopener">View transaction</a>'):'';
  el.innerHTML='<span class="at-ic">'+ic+'</span><div class="at-tx"><b>'+_esc(o.title||'')+'</b>'+(o.message?'<span>'+_esc(o.message)+'</span>':'')+link+'</div><button class="at-x" type="button" aria-label="Dismiss">&times;</button>';
  host.appendChild(el);
  var done=false;var close=function(){if(done)return;done=true;el.classList.add('out');setTimeout(function(){if(el.parentNode)el.parentNode.removeChild(el);},260);};
  var x=el.querySelector('.at-x');if(x)x.onclick=close;
  requestAnimationFrame(function(){el.classList.add('in');});
  if(o.timeout!==0)setTimeout(close,o.timeout||6000);
  return close;
};
window.AuronNotifyError=function(e){var i=(window.AuronSwapError?AuronSwapError(e):{title:'Swap failed',message:''});return AuronNotify({type:'error',title:i.title,message:i.message,timeout:8000});};
})();

/* ---- global: Docs links always open in a separate new tab ---- */
(function(){function fixDocs(){try{var a=document.querySelectorAll('a[href*="/docs"]');for(var i=0;i<a.length;i++){a[i].setAttribute('target','_blank');a[i].setAttribute('rel','noopener');}}catch(e){}}if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',fixDocs);}else{fixDocs();}})();
