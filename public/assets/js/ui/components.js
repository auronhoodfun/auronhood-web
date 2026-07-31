/* ============================================================
   Auron — UI components
   Avatars, sparklines, rows, cards, table, grid, and column board.
   ============================================================ */
/* ---- avatar / sparkline ---- */
function avatar(t,cls='av'){
  if(t.image)return `<div class="${cls}" style="background-image:url('${t.image}')"></div>`;
  return `<div class="${cls} glass" style="--gh:${t.hue}"><span class="gtk">${(t.symbol||'?').slice(0,3)}</span></div>`;}
/* Sparkline from REAL prices actually read on-chain (not fabricated data).
   If price history is insufficient, sparkData returns null -> the sparkline is left empty. */
function sparkData(t){try{var addr=(t&&(t.address||t.id))||'';var hist=(window.AURON&&AURON.priceHistory)?AURON.priceHistory(addr):null;if(hist&&hist.length>=2)return hist.map(function(p){return +p.p||0;});}catch(e){}return null;}
function _spkSeed(s){s=String(s||'x');var h=2166136261>>>0;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;}
function _spkSynth(t){var seed=_spkSeed((t&&(t.address||t.id||t.symbol))||'x');var s=seed>>>0;function r(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;}var chg=+((t&&(t.h24!=null?t.h24:t.h6!=null?t.h6:t.h1))||0)||0;chg=Math.max(-70,Math.min(120,chg));var n=26,start=1,end=1+chg/100,a=[];for(var i=0;i<n;i++){var base=start+(end-start)*(i/(n-1));var amp=0.05*(1-Math.abs(i/(n-1)-0.5)*0.4);var noise=(r()-0.5)*amp*2;var v=base*(1+noise);if(i===0)v=start;if(i===n-1)v=end;if(v<0.02)v=0.02;a.push(v);}return a;}
function sparkline(t,w=78,h=28){var raw=sparkData(t);if(!raw||raw.length<2){return '<svg class="spark spark-empty" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true"></svg>';}const min=Math.min.apply(null,raw),max=Math.max.apply(null,raw),rng=(max-min)||1;const _d=raw[raw.length-1]-raw[0];const col=Math.abs(_d)<1e-12?'#8a94a6':(_d>0?'var(--green)':'var(--red)');const norm=raw.map(v=>3+(v-min)/rng*(h-6));let d='M0 '+norm[0].toFixed(1);norm.forEach((v,i)=>{if(i)d+=` L${(i*(w/(raw.length-1))).toFixed(1)} ${v.toFixed(1)}`;});return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none"><path d="${d}" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;}


/* ---- rows / cards ---- */
function tokenRow(tk){return `<a class="tr" href="/token?t=${tk.id}">${avatar(tk,'av round')}
  <div><div class="nm">${tk.name} ${(window.tokenTags?tokenTags(tk):(tk.auron?AUR_TAG:''))}</div><div class="sub">$${tk.symbol} · ${fmtUsd(tk.mc)} MC</div></div>
  ${sparkline(tk,64,26)}<div class="right"><div class="price">${fmtPrice(tk.price)}</div><div class="chg ${chgCls(tk.h24)}">${fmtChg(tk.h24)}</div></div>
  <button class="buy-mini" onclick="event.preventDefault();event.stopPropagation();openBuy('${tk.id}')">Buy</button></a>`;}
function trendCard(tk){return `<a class="tcard" data-k="${tk.id}" href="/token?t=${tk.id}">${avatar(tk,'av round')}
  <div><div class="nm">${tk.name} ${(window.tokenTags?tokenTags(tk):(tk.auron?AUR_TAG:''))}</div><div class="sub"><span class="muted">${fmtUsd(tk.mc)}</span> <span class="${chgCls(tk.h24)}">${fmtChg(tk.h24)}</span></div></div>
  <span class="sp">${sparkline(tk,78,34)}</span></a>`;}
function tableWrap(list,cs,wide){
  cs=cs||{};
  const ar=k=>cs.key===k?(cs.dir==='asc'?'<span class="sar on">↑</span>':'<span class="sar on">↓</span>'):'<span class="sar">↕</span>';
  const th=(k,label)=>`<th class="r sortable ${cs.key===k?'act':''}" onclick="event.stopPropagation();colSortClick('${k}')">${label} ${ar(k)}</th>`;
  const rows=list.map((t,i)=>`<tr data-k="${t.id}" onclick="location.href='/token?t=${t.id}'">
    <td class="mono dim">${i+1}</td>
    <td><div class="coincell">${avatar(t,'av sm round')}<div><div class="nm">${t.name} ${(window.tokenTags?tokenTags(t):(t.auron?AUR_TAG:''))}</div><div class="sub">$${t.symbol}</div></div></div></td>
    <td>${sparkline(t,74,30)}</td>
    <td class="r mono">${fmtUsd(t.mc)}</td>
    <td class="r mono dim">${fmtAge(t.ageMs)}</td>
    <td class="r mono">${fmtNum(t.txns)}</td>
    <td class="r mono">${fmtUsd(t.vol)}</td>
    <td class="r mono">${fmtNum(t.traders)}</td>
    <td class="r mono ${chgCls(t.h1)}">${fmtChg(t.h1)}</td>
    <td class="r mono ${chgCls(t.h6)}">${fmtChg(t.h6)}</td>
    <td class="r mono ${chgCls(t.h24)}">${fmtChg(t.h24)}</td>
    <td class="bc">${bornBadge(t)}</td>
    <td class="r"><button class="buybtn" onclick="event.stopPropagation();openBuy('${t.id}')">Buy</button></td></tr>`).join('');
  return `<div class="mk-table-wrap${wide?' wide-scroll':''}"><table class="mk${wide?' mk-wide':''}"><thead><tr>
    <th>#</th><th>Coin</th><th>Graph</th>${th('mc','MCap')}${th('ageMs','Age')}${th('txns','Txns')}${th('vol','24h Vol')}${th('traders','Traders')}${th('h1','1H')}${th('h6','6H')}${th('h24','24H')}<th class="bc">Born</th><th class="r">Buy</th>
  </tr></thead><tbody>${rows}</tbody></table></div>`;
}
function gridCard(t){const hasImg=!!t.image;
  return `<div class="gcard" data-k="${t.id}" onclick="location.href='/token?t=${t.id}'">
  <div class="gimg${hasImg?'':' glass'}" style="${hasImg?`background-image:url('${t.image}')`:`--gh:${t.hue}`}">${hasImg?'':`<span class="gimg-s">${(t.symbol||'?').slice(0,4)}</span>`}<span class="gborn">${bornBadge(t)}</span><button class="gbuy" onclick="event.stopPropagation();openBuy('${t.id}')">Buy</button></div>
  <div class="gbody"><div class="gnm"><span class="gnm-t">${t.name}</span>${t.official&&window.verifiedCheck?verifiedCheck(14):''}${String(t.name||'').toLowerCase()===String(t.symbol||'').toLowerCase()?'':` <span class="gsym">$${t.symbol}</span>`}</div>
  <div class="gmc">${fmtUsd(t.mc)} <span class="${chgCls(t.h24)}">${fmtChg(t.h24)}</span></div></div></div>`;}


/* ---- 3-column board cards + FLIP reorder ---- */
function colRow(t,opts){opts=opts||{};const hasImg=!!t.image;
  const av=hasImg?`<span class="cav" style="background-image:url('${t.image}')"></span>`:`<span class="cav glass" style="--gh:${t.hue}"><span class="gtk">${(t.symbol||'?').slice(0,4)}</span></span>`;
  const ageOn=opts.age==='live'||opts.age==='static';
  const ageSpan=ageOn?`<span class="cs-age"${opts.age==='live'?' data-live="1"':''} data-age="${+t.ageMs||Date.now()}">${fmtAge(t.ageMs)}</span>`:'';
  return `<a class="crow" data-k="${t.id}" href="/token?t=${t.id}">
    <span class="cthumb">${av}</span>
    <span class="cmain"><span class="cnm"><span class="cnm-t">${t.name}</span>${t.official&&window.verifiedCheck?verifiedCheck(13):''}<span class="cborn">${bornBadge(t)}</span></span><span class="ctk">$${t.symbol}</span></span>
    <span class="cstat">
      <span class="cstat-row"><span class="cs-l">MC</span><span class="cs-v">${fmtUsd(t.mc)}</span></span>
      <span class="cstat-row">${ageSpan}<span class="cs-l">VOL</span><span class="cs-v">${fmtUsd(t.vol)}</span></span>
    </span>
    <button class="cbuy" onclick="event.preventDefault();event.stopPropagation();openBuy('${t.id}')">Buy</button></a>`;}
function colList(arr,empty,opts){return arr&&arr.length?arr.map(x=>colRow(x,opts)).join(''):`<div class="cempty">${empty||'—'}</div>`;}
function flipRender(container,html){
  if(!container)return;
  const prev=new Map();
  [...container.querySelectorAll('[data-k]')].forEach(el=>prev.set(el.getAttribute('data-k'),el.getBoundingClientRect()));
  container.innerHTML=html;
  if(!('animate'in Element.prototype))return;
  [...container.querySelectorAll('[data-k]')].forEach(el=>{
    const k=el.getAttribute('data-k');const old=prev.get(k);const now=el.getBoundingClientRect();
    if(old){const dx=old.left-now.left,dy=old.top-now.top;if(dx||dy)el.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:460,easing:'cubic-bezier(.4,0,.2,1)'});}
    else{el.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:340,easing:'ease'});}
  });
}

