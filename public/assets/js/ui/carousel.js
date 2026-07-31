/* ============================================================
   Auron — Featured carousel
   Auto-rotating featured token carousel.
   ============================================================ */
/* ---- featured carousel (per-slide, OpenSea-style) ---- */
function mountCarousel(elId,tokens){
  const root=$('#'+elId);if(!root||!tokens.length)return;
  root.innerHTML=`<button class="car-nav prev" aria-label="prev"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M15 5l-7 7 7 7"/></svg></button>
    <div class="car-viewport"><div class="car-track"></div></div>
    <button class="car-nav next" aria-label="next"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M9 5l7 7-7 7"/></svg></button>
    <div class="car-dots"></div>`;
  const track=$('.car-track',root);
  track.innerHTML=tokens.map((tk,i)=>{const bg=tk.image?`background-image:url('${tk.image}')`:`background:linear-gradient(150deg,hsl(${tk.hue},75%,52%),hsl(${tk.hue2},70%,30%))`;
    return `<a class="ccard" href="/token?t=${tk.id}"><div class="img" style="${bg}"><span class="rank">#${i+1}</span>${tk.image?'':`<span class="sym">${tk.symbol.slice(0,4)}</span>`}</div>
    <div class="meta"><div class="nm"><span class="nm-t">${tk.name}</span>${(window.tokenTags?tokenTags(tk):(tk.auron?AUR_TAG:''))}</div><div class="vals"><span class="muted">${fmtUsd(tk.mc)}</span><span class="${chgCls(tk.h24)}">${fmtChg(tk.h24)}</span></div></div></a>`;}).join('');
  let idx=0;
  function step(){const card=$('.ccard',track);if(!card)return 1;return card.getBoundingClientRect().width+14;}
  function perView(){return Math.max(1,Math.round($('.car-viewport',root).getBoundingClientRect().width/step()));}
  function maxIdx(){return Math.max(0,tokens.length-perView());}
  function dots(){const m=maxIdx();const d=$('.car-dots',root);d.innerHTML='';for(let i=0;i<=m;i++){const b=document.createElement('i');if(i===idx)b.className='on';b.onclick=()=>go(i);d.appendChild(b);}}
  function go(i){idx=i<0?maxIdx():(i>maxIdx()?0:i);track.style.transform=`translateX(${-idx*step()}px)`;dots();}
  $('.car-nav.next',root).onclick=()=>go(idx+1);$('.car-nav.prev',root).onclick=()=>go(idx-1);
  dots();go(0);
  let timer=setInterval(()=>go(idx+1),3800);
  root.onmouseenter=()=>clearInterval(timer);root.onmouseleave=()=>{clearInterval(timer);timer=setInterval(()=>go(idx+1),3800);};
  window.addEventListener('resize',()=>go(Math.min(idx,maxIdx())));
}

