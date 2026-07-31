/* ============================================================
   Auron — App chrome
   Sidebar, topbar, mobile bar, footer, status bar, and sheets.
   ============================================================ */
/* ---- chrome ---- */
function ensureChrome(){
  if(!$('#sidebar')){const s=document.createElement('aside');s.id='sidebar';s.className='sidebar';document.body.prepend(s);}
  if(!$('#topbar')){const h=document.createElement('header');h.id='topbar';h.className='topbar';document.body.prepend(h);}
  if(!$('#mobileDiscoverTabs')){const mt=document.createElement('nav');mt.id='mobileDiscoverTabs';mt.className='mobile-discover-tabs';const main=document.querySelector('main.wrap')||document.querySelector('main');const top=$('#topbar');if(main&&main.parentNode)main.parentNode.insertBefore(mt,main);else if(top)top.insertAdjacentElement('afterend',mt);}
  if(!$('#mobilebar')){const m=document.createElement('nav');m.id='mobilebar';m.className='mobile-bar';document.body.appendChild(m);}
  if(!$('#footer')){const f=document.createElement('footer');f.id='footer';const mb=$('#mobilebar');document.body.insertBefore(f,mb);}
}
function sideItem(ic,label,href,active,onclick){return `<a class="side-item ${active?'active':''}" href="${href}" ${onclick?`onclick="${onclick}"`:''}>${IC[ic]}<span class="lbl">${label}</span></a>`;}
function renderChrome(){
  const page=document.body.dataset.page||'';
  const sb=$('#sidebar');
  if(sb)sb.innerHTML=`
    <a class="side-brand" href="/index">${logoSVG(30)}<span class="lbl">Auronhood</span></a>
    <nav class="side-nav">
      ${sideItem('airdrop',t('airdrop'),'/airdrop',page==='airdrop')}
      ${sideItem('swap','Instant Swap','#',false,'openSwap();return false')}
      ${sideItem('portfolio',t('portfolio'),'/portfolio',page==='portfolio')}
      ${sideItem('create',t('create'),'#',false,'openCreate();return false')}
      ${sideItem('nft','Create NFT','/create-nft',page==='create-nft'&&!/[?&]tab=mine/.test(location.search))}
      ${sideItem('bag','My Collection','/create-nft?tab=mine',page==='create-nft'&&/[?&]tab=mine/.test(location.search))}
    </nav>
    <div class="side-foot">
      <div class="side-div"></div>
      ${sideItem('docs',t('docs'),'/docs',page==='docs')}
      ${sideItem('settings',t('settings'),'#',false,"toggleSheet('themeSheet',this);return false")}
      ${sideItem('help',t('help'),'#',false,'openSupport();return false')}
      ${sideItem('github','GitHub','https://x.com/auronhood',false,"window.open('https://x.com/auronhood','_blank','noopener');return false")}
      <a class="side-item danger" data-auth="connected" href="#" onclick="walletLogout();return false">${IC.wlogout}<span class="lbl">Log Out</span></a>
    </div>`;
  const tb=$('#topbar');
  if(tb)tb.innerHTML=`<div class="topbar-inner">
    <button class="burger" onclick="toggleSidebar()" aria-label="Menu">${IC.menu}</button>
    <a class="topbrand" href="/index">${logoSVG(26)}<span>Auronhood</span></a>
    <nav class="top-tabs">
      <a href="/index" class="${page==='explore'?'on':''}">Explore</a>
      <a href="/tokens" class="${page==='tokens'?'on':''}">Tokens</a>
      <a href="/collections" class="${page==='collections'?'on':''}">NFTs</a>
    </nav>
    <div class="grow"></div>
    <label class="search" id="topSearchWrap">${IC.search}<input id="topSearchInput" placeholder="${t('search')}" autocomplete="off" oninput="auronSearchInput(this.value)" onfocus="auronSearchOpen()" onkeydown="auronSearchKey(event)"><span class="kbd" id="topSearchKbd">/</span></label>
    <div class="grow"></div>
    <div class="create-wrap">
      <button class="create-btn desktop-only" onclick="createMenuToggle(event)"><span>Create</span>${IC.chevd}</button>
      <div class="wallet-menu create-menu" id="createMenu">
        <a class="wm-item" href="#" onclick="closeCreateMenu();openCreate();return false">${IC.coin}<span>Create Token</span></a>
        <a class="wm-item" href="/create-nft">${IC.nft}<span>Create NFT</span></a>
      </div>
    </div>
    <div id="walletSlot" class="wallet-slot"></div>
  </div>`;
  const mt=$('#mobileDiscoverTabs');
  if(mt)mt.innerHTML=`
    <a href="/index" class="${page==='explore'?'on':''}">${IC.explore}<span>Explore</span></a>
    <a href="/tokens" class="${page==='tokens'?'on':''}">${IC.coin}<span>Tokens</span></a>
    <a href="/collections" class="${page==='collections'?'on':''}">${IC.nft}<span>NFTs</span></a>
    <a href="#" class="${/^create/.test(page)?'on':''}" onclick="openCreateChoice();return false">${IC.create}<span>Create</span></a>`;
  const mb=$('#mobilebar');
  if(mb)mb.innerHTML=`
    <a href="/index" class="${page==='explore'?'active':''}">${IC.home}${t('home')}</a>
    <a href="/airdrop" class="${page==='airdrop'?'active':''}">${IC.airdrop}<span>Airdrop</span></a>
    <a href="#" class="plus" onclick="openCreateChoice();return false" style="display:flex;align-items:center;justify-content:center">${IC.plus}</a>
    <a href="/portfolio" class="${page==='portfolio'?'active':''}">${IC.wallet}${t('wallet')}</a>
    <a href="#" onclick="toggleSheet('themeSheet',this);return false">${IC.settings}${t('settings')}</a>`;
  const f=$('#footer');
  if(f)f.innerHTML='';
  renderStatusBar();renderSheets();renderSupport();if(window.renderWallet)renderWallet();
}
function renderStatusBar(){
  let sb=$('#statusbar');if(!sb){sb=document.createElement('div');sb.id='statusbar';sb.className='statusbar';document.body.appendChild(sb);}
  sb.innerHTML=`
    <div class="sb-group">
      <span class="sb-item" style="color:var(--txt)"><span class="live"></span> ${t('live')}</span>
      <span class="sb-item sb-chain">${baseSVG(14)}<span>Robinhood Chain</span></span>
      <a class="sb-item" href="/terms">${t('terms')}</a>
      <a class="sb-item" href="/privacy">${t('privacy')}</a>
    </div>
    <div class="sb-group">
      <span class="sb-eth" id="ethPrice">${ethSVG(13)} $—</span>
      <span class="sb-eth" id="ethGas" title="${t('gas')}">${IC.gas} —</span>
      <span class="sb-sep"></span>
      <div class="sb-toggles">
        <button class="theme-mark" data-theme="light" title="Light" onclick="setTheme('light');renderSheets()">${IC.sun}</button>
        <button class="theme-mark" data-theme="dark" title="Dark" onclick="setTheme('dark');renderSheets()">${IC.moon}</button>
      </div>
      <div class="sb-lang">
        <button class="lang-mark" data-lang="en" onclick="setLang('en')">EN</button>
        <button class="lang-mark" data-lang="zh" onclick="setLang('zh')">中</button>
      </div>
      <span class="sb-item sb-copy">© 2026 AURON</span>
    </div>`;
  setTheme(LS.getItem('auron-theme')||'dark');
  $$('.lang-mark').forEach(e=>e.classList.toggle('on',e.dataset.lang===LANG));
  fetchEth();fetchGas();
}
function renderSheets(){
  let s=$('#themeSheet');const wasOpen=s&&s.classList.contains('open');
  if(!s){s=document.createElement('div');s.id='themeSheet';document.body.appendChild(s);}
  s.className='sheet settings'+(wasOpen?' open':'');
  const cur=document.documentElement.getAttribute('data-theme')||'light';
  const next=cur==='light'?'dark':'light';
  const tLabel=cur==='light'?'Switch to Dark Mode':'Switch to Light Mode';
  const tIcon=cur==='light'?IC.moon:IC.sun;
  s.innerHTML=`
    <a class="it" data-auth="connected" href="/portfolio">${IC.wuser} My Profile</a>
    <button class="it danger" data-auth="connected" style="color:var(--red)" onclick="walletLogout()">${IC.wlogout} Log Out</button>
    <div class="sh-div" data-auth="connected"></div>
    <button class="it" onclick="setTheme('${next}');renderSheets()">${tIcon} ${tLabel}</button>
    <div class="sh-div"></div>
    <div class="sh-head">${IC.globe} Language</div>
    <button class="it ${LANG==='en'?'sel':''}" onclick="setLang('en')"><span class="lflag">EN</span> English</button>
    <button class="it ${LANG==='zh'?'sel':''}" onclick="setLang('zh')"><span class="lflag">中</span> Chinese</button>
    <button class="it ${LANG==='pt'?'sel':''}" onclick="setLang('pt')"><span class="lflag">PT</span> Portuguese</button>
    <div class="sh-div"></div>
    <div class="sh-head">${IC.docs} Learn</div>
    <a class="it" href="/docs">${IC.docs} Docs <span class="ext">↗</span></a>
    <button class="it" onclick="openSupport()">${IC.help} Support</button>
    <div class="sh-div"></div>
    <div class="sh-head">${IC.social} Social</div>
    <a class="it" href="https://x.com/auronhood" target="_blank" rel="noopener">${IC.x} X / Twitter <span class="ext">↗</span></a>
    <a class="it" href="https://x.com/auronhood" target="_blank" rel="noopener">${IC.coin} Auron Token Official <span class="ext">↗</span></a>`;
  try{if(window.AuronSyncWalletUI)AuronSyncWalletUI();}catch(e){}
}
function toggleSheet(id,anchor){const s=$('#'+id);if(!s)return;const open=s.classList.contains('open');$$('.sheet').forEach(x=>x.classList.remove('open'));if(!open){const r=anchor.getBoundingClientRect();s.style.left=Math.max(12,Math.min(r.left,window.innerWidth-290))+'px';s.style.bottom=(window.innerHeight-r.top+8)+'px';s.style.top='auto';s.classList.add('open');}}
document.addEventListener('click',e=>{if(!e.target.closest('.sheet')&&!e.target.closest('[onclick*=toggleSheet]')&&!e.target.closest('#sortBtn'))$$('.sheet').forEach(x=>x.classList.remove('open'));});

