/* ============================================================
   Auron — Boot
   Initialises theme + chrome, wires events, and exposes globals. Load LAST.
   ============================================================ */
/* ---- boot ---- */
initTheme();
function boot(){ensureChrome();renderChrome();watchFooter();}
if(document.readyState!=='loading')boot();else document.addEventListener('DOMContentLoaded',boot);


/* ---- instant hover tooltip (no native title delay) ---- */
(function(){
  let tip=null;
  function box(){if(!tip){tip=document.createElement('div');tip.className='tip-pop';document.body.appendChild(tip);}return tip;}
  function place(a){const b=box();b.textContent=a.getAttribute('data-tip')||'';const r=a.getBoundingClientRect();b.style.left=(r.left+r.width/2)+'px';b.style.top=(r.top-9)+'px';b.classList.add('on');}
  document.addEventListener('mouseover',function(e){const a=e.target.closest&&e.target.closest('[data-tip]');if(a)place(a);});
  document.addEventListener('mouseout',function(e){const a=e.target.closest&&e.target.closest('[data-tip]');if(!a||!tip)return;if(e.relatedTarget&&a.contains(e.relatedTarget))return;tip.classList.remove('on');}, true);
  document.addEventListener('scroll',function(){if(tip)tip.classList.remove('on');},true);
})();

window.baseSVG=baseSVG;window.colRow=colRow;window.colList=colList;window.flipRender=flipRender;
