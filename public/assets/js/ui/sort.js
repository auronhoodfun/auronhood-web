/* ============================================================
   Auron — Sorting
   Sort options, sort logic, and the sort menu.
   ============================================================ */
/* ---- sort ---- */
const SORTS=[['trending','Trending'],['movers','Biggest Movers'],['new','Newly Created'],['last','Last Traded'],['mc','Highest Market Cap'],['vol','Highest Volume'],['liq','Most Liquidity']];
function sortTokens(a,k){const t=[...a];switch(k){case 'movers':return t.sort((x,y)=>y.h24-x.h24);case 'new':return t.sort((x,y)=>y.ageMs-x.ageMs);case 'last':return t.sort((x,y)=>y.txns-x.txns);case 'mc':return t.sort((x,y)=>y.mc-x.mc);case 'vol':return t.sort((x,y)=>y.vol-x.vol);case 'liq':return t.sort((x,y)=>y.liq-x.liq);default:return t;}}
function openSortMenu(anchor,current,cb){let s=$('#sortSheet');if(!s){s=document.createElement('div');s.id='sortSheet';s.className='sheet';document.body.appendChild(s);}s.innerHTML=SORTS.map(o=>`<button class="it ${o[0]===current?'sel':''}" data-k="${o[0]}">${o[1]}</button>`).join('');$$('.it',s).forEach(b=>b.onclick=()=>{cb(b.dataset.k);s.classList.remove('open');});const open=s.classList.contains('open');$$('.sheet').forEach(x=>x.classList.remove('open'));if(!open){const r=anchor.getBoundingClientRect();s.style.left=Math.min(r.left,window.innerWidth-230)+'px';s.style.top=(r.bottom+8)+'px';s.style.bottom='auto';s.classList.add('open');}}