function createMenuToggle(e){if(e){e.stopPropagation();e.preventDefault();}var m=$('#createMenu');if(m)m.classList.toggle('open');}
function closeCreateMenu(){var m=$('#createMenu');if(m)m.classList.remove('open');}
window.createMenuToggle=createMenuToggle;window.closeCreateMenu=closeCreateMenu;
document.addEventListener('click',function(e){var m=$('#createMenu');if(!m||!m.classList.contains('open'))return;if(!e.target.closest||!e.target.closest('.create-wrap'))m.classList.remove('open');});
/* Auron SPA patch: airdrop now navigates through the SPA router (hard-nav override removed) */
function toggleSidebar(){const sb=$('#sidebar');if(!sb)return;let bd=$('#sideBackdrop');if(!bd){bd=document.createElement('div');bd.id='sideBackdrop';bd.className='side-backdrop';bd.onclick=toggleSidebar;document.body.appendChild(bd);}const open=sb.classList.toggle('open');bd.classList.toggle('open',open);}
function openCreateChoice(){
  var o=$('#createChoice');
  if(!o){
    o=document.createElement('div');
    o.id='createChoice';
    o.className='create-choice-overlay';
    o.innerHTML='<div class="create-choice">'+
      '<div class="cc-head"><b>Create</b><button type="button" class="icon-btn" onclick="closeCreateChoice()">'+IC.close+'</button></div>'+
      '<button type="button" class="cc-option" onclick="closeCreateChoice();openCreate();">'+IC.coin+'<span><b>Create Token</b><em>Launch a token on Robinhood Chain</em></span></button>'+
      '<a class="cc-option" href="/create-nft" onclick="closeCreateChoice()">'+IC.nft+'<span><b>Create NFT</b><em>Turn NFTs into tokens</em></span></a>'+
    '</div>';
    o.addEventListener('click',function(e){if(e.target===o)closeCreateChoice();});
    document.body.appendChild(o);
  }
  o.classList.add('open');
}
function closeCreateChoice(){var o=$('#createChoice');if(o)o.classList.remove('open');}
window.openCreateChoice=openCreateChoice;window.closeCreateChoice=closeCreateChoice;

