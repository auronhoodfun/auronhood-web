/* ============================================================
   Auron — Theme + language
   Light / dark theme, language switch, and translation strings.
   ============================================================ */
/* ---- theme & lang (Light + Dark only, default Light) ---- */
function setTheme(t){if(t!=='light'&&t!=='dark')t='light';
  try{var h=document.documentElement;h.classList.add('theme-anim');h.setAttribute('data-theme',t);clearTimeout(window.__themeAnimT);window.__themeAnimT=setTimeout(function(){h.classList.remove('theme-anim');},260);}catch(e){document.documentElement.setAttribute('data-theme',t);}
  LS.setItem('auron-theme',t);$$('.theme-mark').forEach(e=>e.classList.toggle('on',e.dataset.theme===t));}
function initTheme(){let t=LS.getItem('auron-theme');if(t==='rare')t='dark';setTheme(t||'dark');}
let LANG=LS.getItem('auron-lang')||'en';
function t(k){return (window.AURON_I18N[LANG]||window.AURON_I18N.en)[k]||k;}
function setLang(l){LANG=l;LS.setItem('auron-lang',l);$$('.lang-mark').forEach(e=>e.classList.toggle('on',e.dataset.lang===l));renderChrome();if(window.onLangChange)window.onLangChange();}


window.AURON_I18N={
  en:{explore:'Explore',drops:'Drops',airdrop:'Airdrop',portfolio:'Portfolio',create:'Create Token',
      home:'Home',wallet:'Wallet',connect:'Connect Wallet',search:'Search tokens, address…',docs:'Docs',settings:'Settings',help:'Help',
      markets:'Markets',trending:'Trending Tokens',trendingSub:'Top movers right now',featured:'Featured',featuredSub:'Live on Robinhood',
      all:'All',auronOnly:'Auron Only',
      newlyCreated:'Newly Created',auronMovers:'Auron Token Movers',trends24:'24H Trends',migrated:'Migrated',
      buy:'Buy',sell:'Sell',support:'Support',
      live:'LIVE',baseNetwork:'Robinhood Network',terms:'Terms',privacy:'Privacy',gas:'Gas',builtOnBase:'BUILT ON ROBINHOOD',
      contractAddress:'Contract Address',creator:'Creator',copy:'Copy'},
  zh:{explore:'探索',drops:'新发布',airdrop:'空投',portfolio:'资产',create:'创建代币',
      home:'首页',wallet:'钱包',connect:'连接钱包',search:'搜索代币、地址…',docs:'文档',settings:'设置',help:'帮助',
      markets:'市场',trending:'热门代币',trendingSub:'当前涨幅榜',featured:'精选',featuredSub:'Robinhood 实时',
      all:'全部',auronOnly:'仅 Auron',
      newlyCreated:'最新创建',auronMovers:'Auron 代币动态',trends24:'24小时热门',migrated:'已迁移',
      buy:'买入',sell:'卖出',support:'支持',
      live:'实时',baseNetwork:'Robinhood 网络',terms:'条款',privacy:'隐私',gas:'Gas 费',builtOnBase:'构建于 ROBINHOOD',
      contractAddress:'合约地址',creator:'创建者',copy:'复制'},
  pt:{explore:'Explorar',drops:'Lançamentos',airdrop:'Airdrop',portfolio:'Portfólio',create:'Criar Token',
      home:'Início',wallet:'Carteira',connect:'Conectar Carteira',search:'Buscar tokens, endereço…',docs:'Documentação',settings:'Configurações',help:'Ajuda',
      markets:'Mercados',trending:'Tokens em Alta',trendingSub:'Maiores altas agora',featured:'Destaques',featuredSub:'Ao vivo na Robinhood',
      all:'Todos',auronOnly:'Apenas Auron',
      newlyCreated:'Recém-criados',auronMovers:'Movimentos de Tokens Auron',trends24:'Tendências 24H',migrated:'Migrado',
      buy:'Comprar',sell:'Vender',support:'Suporte',
      live:'AO VIVO',baseNetwork:'Rede Robinhood',terms:'Termos',privacy:'Privacidade',gas:'Gás',builtOnBase:'FEITO NA ROBINHOOD',
      contractAddress:'Endereço do Contrato',creator:'Criador',copy:'Copiar'}
};

/* ============================================================
   Auron — full-page translator (zh / pt).
   Translates visible text nodes + placeholder/title/aria-label/alt
   attributes using window.AURON_PHRASES. Numbers, prices, tickers and
   wallet addresses stay unchanged. Originals are cached so switching
   back to English restores the page. Re-runs on SPA nav + dynamic DOM.
   ============================================================ */
(function(){
  var IDX={zh:0,pt:1};
  var ATTRS=['placeholder','title','aria-label','alt'];
  var SKIP={SCRIPT:1,STYLE:1,NOSCRIPT:1,CODE:1,PRE:1,TEXTAREA:1};
  var origText=new WeakMap(), origAttr=new WeakMap();
  function dict(){return window.AURON_PHRASES||{};}
  function tr(s){var d=dict()[s];if(!d)return null;var i=IDX[LANG];if(i==null)return null;var v=d[i];return (v&&v!==s)?v:null;}
  function hasLetters(s){return /[A-Za-z]/.test(s);}   // no latin letters -> number/price/address -> leave as-is
  function doText(n){
    var raw=n.nodeValue;if(raw==null)return;var s=raw.trim();if(!s)return;
    if(LANG==='en'){if(origText.has(n)){n.nodeValue=origText.get(n);origText.delete(n);}return;}
    if(!hasLetters(s))return;
    var t=tr(s);if(t==null)return;
    if(!origText.has(n))origText.set(n,raw);
    n.nodeValue=raw.replace(s,t);
  }
  function doAttrs(el){
    if(!el||el.nodeType!==1||!el.getAttribute)return;
    var store=origAttr.get(el);
    for(var i=0;i<ATTRS.length;i++){var a=ATTRS[i];if(!el.hasAttribute(a))continue;
      var raw=el.getAttribute(a),s=(raw||'').trim();if(!s)continue;
      if(LANG==='en'){if(store&&(a in store)){el.setAttribute(a,store[a]);}continue;}
      if(!hasLetters(s))continue;var t=tr(s);if(t==null)continue;
      if(!store){store={};origAttr.set(el,store);}
      if(!(a in store))store[a]=raw;
      el.setAttribute(a,t);
    }
  }
  function walk(root){
    if(!root)return;
    try{
      if(root.nodeType===1)doAttrs(root);
      var tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:function(n){
        var p=n.parentNode;return (p&&SKIP[p.nodeName])?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;}});
      var list=[],n;while(n=tw.nextNode())list.push(n);
      for(var i=0;i<list.length;i++)doText(list[i]);
      if(root.querySelectorAll){var els=root.querySelectorAll('['+ATTRS.join('],[')+']');for(var j=0;j<els.length;j++)doAttrs(els[j]);}
    }catch(e){}
  }
  var timer=null;
  function run(){if(timer)clearTimeout(timer);timer=setTimeout(function(){walk(document.body);},20);}
  window.translateDOM=walk;window.translatePage=run;
  window.onLangChange=run;                 // invoked by setLang()
  var obs=new MutationObserver(function(){if(LANG!=='en')run();});
  function start(){try{if(document.body)obs.observe(document.body,{childList:true,subtree:true});}catch(e){} if(LANG!=='en')run();}
  if(document.readyState!=='loading')start();else document.addEventListener('DOMContentLoaded',start);
})();