/* ---- skeleton placeholders (neutral grey shimmer; shown while live data loads,
   so a view never flashes a spinner or empty text — it looks pre-loaded) ---- */
function skelCardHtml(){return '<div class="gcard skel-card"><div class="gimg skel-box"></div><div class="gbody"><span class="skel skel-line" style="width:70%"></span><span class="skel skel-line" style="width:45%"></span></div></div>';}
function skelGrid(n){n=n||12;let s='';for(let i=0;i<n;i++)s+=skelCardHtml();return '<div class="mk-grid">'+s+'</div>';}
function skelTrend(){return '<div class="tcard skel-card"><span class="skel skel-av"></span><div><span class="skel skel-line" style="width:64%"></span><span class="skel skel-line" style="width:40%"></span></div></div>';}


/* ---- compact professional list card (uifix: card view) ---- */
function _auronNum(v){
  if(v==null||v==='')return null;
  if(typeof v==='string')v=v.replace('%','').trim();
  var n=parseFloat(v);
  return isFinite(n)?n:null;
}
function _auronPctText(n){
  n=_auronNum(n);
  if(n==null)return '\u2014';
  n=Math.round(n*100)/100;
  var s=String(n);
  if(s.indexOf('.')>=0)s=s.replace(/0+$/,'').replace(/\.$/,'');
  return s+'%';
}
function tokenCreatorFee(t){
  t=t||{};
  var bpsKeys=['creatorFeeBps','routerFeeBps','feeBps','tradingFeeBps','royaltyBps'];
  for(var i=0;i<bpsKeys.length;i++){
    var b=_auronNum(t[bpsKeys[i]]);
    if(b!=null)return _auronPctText(b/100);
  }
  var pctKeys=['creatorFee','creatorFeePercent','creatorFeePct','fee','baseFee','tradingFee','royalty'];
  for(var j=0;j<pctKeys.length;j++){
    var p=_auronNum(t[pctKeys[j]]);
    if(p!=null)return _auronPctText(p);
  }
  if(t.token&&typeof t.token==='object'){
    var tp=tokenCreatorFee(t.token);
    if(tp!=='\u2014')return tp;
  }
  if(t.collection&&typeof t.collection==='object'){
    var cp=tokenCreatorFee(t.collection);
    if(cp!=='\u2014')return cp;
  }
  return '\u2014';
}
function tokenStatusText(t){
  t=t||{};
  if(t.cardStatus)return String(t.cardStatus);
  if(t.status)return String(t.status);
  if(t.auronhood){
    if(t.mainnetTokenAddress||t.launchStage==='MAINNET_LIVE')return 'Mainnet';
    var end=+t.testnetEndsAt||0;
    if(end&&Date.now()>=end)return 'Ready';
    return 'Live';
  }
  if(t.bonding||t.origin==='nft-bonding'||t.collectionSlug||t.collectionName)return t.graduated===true?'Bonded':'Bonding';
  return 'Trading';
}
function tokenCard(t){
  t=t||{};
  var hasImg=!!(t&&t.image);
  var av=hasImg?'<span class="tc-av" style="background-image:url(\''+t.image+'\')"></span>':'<span class="tc-av glass" style="--gh:'+(t.hue||210)+'">'+String(t.symbol||'?').slice(0,3)+'</span>';
  var sameName=String(t.name||'').toLowerCase()===String(t.symbol||'').toLowerCase();
  var tags=(window.tokenTags?tokenTags(t):(t.auron?AUR_TAG:''));
  var addr=String(t.address||t.id||'');
  var shortAddr=addr.length>13?(addr.slice(0,7)+'\u2026'+addr.slice(-5)):addr;
  var status=tokenStatusText(t);
  var fee=tokenCreatorFee(t);
  var verBadge=''; /* ROBINHOOD FIX: internal version labels (V19/V20) are never shown to the public */
  return '<div class="tok-card tok-card-rich'+(t.auron?' auron':'')+'" data-k="'+(t.id||t.address||'')+'" onclick="location.href=\'/token?t='+(t.id||t.address||'')+'\'">'
    +'<div class="tcr-head">'+av
    +'<div class="tcr-id"><div class="tcr-nm"><span class="tcr-name">'+(t.name||'')+'</span>'+(sameName?'':'<span class="tcr-sym">$'+(t.symbol||'')+'</span>')+'</div>'
    +'<div class="tcr-badges"><span class="tc-badge tc-trading">Trading</span>'+verBadge+tags+'</div></div></div>'
    +(addr?'<div class="tcr-addr"><span class="tcr-addr-t">'+shortAddr+'</span><button class="tcr-copy" onclick="event.stopPropagation();navigator.clipboard&&navigator.clipboard.writeText(\''+addr+'\');this.classList.add(\'ok\')" title="Copy address"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg></button></div>':'')
    +'<div class="tcr-metrics"><div class="tcr-m"><label>PRICE</label><b>'+fmtPrice(t.price)+'</b></div><div class="tcr-m"><label>LIQUIDITY</label><b>'+fmtUsd(t.liq)+'</b></div><div class="tcr-m"><label>MARKET CAP</label><b>'+fmtUsd(t.mc)+'</b></div></div>'
    +'<div class="tcr-foot"><div class="tcr-m"><label>STATUS</label><b>'+status+'</b></div><div class="tcr-m"><label>CREATOR FEE</label><b>'+fee+'</b></div><button class="tc-buy tcr-buy" onclick="event.stopPropagation();openBuy(\''+(t.id||t.address||'')+'\')">Buy</button></div></div>';
}
function launchTableWrap(list){
  list=(list||[]).slice();
  const rows=list.map((t,i)=>`<tr data-k="${t.id}" onclick="location.href='/token?t=${t.id}'">
    <td class="mono dim">${i+1}</td>
    <td><div class="coincell">${avatar(t,'av sm round')}<div><div class="nm">${t.name} ${(window.tokenTags?tokenTags(t):(t.auron?AUR_TAG:''))}</div><div class="sub">$${t.symbol} · ${(t.official?'Official':'Public')} launch</div></div></div></td>
    <td>${sparkline(t,74,30)}</td>
    <td class="r mono">${fmtPrice(t.price)}</td>
    <td class="r mono">${fmtUsd(t.mc)}</td>
    <td class="r mono">${fmtUsd(t.vol)}</td>
    <td class="r mono dim">${fmtAge(t.createdMs||t.ageMs)}</td>
    <td class="r mono">${fmtNum(t.txns)}</td>
    <td class="r mono">${t.supply!=null?fmtNum(+t.supply):'—'}</td>
    <td class="r mono">${t.onchain?'On-chain':'Saved'}</td>
    <td class="r"><button class="buybtn" onclick="event.stopPropagation();openBuy('${t.id}')">Buy</button></td></tr>`).join('');
  return `<div class="mk-table-wrap wide-scroll"><table class="mk mk-wide"><thead><tr>
    <th>#</th><th>Coin</th><th>Graph</th><th class="r">Price</th><th class="r">MCap</th><th class="r">Vol</th><th class="r">Age</th><th class="r">Txns</th><th class="r">Supply</th><th class="r">Launch</th><th class="r">Buy</th>
  </tr></thead><tbody>${rows||'<tr><td colspan="11" class="dim" style="padding:18px;text-align:center">No launchpad tokens yet.</td></tr>'}</tbody></table></div>`;
}
if(typeof window!=='undefined'){window.tokenCard=tokenCard;window.tokenCreatorFee=tokenCreatorFee;window.tokenStatusText=tokenStatusText;}
if(typeof window!=='undefined'){window.launchTableWrap=launchTableWrap;}