async function fetchEth(){const el=$('#ethPrice');try{const U='https://'+'api.coinbase.com/v2/prices/ETH-USD/spot';const r=await fetch(U,{cache:'no-store'});const j=await r.json();const amt=+j.data.amount;if(!(amt>0))throw 0;window.AuronEthUsd=function(){return amt;};if(el)el.innerHTML=`${ethSVG(13)} $${amt.toLocaleString('en-US',{maximumFractionDigits:2})}`;window.__ethFail=0;}catch(e){window.__ethFail=(window.__ethFail||0)+1;if(!window.AuronEthUsd)window.AuronEthUsd=function(){return 1577;};if(el)el.innerHTML=`${ethSVG(13)} $${window.AuronEthUsd().toLocaleString('en-US',{maximumFractionDigits:2})}`;if(window.__ethFail>=2&&window.__ethTimer){clearInterval(window.__ethTimer);window.__ethTimer=null;}}}
window.__ethTimer=setInterval(fetchEth,30000);fetchEth();
async function fetchGas(){const el=$('#ethGas');if(!el)return;const C=window.AURON_WALLET_CFG&&window.AURON_WALLET_CFG.chain;const RPCS=[(C&&C.rpcUrl)||'https://rpc.mainnet.chain.robinhood.com'];for(const R of RPCS){try{const r=await fetch(R,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_gasPrice',params:[]})});const j=await r.json();if(j&&j.result){const gwei=parseInt(j.result,16)/1e9;if(gwei>0){el.innerHTML=`${IC.gas} ${gwei.toFixed(gwei<1?3:2)} Gwei`;return;}}}catch(e){}}el.innerHTML=`${IC.gas} —`;}
setInterval(fetchGas,30000);
function watchFooter(){const f=$('#footer'),sb=$('#statusbar');if(!f||!sb||!('IntersectionObserver'in window))return;new IntersectionObserver(es=>{es.forEach(e=>sb.classList.toggle('hidden',e.isIntersecting));},{threshold:0.02}).observe(f);}
function connectWallet(btn){if(window.openWalletModal)openWalletModal();}

/* ============================================================
   Auron — Support / AI Agent widget (Aura & Ixia)
   Opens from the sidebar (?) Help. Launcher stays hidden until
   opened. Closing (X) only hides the chat panel — the launcher
   stays on the right and fully hides after 20s idle, which is when
   the chat resets and the agent swaps. Panel stays light with Robinhood green accents in any theme.
   ============================================================ */
window.AURON_SUP_CFG={
  aura:'assets/img/aura.jpg',
  ixia:'assets/img/ixia.jpg',
  launch:'assets/img/support-icon.png',
  idxKey:'auron-agent-idx',
  r1:"<strong>Sorry, something went wrong.</strong> I'm having trouble processing your request right now. Please try again in a few moments.",
  r2:"<strong>Something went wrong.</strong> Please try again in a moment.",
  emojis:['\u{1F600}','\u{1F602}','\u{1F60A}','\u{1F60D}','\u{1F60E}','\u{1F914}','\u{1F44D}','\u{1F64F}','\u{1F525}','\u{1F680}','\u{1F48E}','\u{1F389}','\u2764\uFE0F','\u{1F440}','\u2705','\u{1F4B0}','\u{1F4C8}','\u{1F310}'],
  faq:[
    {q:"How do I discover new tokens?",a:"Explore newly launched, trending, and active tokens in real time using Auron's discovery tools."},
    {q:"How do I launch a token?",a:"Connect your wallet, enter your token details, and launch directly on Auron in just a few steps."},
    {q:"How do I connect my wallet?",a:"Click Connect Wallet and choose your preferred wallet to access all Auron features."},
    {q:"Why choose Auron?",a:"Auron combines token launches, market discovery, and real-time analytics into one seamless platform."}
  ]
};
window.AURON_SUP_CFG.agents=[
  {name:'Aura',pfp:window.AURON_SUP_CFG.aura,greet:"Hi there! I'm Aura, your AI assistant. How can I help you today?"},
  {name:'Ixia',pfp:window.AURON_SUP_CFG.ixia,greet:"Hi there! I'm Ixia, Auron's AI assistant. I'm here to answer your questions and help you get the most out of Auron."}
];
supView=typeof supView==='undefined'?'home':supView;supIsOpen=typeof supIsOpen==='undefined'?false:supIsOpen;supHideTimer=typeof supHideTimer==='undefined'?null:supHideTimer;supReplyTimer=typeof supReplyTimer==='undefined'?null:supReplyTimer;supChatBusy=typeof supChatBusy==='undefined'?false:supChatBusy;supRec=typeof supRec==='undefined'?null:supRec;
supAgentIdx=typeof supAgentIdx==='undefined'?supLoadIdx():supAgentIdx;
supChat=typeof supChat==='undefined'?[]:supChat;
function supLoadIdx(){try{var n=parseInt(LS.getItem(window.AURON_SUP_CFG.idxKey),10);return n===1?1:0;}catch(e){return 0;}}
function supAgent(){return window.AURON_SUP_CFG.agents[supAgentIdx%2];}
function supTime(){try{return new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}catch(e){return 'Just now';}}
function supEsc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
function renderSupport(){
  if($('#supLauncher'))return;
  const l=document.createElement('button');l.id='supLauncher';l.className='sup-launcher';l.type='button';l.setAttribute('aria-label','Help & Support');
  l.onclick=supToggle;l.innerHTML='<img loading="lazy" decoding="async" src="'+window.AURON_SUP_CFG.launch+'" class="sup-launch-ic" alt=""><span class="sup-x">'+IC.close+'</span>';
  ['mousemove','mouseenter','click'].forEach(ev=>l.addEventListener(ev,supArmIdle,true));
  document.body.appendChild(l);
  const p=document.createElement('div');p.id='supPanel';p.className='sup-panel';document.body.appendChild(p);
  ['mousemove','click','keydown','touchstart'].forEach(ev=>p.addEventListener(ev,supArmIdle,true));
}
function supToggle(){supIsOpen?supCloseFn():openSupport();}
function openSupport(){supIsOpen=true;const p=$('#supPanel'),l=$('#supLauncher');if(!p)return;p.classList.remove('sup-out');p.classList.add('open');if(l){l.classList.add('shown','open');}supGo(supView||'home');supArmIdle();}
function supEndSession(){const p=$('#supPanel'),l=$('#supLauncher');if(p)p.classList.remove('open','sup-out');if(l)l.classList.remove('shown','open');supIsOpen=false;clearTimeout(supHideTimer);clearTimeout(supReplyTimer);supChatBusy=false;supChat=[];supView='home';supAgentIdx=(supAgentIdx+1)%2;try{LS.setItem(window.AURON_SUP_CFG.idxKey,String(supAgentIdx));}catch(e){}}
function supCloseFn(){const p=$('#supPanel'),l=$('#supLauncher');if(p)p.classList.remove('open','sup-out');if(l)l.classList.remove('open');supIsOpen=false;supArmIdle();}
function supArmIdle(){clearTimeout(supHideTimer);const l=$('#supLauncher');if(!l||!l.classList.contains('shown'))return;supHideTimer=setTimeout(supSlideAway,20000);}
function supSlideAway(){const l=$('#supLauncher');if(!l||!l.classList.contains('shown'))return;if(supChatBusy){supArmIdle();return;}const p=$('#supPanel');if(p&&p.classList.contains('open')){p.classList.add('sup-out');l.classList.remove('open');setTimeout(supEndSession,460);}else{supEndSession();}}
function supGo(v){supView=v;const p=$('#supPanel');if(!p)return;
  if(v==='messages')p.innerHTML=supMsgHtml();
  else if(v==='help')p.innerHTML=supHelpHtml();
  else if(v==='chat'){p.innerHTML=supChatHtml();supChatInit();}
  else p.innerHTML=supHomeHtml();
  supArmIdle();
}
function supTabs(a){return `<div class="sup-tabs"><button type="button" class="${a==='home'?'on':''}" onclick="supGo('home')">${IC.home}<span>Home</span></button><button type="button" class="${a==='messages'?'on':''}" onclick="supGo('messages')">${IC.chat}<span>Messages</span></button><button type="button" class="${a==='help'?'on':''}" onclick="supGo('help')">${IC.help}<span>Help</span></button></div>`;}
function supAvasHtml(){return `<div class="sup-avas"><img loading="lazy" decoding="async" src="${window.AURON_SUP_CFG.aura}" alt=""><img loading="lazy" decoding="async" src="${window.AURON_SUP_CFG.ixia}" alt=""></div>`;}
function supFaqList(boxed){return window.AURON_SUP_CFG.faq.map(f=>`<div class="sup-faq-item"><button type="button" class="sup-faq-q${boxed?' boxed':''}" onclick="supFaqT(this)"><span>${f.q}</span>${IC.chev}</button><div class="sup-faq-a">${f.a}</div></div>`).join('');}
function supFilter(inp){const q=(inp.value||'').toLowerCase();$$('#supPanel .sup-faq-item').forEach(it=>{it.style.display=it.textContent.toLowerCase().includes(q)?'':'none';});}
function supFaqT(btn){const a=btn.nextElementSibling;if(a&&a.classList.contains('sup-faq-a')){a.classList.toggle('open');btn.classList.toggle('open');}supArmIdle();}
function supHomeHtml(){return `<div class="sup-body"><div class="sup-hero"><div class="sup-hero-top"><div class="sup-brand">${logoSVG(24)}<span>Auron</span></div><div class="sup-hero-right">${supAvasHtml()}<button type="button" class="sup-close" onclick="supCloseFn()">${IC.close}</button></div></div><div class="sup-hello">Welcome <span class="wave">\u{1F44B}</span></div><div class="sup-sub">How can we assist you today?</div></div><div class="sup-scroll"><button type="button" class="sup-card sup-ask" onclick="supGo('chat')"><div class="sup-ask-l"><b>Ask a question</b><span>AI Agent or our team for help</span></div>${supAvasHtml()}</button><div class="sup-card sup-search"><div class="sup-search-box">${IC.search}<input type="text" placeholder="Search for help" oninput="supFilter(this)"></div><div class="sup-faq">${supFaqList(false)}</div></div></div></div>${supTabs('home')}`;}
function supMsgHtml(){return `<div class="sup-body"><div class="sup-head2"><b>Messages</b><button type="button" class="sup-close" onclick="supCloseFn()">${IC.close}</button></div><div class="sup-scroll"><button type="button" class="sup-msg-opt" onclick="supGo('chat')">${supAvasHtml()}<div class="sup-opt-tx"><b>Ask AI Agent</b><span>Instant answers, anytime</span></div>${IC.chev}</button><a class="sup-msg-opt" id="supContact" href="https://mail.google.com/mail/?view=cm&fs=1&to=teamauroncorporation@gmail.com&su=Auron%20Support" target="_blank" rel="noopener"><span class="sup-opt-ic">${IC.mail}</span><div class="sup-opt-tx"><b>Contact Customer Support</b><span>Our team will respond shortly</span></div>${IC.chev}</a></div></div>${supTabs('messages')}`;}
function supHelpHtml(){return `<div class="sup-body"><div class="sup-head2"><b>Help</b><button type="button" class="sup-close" onclick="supCloseFn()">${IC.close}</button></div><div class="sup-scroll"><div class="sup-search-box">${IC.search}<input type="text" placeholder="Search for help" oninput="supFilter(this)"></div>${supFaqList(true)}<a class="sup-msg-opt" href="/docs"><span class="sup-opt-ic">${IC.docs}</span><div class="sup-opt-tx"><b>Documentation</b><span>Guides & how Auron works</span></div>${IC.chev}</a></div></div>${supTabs('help')}`;}
function supChatHtml(){const a=supAgent();const rows=supChat.map(supMsgRow).join('');return `<div class="sup-chat"><div class="sup-chat-head"><button type="button" class="sup-back" onclick="supGo('messages')">${IC.back}</button><img loading="lazy" decoding="async" src="${a.pfp}" class="sup-ch-ava" alt=""><div class="sup-ch-id"><b>${a.name}</b><span>${a.name} AI Agent</span></div><button type="button" class="sup-close" onclick="supCloseFn()">${IC.close}</button></div><div class="sup-chat-body" id="supChatBody">${rows}</div><div class="sup-chat-foot"><div class="sup-input" id="supInputWrap"><input id="supChatInput" type="text" placeholder="Type a message" onkeydown="if(event.key==='Enter')supSend()"><div class="sup-input-ic"><button type="button" title="Upload photo" onclick="supAttach()">${IC.attach}</button><button type="button" title="Emoji" onclick="supEmoji()">${IC.smile}</button><button type="button" title="Voice" onclick="supMic(this)">${IC.mic}</button></div><button type="button" class="sup-send" onclick="supSend()">${IC.send}</button></div><div class="sup-powered">Powered by Auron AI Agent</div></div></div>`;}
function supMsgRow(m){const a=supAgent();if(m.who==='user'){if(m.img)return `<div class="sup-row user"><div class="sup-bubble user img"><img loading="lazy" decoding="async" src="${m.img}" class="sup-img" alt=""></div></div>`;return `<div class="sup-row user"><div class="sup-bubble user">${supEsc(m.text)}</div></div>`;}return `<div class="sup-row agent"><img loading="lazy" decoding="async" src="${a.pfp}" class="sup-row-ava" alt=""><div class="sup-bubble-wrap"><div class="sup-bubble">${m.html}</div><div class="sup-meta">${a.name} \u00b7 AI Agent \u00b7 ${m.time}</div></div></div>`;}
function supTypingEl(id){const a=supAgent();const d=document.createElement('div');d.className='sup-row agent sup-typing-row';if(id)d.id=id;d.innerHTML=`<img loading="lazy" decoding="async" src="${a.pfp}" class="sup-row-ava" alt=""><div class="sup-bubble sup-typing"><span class="sup-thinking">Thinking</span></div>`;return d;}
function supChatInit(){const bd=$('#supChatBody');if(!bd)return;bd.scrollTop=bd.scrollHeight;if(supChat.length===0){const t=supTypingEl('supBootTyping');bd.appendChild(t);bd.scrollTop=bd.scrollHeight;setTimeout(()=>{const x=$('#supBootTyping');if(x)x.remove();supPushAgent(supAgent().greet);},1500);}}
function supPushAgent(html){supChat.push({who:'agent',html:html,time:supTime()});const bd=$('#supChatBody');if(bd){bd.insertAdjacentHTML('beforeend',supMsgRow(supChat[supChat.length-1]));bd.scrollTop=bd.scrollHeight;}}
function supSend(){const inp=$('#supChatInput');if(!inp)return;const v=(inp.value||'').trim();if(!v)return;inp.value='';const p=$('#supEmojiPop');if(p)p.remove();supSendMsg({text:v});}
function supSendMsg(payload){const bd=$('#supChatBody');if(!bd)return;const prevUser=supChat.filter(m=>m.who==='user').length;supChat.push({who:'user',text:payload.text||'',img:payload.img||null,time:supTime()});bd.insertAdjacentHTML('beforeend',supMsgRow(supChat[supChat.length-1]));bd.scrollTop=bd.scrollHeight;const ex=$('#supLiveTyping');if(ex)ex.remove();clearTimeout(supReplyTimer);const t=supTypingEl('supLiveTyping');bd.appendChild(t);bd.scrollTop=bd.scrollHeight;supChatBusy=true;const first=prevUser===0;const delay=first?10000:4000;const reply=first?window.AURON_SUP_CFG.r1:window.AURON_SUP_CFG.r2;supReplyTimer=setTimeout(()=>{const x=$('#supLiveTyping');if(x)x.remove();supPushAgent(reply);supChatBusy=false;supArmIdle();},delay);supArmIdle();}
function supAttach(){let f=$('#supFileInput');if(!f){f=document.createElement('input');f.type='file';f.id='supFileInput';f.accept='image/*';f.style.display='none';f.addEventListener('change',supFilePicked);document.body.appendChild(f);}f.value='';f.click();}
function supFilePicked(e){const file=e.target.files&&e.target.files[0];if(!file)return;const rd=new FileReader();rd.onload=()=>{const img=new Image();img.onload=()=>{const max=480;let w=img.width,h=img.height;if(w>h&&w>max){h=Math.round(h*max/w);w=max;}else if(h>=w&&h>max){w=Math.round(w*max/h);h=max;}const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);let out;try{out=c.toDataURL('image/jpeg',0.72);}catch(err){out=rd.result;}supSendMsg({img:out});};img.src=rd.result;};rd.readAsDataURL(file);}
function supEmoji(){const ex=$('#supEmojiPop');if(ex){ex.remove();return;}const wrap=$('#supInputWrap');if(!wrap)return;const d=document.createElement('div');d.id='supEmojiPop';d.className='sup-emoji-pop';d.innerHTML=window.AURON_SUP_CFG.emojis.map(e=>`<button type="button" onclick="supAddEmoji('${e}')">${e}</button>`).join('');wrap.appendChild(d);}
function supAddEmoji(e){const inp=$('#supChatInput');if(inp){inp.value+=e;inp.focus();}const p=$('#supEmojiPop');if(p)p.remove();}
function supMic(btn){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){if(window.AuronDialog){AuronDialog({type:'info',title:'Not supported',message:'Voice input is not supported in this browser. Try Chrome on desktop.'});}else{alert('Voice input is not supported in this browser.');}return;}if(supRec){supRec.stop();supRec=null;btn.classList.remove('rec');return;}supRec=new SR();supRec.lang=(typeof LANG!=='undefined'&&LANG==='zh')?'zh-CN':'en-US';supRec.interimResults=true;supRec.continuous=false;btn.classList.add('rec');supRec.onresult=ev=>{let txt='';for(let i=0;i<ev.results.length;i++){txt+=ev.results[i][0].transcript;}const inp=$('#supChatInput');if(inp)inp.value=txt;};supRec.onend=()=>{btn.classList.remove('rec');supRec=null;};supRec.onerror=()=>{btn.classList.remove('rec');supRec=null;};try{supRec.start();}catch(e){btn.classList.remove('rec');supRec=null;}}

/* ============================================================
   Auron — Instant Swap modal (front-end preview)
   ============================================================ */
swapSideSel=typeof swapSideSel==='undefined'?'buy':swapSideSel;
function openSwap(){let o=$('#swapOverlay');if(!o){o=document.createElement('div');o.id='swapOverlay';o.className='overlay';document.body.appendChild(o);o.addEventListener('click',e=>{if(e.target===o)swapClose();});}o.innerHTML=swapHtml();o.classList.add('open');swapSideSel='buy';swapSyncCur();swapCta();setTimeout(()=>{const i=$('#swapAddr');if(i)i.focus();},70);}
function swapClose(){const o=$('#swapOverlay');if(o)o.classList.remove('open');}
function swapHtml(){return `<div class="modal sm"><div class="modal-head"><div class="row" style="gap:10px"><span class="swap-ic">${IC.swap}</span><h2 style="font-size:16px">Instant Swap</h2></div><button class="icon-btn" onclick="swapClose()"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="pad trade">
      <div class="swap-search">${IC.search}<input id="swapAddr" type="text" placeholder="Paste token contract address (0x...)" oninput="swapLookup(this.value)"></div>
      <div class="swap-token" id="swapToken"><span class="swap-token-empty">Paste a Robinhood token contract address to load it.</span></div>
      <div class="tabs"><button class="buy on" id="swt-buy" onclick="swapSetSide('buy')">Buy</button><button class="sell" id="swt-sell" onclick="swapSetSide('sell')">Sell</button></div>
      <div class="amount"><div class="row between"><span class="mono dim" style="font-size:11px">YOU PAY</span><span class="mono dim" id="swapBal" style="font-size:11px">Balance 0.00</span></div><div class="row" style="gap:8px"><input value="0.1" id="swapPay" oninput="swapCalc()"><span class="mono pay-cur" id="swapPayCur">${ethSVG(14)} ETH</span></div></div>
      <div class="chips" id="swapChips"><button onclick="swapChip('0.05')">0.05</button><button onclick="swapChip('0.1')">0.1</button><button onclick="swapChip('0.5')">0.5</button><button onclick="swapChip('1')">1</button><button onclick="swapChip('5')">MAX</button></div><div class="flip-wrap"><button class="flip-btn" onclick="swapFlip()" title="Flip direction" aria-label="Flip buy and sell"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 4v15"/><path d="M20.5 15.5 17 19l-3.5-3.5"/><path d="M7 20V5"/><path d="M3.5 8.5 7 5l3.5 3.5"/></svg></button></div>
      <div class="amount"><div class="row between"><span class="mono dim" style="font-size:11px">YOU RECEIVE \u2248</span></div><div class="row" style="gap:8px"><input id="swapGet" readonly value="\u2014"><span class="mono" style="font-weight:700" id="swapGetCur">TOKEN</span></div></div>
      <button class="btn btn-primary btn-lg" id="swapCta" style="width:100%;margin-top:4px" onclick="swapDoSwap(this)">Connect Wallet</button>
      <div id="swapErr" class="swap-err" hidden></div>
    </div></div>`;}
function swapSetSide(s){swapSideSel=s;var b=$('#swt-buy'),sl=$('#swt-sell');if(b)b.classList.toggle('on',s==='buy');if(sl)sl.classList.toggle('on',s==='sell');swapSyncCur();swapCta();swapCalc();}
var __swLk=0;
function swEsc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(x){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x];});}
async function swapLookup(v){v=(v||'').trim();var box=$('#swapToken');if(!box)return;window.__swapTok=null;
 if(!/^0x[a-fA-F0-9]{40}$/.test(v)){box.innerHTML='<span class="swap-token-empty">Paste a valid Robinhood token contract address (0x...).</span>';swapSyncCur();swapCta();return;}
 var lk=++__swLk;box.innerHTML='<span class="swap-token-empty">Loading token…</span>';var tk=null;
 try{if(window.AURON){var lst=[].concat((AURON.userTokens?AURON.userTokens():[])||[],(AURON.tokens?AURON.tokens:[])||[]);tk=lst.filter(function(x){return String(x.address||'').toLowerCase()===v.toLowerCase();})[0]||null;if(!tk&&AURON.get){var g=AURON.get(v);if(g&&String(g.address||'').toLowerCase()===v.toLowerCase())tk=g;}}}catch(e){}
 if(lk!==__swLk)return;var name,sym;if(tk){name=tk.name||tk.symbol;sym=(tk.symbol||'?').toUpperCase();}else{name='Unverified token';sym=v.slice(2,6).toUpperCase();}
 window.__swapTok={address:v,name:name,symbol:sym,price:tk?(+tk.price||0):0,known:!!tk,image:tk?(tk.image||null):null,external:!tk};
 var _av=(tk&&tk.image)?('<img loading="lazy" decoding="async" src="'+tk.image+'" class="swap-token-av" alt="">'):('<span class="swap-token-av">'+swEsc(sym.slice(0,2))+'</span>');box.innerHTML=_av+'<div class="swap-token-meta"><b>'+swEsc(name)+'</b><span class="mono">'+v.slice(0,10)+'…'+v.slice(-6)+'</span></div><span class="swap-token-net">'+baseSVG(14)+' Robinhood</span>';
 swapSyncCur();swapCta();swapCalc();}
function swapPlainAmount(v){var s=String(v==null?'0':v).trim().replace(/,/g,'');if(!s||s==='.'){return '0';}if(/e/i.test(s)){var n=Number(s);if(!isFinite(n)||n<=0)return '0';s=n.toFixed(18);}if(s[0]==='.')s='0'+s;if(!/^\d+(\.\d+)?$/.test(s))return '0';if(s.indexOf('.')>=0){var a=s.split('.');s=a[0]+'.'+(a[1]||'').slice(0,18);s=s.replace(/\.0+$/,'').replace(/(\.\d*?)0+$/,'$1');}s=s.replace(/^0+(?=\d)/,'');return s||'0';}
function swapChip(v){const i=$('#swapPay');if(i){i.value=swapPlainAmount(v);swapCalc();}}
window.__swapTokBal=0;
function swapPct(p){var bal=+window.__swapTokBal||0;var v=bal*(p/100);var i=$('#swapPay');if(i){i.value=swapPlainAmount(v);swapCalc();}}
async function swapBal(){var el=$('#swapBal');if(!el)return;var t=window.__swapTok;var W=window.AuronWallet&&AuronWallet();var W3=window.AuronWeb3;if(!W||!W.connected||!W.address){el.textContent='Balance \u2014';return;}try{if(swapSideSel==='buy'){var eb=(W3&&W3.ethBalanceOf)?await W3.ethBalanceOf(W.address):(+W.balanceEth||0);el.textContent='Balance '+eb.toLocaleString('en-US',{maximumFractionDigits:4})+' ETH';}else{var tb=(t&&W3&&W3.tokenBalanceOf)?await W3.tokenBalanceOf(t.address,W.address):0;window.__swapTokBal=tb;el.textContent='Balance '+tb.toLocaleString('en-US',{maximumFractionDigits:4})+(t?(' '+t.symbol):'');}}catch(e){el.textContent='Balance \u2014';}}
var __swSeq=0;
async function swapCalc(){var el=$('#swapPay');var raw=swapPlainAmount((el&&el.value)||0);var pay=+raw;var g=$('#swapGet');if(!g)return;var t=window.__swapTok;if(!t||!(pay>0)){g.value='—';return;}var seq=++__swSeq;g.value='…';var W3=window.AuronWeb3;var val=null;try{if(W3&&W3.quoteBuy&&W3.formatEther){var q=swapSideSel==='buy'?await W3.quoteBuy(t.address,raw):await W3.quoteSell(t.address,raw);if(q&&q>0n)val=+W3.formatEther(q);}}catch(e){}if(seq!==__swSeq)return;if(val==null||!(val>0)){try{var weth='0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73';var sell=swapSideSel==='buy'?weth:t.address;var buy=swapSideSel==='buy'?t.address:weth;var amt=swapSideSel==='buy'?String(Math.floor(pay*1e18)):'0';var q=await fetch('/api/aggregator/quote?sellToken='+sell+'&buyToken='+buy+'&sellAmount='+amt).then(function(r){return r.json();});if(q&&q.ok&&q.price&&q.price.buyAmount){val=Number(q.price.buyAmount)/1e18;t.aggregatorUrl=q.price.transaction&&q.price.transaction.to?null:null;t.externalRoute=true;}}catch(e){} }if(val==null||!(val>0)){var px=+t.price||0,eu=1577;val=swapSideSel==='buy'?(px>0?pay*eu/px:0):(eu>0?pay*px/eu:0);}g.value=val>0?val.toLocaleString('en-US',{maximumFractionDigits:swapSideSel==='buy'?2:6}):'0';}
function swapFlip(){swapSetSide(swapSideSel==='buy'?'sell':'buy');}
function swapSyncCur(){var t=window.__swapTok;var sym=t?('$'+t.symbol):'TOKEN';var pc=$('#swapPayCur'),gc=$('#swapGetCur');if(swapSideSel==='buy'){if(pc)pc.innerHTML=ethSVG(14)+' ETH';if(gc)gc.textContent=sym;}else{if(pc)pc.textContent=sym;if(gc)gc.innerHTML=ethSVG(14)+' ETH';}var ch=$('#swapChips');if(ch){if(swapSideSel==='buy'){ch.innerHTML='<button onclick="swapChip(\'0.05\')">0.05</button><button onclick="swapChip(\'0.1\')">0.1</button><button onclick="swapChip(\'0.5\')">0.5</button><button onclick="swapChip(\'1\')">1</button><button onclick="swapChip(\'2\')">2</button>';}else{ch.innerHTML='<button onclick="swapPct(5)">5%</button><button onclick="swapPct(15)">15%</button><button onclick="swapPct(25)">25%</button><button onclick="swapPct(50)">50%</button><button onclick="swapPct(100)">MAX</button>';}}swapBal();}
function swapCta(){var b=$('#swapCta');if(!b)return;var W=window.AuronWallet&&AuronWallet();if(!W||!W.connected){b.textContent='Connect Wallet';return;}var t=window.__swapTok;if(!t){b.textContent='Paste token address';return;}b.textContent=(swapSideSel==='buy'?'Buy $':'Sell $')+t.symbol;}
async function swapDoSwap(btn){var W=window.AuronWallet&&AuronWallet();if(!W||!W.connected){if(window.connectWallet)connectWallet(btn);return;}var t=window.__swapTok;if(!t)return;var el=$('#swapPay');var raw=swapPlainAmount((el&&el.value)||0);var pay=+raw;if(!(pay>0))return;var W3=window.AuronWeb3;if(!W3||!W3.buy){return;}var old=btn.textContent;if(t.external&&!t.known){var weth='0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73';var sell=swapSideSel==='buy'?weth:t.address;var buy=swapSideSel==='buy'?t.address:weth;var sellAmount=swapSideSel==='buy'?String(Math.floor(pay*1e18)):'0';if(W3.externalSwapWithQuote&&W3.externalSwapFeeStatus){var fs=await W3.externalSwapFeeStatus().catch(function(){return {configured:false};});if(fs&&fs.configured){btn.disabled=true;btn.textContent='Routing…';var q=await fetch('/api/aggregator/quote?sellToken='+sell+'&buyToken='+buy+'&sellAmount='+sellAmount+'&takerAddress='+fs.router).then(function(r){return r.json();});if(q&&q.ok&&q.quote){var qq=q.quote;var tx=qq.transaction||{};var route={sellToken:sell,buyToken:buy,sellAmount:sellAmount,buyAmount:qq.buyAmount,minBuyAmount:qq.minBuyAmount||qq.buyAmount,target:tx.to||qq.to,allowanceTarget:qq.allowanceTarget||tx.to,data:tx.data||qq.data,nativeIn:swapSideSel==='buy'};var rr=await W3.externalSwapWithQuote(route);if(window.AuronNotify)AuronNotify({type:'success',title:'Swap complete',message:'External token swapped through Auron router.',txHash:rr&&rr.hash});btn.textContent='Success';setTimeout(function(){swapClose();},900);return;}btn.disabled=false;btn.textContent=old;}}var u='https://app.uniswap.org/swap?chain=base&'+(swapSideSel==='buy'?('inputCurrency='+weth+'&outputCurrency='+t.address):('inputCurrency='+t.address+'&outputCurrency='+weth));window.open(u,'_blank','noopener');if(window.AuronNotify)AuronNotify({type:'info',title:'External route opened',message:'Deploy the external swap router to enforce platform fee inside Auron.'});return;}btn.disabled=true;btn.textContent='Confirm in wallet…';if(window.AuronShowSwapError)AuronShowSwapError('swapErr',null);try{var res=swapSideSel==='buy'?await W3.buy({token:t.address,ethAmount:raw,slippagePct:5}):await W3.sell({token:t.address,tokenAmount:raw,slippagePct:5});var fe=W3.formatEther;var _eth=0,_tok=0;if(swapSideSel==='buy'){_eth=pay;_tok=(res&&res.estOut&&fe)?+fe(res.estOut):0;}else{_tok=pay;_eth=(res&&res.estOut&&fe)?+fe(res.estOut):0;}if(window.AuronRecordTrade)AuronRecordTrade({addr:t.address,side:swapSideSel,sym:t.symbol,eth:_eth,tokens:_tok,px:+t.price||0,hash:res&&res.hash});if(window.AuronNotify)AuronNotify({type:'success',title:'Swap complete',message:(swapSideSel==='buy'?'Bought $':'Sold $')+t.symbol,txHash:res&&res.hash});btn.textContent='Success';setTimeout(function(){swapClose();},900);}catch(e){console.error('[swapDoSwap]',e);if(window.AuronShowSwapError)AuronShowSwapError('swapErr',e);if(window.AuronNotifyError)AuronNotifyError(e);btn.disabled=false;btn.textContent=old;}}

/* ============================================================
   Auron — Top Search Bar V17
   Search tokens, token addresses, collections, wallets, and creator nicknames.
   ============================================================ */
(function(){
  var _overlay=null,_selIdx=-1,_results=[];
  var ADDR=/0x[a-fA-F0-9]{40}/;
  var EXP=(window.CHAIN&&CHAIN.explorer)||(window.AURON_WALLET_CFG&&AURON_WALLET_CFG.chain&&AURON_WALLET_CFG.chain.explorer)||'https://robinhoodchain.blockscout.com';
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];});}
  function short(a){a=String(a||'');return a.length>12?a.slice(0,6)+'…'+a.slice(-4):a;}
  function norm(s){return String(s||'').toLowerCase().trim();}
  function parseLS(k,fb){try{return JSON.parse(localStorage.getItem(k)||'')||fb;}catch(e){return fb;}}
  function add(seen,out,item){
    if(!item)return;
    var key=(item.type||'x')+'|'+String(item.address||item.href||item.title||'').toLowerCase();
    if(seen.has(key))return;seen.add(key);out.push(item);
  }
  function allTokens(){
    var arr=[];
    try{ if(window.AURON){
      if(Array.isArray(AURON.tokens))arr=arr.concat(AURON.tokens);
      if(AURON.userTokens)arr=arr.concat(AURON.userTokens()||[]);
      if(AURON.bondingTokens)arr=arr.concat(AURON.bondingTokens()||[]);
      if(AURON.launchpadTokens)arr=arr.concat(AURON.launchpadTokens()||[]);
    }}catch(e){}
    try{arr=arr.concat(parseLS('auron-user-tokens-v1',[]));}catch(e){}
    try{var launches=parseLS('auron-auronhood-launches-v1',{});Object.keys(launches||{}).forEach(function(k){arr.push(launches[k]);});}catch(e){}
    var seen=new Set(),out=[];
    arr.forEach(function(t){
      if(!t)return;

      var a=t.address||t.token||t.tokenAddress||t.auronhoodToken||t.graduatedToken||t.testnetTokenAddress||t.mainnetTokenAddress||t.id;
      a=String(a||'').toLowerCase();

      var valid=/^0x[0-9a-f]{40}$/.test(a);
      var zero=a==='0x0000000000000000000000000000000000000000';

      if(!valid||zero)return;

      var bonding=t.origin==='nft-bonding'||t.bonding===true;
      var graduated=t.graduated===true||
        /^0x[0-9a-f]{40}$/.test(String(t.graduatedToken||'').toLowerCase())||
        !!t.testnetTokenAddress||
        !!t.mainnetTokenAddress;

      if(bonding&&!graduated)return;

      var key=a;
      if(seen.has(key))return;

      seen.add(key);
      out.push(Object.assign({},t,{address:a}));
    });
    return out;
  }
  function allCollections(){
    var arr=[];
    try{if(Array.isArray(window.AURON_COLLECTIONS))arr=arr.concat(window.AURON_COLLECTIONS);}catch(e){}
    try{arr=arr.concat(parseLS('auron-collections-v1',[]));}catch(e){}
    var seen=new Set(),out=[];
    arr.forEach(function(c){if(!c)return;var slug=c.slug||c.id||String(c.name||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');var addr=c.collection||c.address||c.contract||c.collectionAddress||c.contractAddress;var key=String(addr||slug||c.name||'').toLowerCase();if(!key||seen.has(key))return;seen.add(key);out.push(Object.assign({},c,{slug:slug,address:addr}));});
    return out;
  }
  function walletNickResults(q){
    var lq=norm(q),seen=new Set(),out=[];
    function scanObj(obj,source){
      try{JSON.stringify(obj).replace(/0x[a-fA-F0-9]{40}/g,function(a){
        if(seen.has(a.toLowerCase()))return a;seen.add(a.toLowerCase());
        var s=JSON.stringify(obj).toLowerCase();
        if(lq.length>=3 && (a.toLowerCase().includes(lq)||s.includes(lq))){
          out.push({type:'address',title:source||'Address',subtitle:'Wallet / address · '+short(a),address:a,href:EXP+'/address/'+a,external:true});
        }
        return a;
      });}catch(e){}
    }
    ['auron-collections-v1','auron-user-tokens-v1','auron-auronhood-launches-v1','auron-profiles-v1','auron-users-v1','auron-trades-v1'].forEach(function(k){scanObj(parseLS(k,null),k);});
    return out.slice(0,4);
  }
  function buildResults(q){
    var lq=norm(q),seen=new Set(),out=[];
    if(!lq)return out;
    var looksAddr=/^0x[a-fA-F0-9]{3,40}$/.test(q);
    allTokens().forEach(function(t){
      var a=String(t.address||t.id||''), sym=String(t.symbol||''), name=String(t.name||t.tokenName||sym||'');
      var hay=[name,sym,a,t.creator,t.creatorName,t.description,t.slug].map(norm).join(' ');
      if(hay.includes(lq) || (looksAddr&&a.toLowerCase().startsWith(lq))){
        add(seen,out,{type:'token',title:name||sym||short(a),subtitle:'Token · $'+(sym||'TOKEN')+' · '+short(a),address:a,image:t.image||t.logo,href:'/token?t='+encodeURIComponent(a||t.id||sym)});
      }
    });
    allCollections().forEach(function(c){
      var a=String(c.address||''), name=String(c.name||c.title||'Collection'), slug=String(c.slug||''), sym=String(c.symbol||c.tokenSymbol||'');
      var hay=[name,slug,sym,a,c.by,c.owner,c.creator,c.creatorName,c.mode,c.type].map(norm).join(' ');
      if(hay.includes(lq) || (looksAddr&&a.toLowerCase().startsWith(lq))){
        add(seen,out,{type:'collection',title:name,subtitle:'NFT collection · '+(c.mode==='B'?'Bonding':'Art')+(a?' · '+short(a):''),address:a,image:c.cover||c.image||c.logo,href:'/collection?c='+encodeURIComponent(slug)});
      }
    });
    walletNickResults(q).forEach(function(x){add(seen,out,x);});
    if(ADDR.test(q)){
      var a=q.match(ADDR)[0];
      // ROBINHOOD FIX (2026-07-14): searching a wallet address also links to that user's Auron
      // profile page (holdings/collections), not only the block explorer.
      add(seen,out,{type:'user',title:'View wallet profile',subtitle:'Auron profile · '+short(a),address:a,href:'/portfolio?a='+encodeURIComponent(a)});
      if(/^0xb200/i.test(a))add(seen,out,{type:'token',title:'Robinhood Token',subtitle:short(a),address:a,href:'/token?t='+encodeURIComponent(a)});
      add(seen,out,{type:'address',title:'Open address on Robinhoodscan',subtitle:short(a),address:a,href:EXP+'/address/'+a,external:true});
    }
    return out.slice(0,12);
  }
  function ensureOverlay(){
    if(!_overlay){_overlay=document.createElement('div');_overlay.id='topSearchOverlay';_overlay.className='top-search-overlay';document.body.appendChild(_overlay);_overlay.addEventListener('mousedown',function(e){e.stopPropagation();});}
    return _overlay;
  }
  function positionOverlay(){var wrap=document.getElementById('topSearchWrap');if(!wrap||!_overlay)return;var r=wrap.getBoundingClientRect();_overlay.style.left=r.left+'px';_overlay.style.top=(r.bottom+8)+'px';_overlay.style.width=Math.max(r.width,380)+'px';}
  function icon(item){
    if(item.image)return '<img loading="lazy" decoding="async" src="'+esc(item.image)+'" class="tso-av" alt="">';
    var txt=item.type==='collection'?'NFT':(item.type==='address'?'0x':(String(item.title||'?').slice(0,3).toUpperCase()));
    return '<span class="tso-av tso-av-gen">'+esc(txt)+'</span>';
  }
  function renderOverlay(q,items){
    var o=ensureOverlay();_results=items;_selIdx=-1;
    if(!items.length){o.innerHTML='<div class="tso-empty">No result. Paste a full 0x address or search token / collection name.</div>';}
    else{o.innerHTML=items.map(function(it,i){return '<a class="tso-item" href="'+esc(it.href||'#')+'" '+(it.external?'target="_blank" rel="noopener"':'')+' data-idx="'+i+'">'+icon(it)+'<div class="tso-meta"><span class="tso-name">'+esc(it.title)+'</span><span class="tso-sym">'+esc(it.subtitle||it.type)+'</span></div><span class="tso-mc">'+esc(it.type)+'</span></a>';}).join('');}
    o.classList.add('open');positionOverlay();
  }
  function closeOverlay(){if(_overlay)_overlay.classList.remove('open');_selIdx=-1;}
  function updateSel(){if(!_overlay)return;Array.from(_overlay.querySelectorAll('.tso-item')).forEach(function(el,i){el.classList.toggle('sel',i===_selIdx);});}
  window.auronSearchOpen=function(){var inp=document.getElementById('topSearchInput');if(inp){var kbd=document.getElementById('topSearchKbd');if(kbd)kbd.style.display='none';if(inp.value.trim())auronSearchInput(inp.value);}};

  /* ROBINHOOD FIX (2026-07-14): on mobile the top search collapses to a 40px icon with the input
     hidden, so it couldn't be typed into. Tapping it now opens a full-screen search sheet that
     reuses the exact same buildResults() logic (tokens, collections, wallets, addresses). */
  window.auronOpenMobileSearch=function(){
    var ov=document.getElementById('mobSearchSheet');
    if(!ov){
      ov=document.createElement('div');ov.id='mobSearchSheet';ov.className='mob-search-sheet';
      ov.innerHTML='<div class="mss-bar">'+IC.search+'<input id="mssInput" type="text" placeholder="Search tokens, collections, wallets…" autocomplete="off"><button type="button" class="mss-cancel" id="mssCancel">Cancel</button></div><div class="mss-results" id="mssResults"></div>';
      document.body.appendChild(ov);
      var mi=ov.querySelector('#mssInput'),mr=ov.querySelector('#mssResults');
      mi.addEventListener('input',function(){
        var q=this.value.trim();
        if(!q){mr.innerHTML='';return;}
        var items=buildResults(q);
        mr.innerHTML=items.length?items.map(function(it){return '<a class="tso-item" href="'+esc(it.href||'#')+'" '+(it.external?'target="_blank" rel="noopener"':'')+'>'+icon(it)+'<div class="tso-meta"><span class="tso-name">'+esc(it.title)+'</span><span class="tso-sym">'+esc(it.subtitle||it.type)+'</span></div></a>';}).join(''):'<div class="tso-empty">No result for “'+esc(q)+'”.</div>';
      });
      mi.addEventListener('keydown',function(e){if(e.key==='Enter'){var r=buildResults(this.value.trim());if(r[0])location.href=r[0].href;}if(e.key==='Escape')window.auronCloseMobileSearch();});
      ov.querySelector('#mssCancel').onclick=window.auronCloseMobileSearch;
    }
    ov.classList.add('open');setTimeout(function(){var i=ov.querySelector('#mssInput');if(i)i.focus();},60);
  };
  window.auronCloseMobileSearch=function(){var ov=document.getElementById('mobSearchSheet');if(ov)ov.classList.remove('open');};
  /* wire the collapsed mobile search icon */
  document.addEventListener('click',function(e){
    var wrap=e.target&&e.target.closest&&e.target.closest('#topSearchWrap');
    if(wrap&&window.matchMedia&&window.matchMedia('(max-width:760px)').matches){e.preventDefault();window.auronOpenMobileSearch();}
  });
  window.auronSearchInput=function(q){q=(q||'').trim();if(!q){closeOverlay();return;}renderOverlay(q,buildResults(q));};
  window.auronSearchKey=function(e){
    var items=_overlay?_overlay.querySelectorAll('.tso-item'):[];
    if(e.key==='ArrowDown'){e.preventDefault();_selIdx=Math.min(_selIdx+1,items.length-1);updateSel();return;}
    if(e.key==='ArrowUp'){e.preventDefault();_selIdx=Math.max(_selIdx-1,0);updateSel();return;}
    if(e.key==='Enter'){e.preventDefault();if(_selIdx>=0&&items[_selIdx])items[_selIdx].click();else{var r=buildResults((e.target&&e.target.value)||'');if(r[0])location.href=r[0].href;else location.href='/tokens';}closeOverlay();return;}
    if(e.key==='Escape'){closeOverlay();if(e.target)e.target.blur();return;}
  };
  document.addEventListener('keydown',function(e){if(e.key==='/'&&document.activeElement&&document.activeElement.tagName!=='INPUT'&&document.activeElement.tagName!=='TEXTAREA'){var inp=document.getElementById('topSearchInput');if(inp){e.preventDefault();inp.focus();inp.select();}}});
  document.addEventListener('mousedown',function(e){var wrap=document.getElementById('topSearchWrap');if(_overlay&&_overlay.classList.contains('open')){if(!_overlay.contains(e.target)&&(!wrap||!wrap.contains(e.target))){closeOverlay();var kbd=document.getElementById('topSearchKbd');if(kbd)kbd.style.display='';}}});
  window.addEventListener('resize',function(){if(_overlay&&_overlay.classList.contains('open'))positionOverlay();});
})();

/* ---- Blur-up image loader (motion-only, additive) ---- */
(function(){
  function skip(img){var c=img.className||'';return /sup-img|sup-row-ava|sup-ch-ava|sup-ava|swap-token-av|w-ava/.test(c);}
  function bu(img){if(!img||img.getAttribute('data-bu'))return;if(skip(img)){return;}img.setAttribute('data-bu','1');if(img.complete&&img.naturalWidth>0)return;img.classList.add('blur-up');var done=function(){img.classList.add('loaded');};img.addEventListener('load',done,{once:true});img.addEventListener('error',function(){img.classList.remove('blur-up');},{once:true});}
  function scan(root){try{(root||document).querySelectorAll('img:not([data-bu])').forEach(bu);}catch(e){}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){scan();});else scan();
  try{new MutationObserver(function(muts){muts.forEach(function(m){if(!m.addedNodes)return;m.addedNodes.forEach(function(n){if(n.nodeType!==1)return;if(n.tagName==='IMG')bu(n);else scan(n);});});}).observe(document.documentElement,{childList:true,subtree:true});}catch(e){}
})();
