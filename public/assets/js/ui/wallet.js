/* ============================================================
   Auron — Wallet & Auth (vanilla, no build step)
   - Injected wallets via EIP-6963 (MetaMask, Coinbase, Rabby...)
   - WalletConnect via @walletconnect/ethereum-provider (CDN)
   - Privy (Google / Email) via @privy-io/js-sdk-core (CDN)
   State persisted in localStorage. App Secret is NEVER used here.
   ============================================================ */
(function(){
'use strict';
var CFG=window.AURON_WALLET_CFG||{};
var CHAIN=CFG.chain||{id:4663,hex:'0x1237',name:'Robinhood Chain',rpcUrl:'https://rpc.mainnet.chain.robinhood.com',explorer:'https://robinhoodchain.blockscout.com'};
var LSK='auron-wallet';
var W=load();
var injected=[];
var activeProvider=null;
var ethUsd=0;

var WALLETS=[
  {id:'metamask',name:'MetaMask',rdns:'io.metamask',bg:'#fff3e6',fg:'#e2761b',mono:'\u{1F98A}'},
  {id:'coinbase',name:'Coinbase Wallet',rdns:'com.coinbase.wallet',bg:'#00A803',fg:'#fff',mono:'C'},
  {id:'walletconnect',name:'WalletConnect',type:'wc',bg:'#00C805',fg:'#fff',mono:'WC'},
  {id:'rabby',name:'Rabby',rdns:'io.rabby',bg:'#8AFF8F',fg:'#0A0D14',mono:'R'},
  {id:'trust',name:'Trust Wallet',rdns:'com.trustwallet.app',bg:'#00A803',fg:'#fff',mono:'T'},
  {id:'phantom',name:'Phantom',rdns:'app.phantom',bg:'#B9FF66',fg:'#fff',mono:'\u{1F47B}'},
  {id:'okx',name:'OKX Wallet',rdns:'com.okex.wallet',bg:'#101010',fg:'#fff',mono:'OK'}
];

function load(){try{var s=JSON.parse(localStorage.getItem(LSK));if(s&&s.connected)return s;}catch(e){}return{connected:false,wallets:[],address:'',name:'',avatar:'',method:'',rdns:''};}
function save(){try{localStorage.setItem(LSK,JSON.stringify(W));}catch(e){}}
function g(id){return document.getElementById(id);}
function short(a){a=a||'';return a?a.slice(0,6)+'\u2026'+a.slice(-4):'';}
function nameOf(){return W.name||(W.address?short(W.address):'Auron User');}
function grad(seed){seed=seed||'auron';var h=0;for(var i=0;i<seed.length;i++)h=(h*31+seed.charCodeAt(i))>>>0;var a=h%360;return 'linear-gradient(135deg,hsl('+a+',70%,60%),hsl('+((a+48)%360)+',68%,46%))';}
function ini(){return (W.name?W.name.trim().charAt(0):(W.address?W.address.charAt(2):'A')).toUpperCase();}
function profAva(){try{var m=JSON.parse(localStorage.getItem('auron-profile-v1'))||{};var a=String(W.address||'').toLowerCase();var p=m&&m[a];return (p&&p.avatar)?p.avatar:'';}catch(e){return '';}}
function ava(cls){cls=cls||'';var au=profAva()||W.avatar;if(au)return '<span class="w-ava '+cls+'" style="background-image:url('+au+')"></span>';return '<span class="w-ava '+cls+'" style="background:'+grad(W.address||W.name)+'">'+ini()+'</span>';}
function usd(n){n=+n||0;return '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
function balUsd(){return usd((W.balanceEth||0)*(ethUsd||0));}
function toast(m){var t=g('wToast');if(!t){t=document.createElement('div');t.id='wToast';t.className='w-toast';document.body.appendChild(t);}t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(function(){t.classList.remove('on');},2800);}

function loadEth(){fetch('https://api.coinbase.com/v2/prices/ETH-USD/spot').then(function(r){return r.json();}).then(function(j){ethUsd=+j.data.amount||0;render();renderPfProfile();}).catch(function(){if(!ethUsd)ethUsd=1577;});}

/* ---- EIP-6963 discovery ---- */
function discover(){window.addEventListener('eip6963:announceProvider',function(ev){var d=ev.detail;if(!d||!d.info)return;if(injected.some(function(p){return p.info.uuid===d.info.uuid;}))return;injected.push({info:d.info,provider:d.provider});if(g('wModal'))renderList();});try{window.dispatchEvent(new Event('eip6963:requestProvider'));}catch(e){}}
function byRdns(rdns){var hit=injected.filter(function(p){return p.info.rdns===rdns;})[0];if(hit)return hit.provider;var e=window.ethereum;if(e){if(rdns==='io.metamask'&&e.isMetaMask&&!e.isRabby)return e;if(rdns==='io.rabby'&&e.isRabby)return e;if(rdns==='com.coinbase.wallet'&&(e.isCoinbaseWallet||window.coinbaseWalletExtension))return window.coinbaseWalletExtension||e;if(rdns==='com.trustwallet.app'&&e.isTrust)return e;if(rdns==='com.okex.wallet'&&window.okxwallet)return window.okxwallet;if(rdns==='app.phantom'&&window.phantom&&window.phantom.ethereum)return window.phantom.ethereum;}return null;}

/* ---- chain + balance ---- */
async function ensureChain(p){
  if(!p||typeof p.request!=='function')throw new Error('Wallet provider is unavailable.');
  var current=await p.request({method:'eth_chainId'});
  if(String(current).toLowerCase()!==CHAIN.hex.toLowerCase()){
    try{
      await p.request({method:'wallet_switchEthereumChain',params:[{chainId:CHAIN.hex}]});
    }catch(e){
      if(e&&(e.code===4902||e.code===-32603)){
        await p.request({method:'wallet_addEthereumChain',params:[{
          chainId:CHAIN.hex,
          chainName:CHAIN.name,
          nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},
          rpcUrls:[CHAIN.rpcUrl],
          blockExplorerUrls:[CHAIN.explorer]
        }]});
        await p.request({method:'wallet_switchEthereumChain',params:[{chainId:CHAIN.hex}]});
      }else{
        throw e;
      }
    }
  }
  var verified=await p.request({method:'eth_chainId'});
  if(String(verified).toLowerCase()!==CHAIN.hex.toLowerCase()){
    throw new Error('Wrong network. Switch to '+CHAIN.name+' (chain '+CHAIN.id+').');
  }
  return true;
}
function rpc(method,params){return fetch(CHAIN.rpcUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:method,params:params})}).then(function(r){return r.json();}).then(function(j){return j.result;});}
function refreshBalance(){if(!W.connected||!W.address)return Promise.resolve(null);var pr=activeProvider?activeProvider.request({method:'eth_getBalance',params:[W.address,'latest']}):rpc('eth_getBalance',[W.address,'latest']);return pr.then(function(wei){if(!wei)return null;W.balanceEth=parseInt(wei,16)/1e18;save();render();renderPfProfile();try{window.dispatchEvent(new CustomEvent('auron:balance-refreshed',{detail:{address:W.address,balanceEth:W.balanceEth}}));}catch(_){}return W.balanceEth;}).catch(function(){return null;});}

/* ---- connect / disconnect ---- */
function setConnected(accts,label,method,name,rdns){if(!accts||!accts.length)return;W.connected=true;W.method=method;W.rdns=rdns||'';W.address=accts[0];W.wallets=accts.slice(0,8);if(name)W.name=name;if(!W.name)W.name=short(accts[0]);save();render();renderPfProfile();renderTradeHistory();closeModal();refreshBalance();bindEvents();toast('Connected \u00b7 '+(label||method));}
function bindEvents(){if(activeProvider&&activeProvider.on){activeProvider.on('accountsChanged',onAccts);activeProvider.on('chainChanged',function(id){if(String(id).toLowerCase()!==CHAIN.hex.toLowerCase())toast('Wrong network · switch to Robinhood Chain');refreshBalance();});}}
function onAccts(a){if(!a||!a.length){logout();return;}W.address=a[0];W.wallets=a.slice(0,8);save();render();refreshBalance();}
function connectInjected(meta){var p=byRdns(meta.rdns);if(!p){toast(meta.name+' not detected \u2014 install its extension or use WalletConnect.');return;}p.request({method:'eth_requestAccounts'}).then(function(accts){activeProvider=p;return ensureChain(p).then(function(){setConnected(accts,meta.name,'injected',null,meta.rdns);});}).catch(function(){toast('Connection cancelled');});}
async function connectWC(){if(!CFG.walletConnectProjectId){toast('WalletConnect not configured');return;}toast('Opening WalletConnect\u2026');try{var mod=await import('https://esm.sh/@walletconnect/ethereum-provider@2.17.2');var EP=mod.EthereumProvider||(mod.default&&mod.default.EthereumProvider)||mod.default;var provider=await EP.init({projectId:CFG.walletConnectProjectId,chains:[CHAIN.id],optionalChains:[CHAIN.id],showQrModal:true,metadata:{name:'Auron',description:'Auron \u2014 Robinhood launchpad & DEX',url:location.origin,icons:[location.origin+'/assets/auron-logo-new.png?v=20260714merge1']}});await provider.enable();var accts=(provider.accounts&&provider.accounts.length)?provider.accounts:await provider.request({method:'eth_accounts'});activeProvider=provider;if(provider.on)provider.on('disconnect',function(){logout();});setConnected(accts,'WalletConnect','walletconnect');}catch(e){console.error('[Auron WC]',e);toast('WalletConnect failed or cancelled');}}
async function getPrivy(){if(!CFG.privyAppId){toast('Privy not configured \u2014 missing App ID');return null;}if(!CFG.privyClientId||CFG.privyClientId.indexOf('PASTE_')===0){toast('Add your Privy Client ID in wallet-config.js (Dashboard \u2192 Settings \u2192 Clients).');return null;}try{var mod=await import('https://esm.sh/@privy-io/js-sdk-core@0.45.0');var create=mod.createPrivyClient||(mod.default&&mod.default.createPrivyClient);if(!create)throw new Error('createPrivyClient not found in SDK');return create({appId:CFG.privyAppId,clientId:CFG.privyClientId});}catch(e){console.error('[Auron Privy]',e);toast('Could not load Privy \u2014 check App ID / Client ID / network, then retry.');return null;}}
async function connectPrivy(channel){var c=await getPrivy();if(!c)return;try{if(channel==='google'&&c.auth&&c.auth.oauth&&c.auth.oauth.generateURL){var u=await c.auth.oauth.generateURL({provider:'google',redirectTo:location.href});if(u&&(u.url||typeof u==='string')){location.href=(u.url||u);return;}}if(channel==='email'){var em=prompt('Enter your email to receive a Privy login code:');if(!em)return;if(c.auth&&c.auth.email&&c.auth.email.sendCode){await c.auth.email.sendCode({email:em});var code=prompt('Enter the 6-digit code sent to '+em+':');if(code&&c.auth.email.loginWithCode){var res=await c.auth.email.loginWithCode({email:em,code:code});var addr=res&&res.user&&res.user.wallet&&res.user.wallet.address;if(addr){setConnected([addr],'Privy \u00b7 Email','privy',em);return;}}}}toast('Privy '+channel+' login opened \u2014 finish in the popup, then reload.');}catch(e){console.error('[Auron Privy]',e);toast('Privy login needs a final check on your machine (see console).');}}
function logout(){activeProvider=null;W={connected:false,wallets:[],address:'',name:W.name,avatar:W.avatar,method:'',rdns:''};save();render();renderPfProfile();renderTradeHistory();toast('Logged out');}

/* ---- soft reconnect on reload (no prompt) ---- */
function softReconnect(){if(!W.connected)return;if(W.method==='injected'&&W.rdns){var p=byRdns(W.rdns);if(p){p.request({method:'eth_accounts'}).then(function(a){if(a&&a.length){activeProvider=p;bindEvents();if(a.indexOf(W.address)<0){W.address=a[0];}W.wallets=a.slice(0,8);save();render();}refreshBalance();}).catch(function(){refreshBalance();});return;}}refreshBalance();}

/* ---- topbar render ---- */
function render(){try{syncAuthUI();}catch(e){}var slot=g('walletSlot');if(!slot)return;if(!W.connected){slot.innerHTML='<button class="btn btn-primary" onclick="openWalletModal()">'+(typeof t==='function'?t('connect'):'Connect Wallet')+'</button>';return;}var bal=balUsd();slot.innerHTML='<div class="wallet-wrap"><button class="wallet-pill" onclick="walletMenuToggle(event)"><span class="wp-card">'+IC.coin+'</span><span class="wp-bal">'+bal+'</span></button><button class="wallet-ava-btn" onclick="walletMenuToggle(event)">'+ava('xs')+'<span class="wp-chev">'+IC.chevd+'</span></button>'+menuHtml(bal)+'</div>';}
function menuHtml(bal){var list=(W.wallets&&W.wallets.length?W.wallets:[W.address]);var rows=list.map(function(a){var on=a===W.address;return '<button class="wm-wallet'+(on?' active':'')+'" onclick="walletSwitch(\''+a+'\')">'+ava('sm')+'<div class="wm-w-meta"><b>'+short(a)+'</b><span>'+bal+'</span></div>'+(on?'<span class="wm-dot"></span>':'')+'</button>';}).join('');return '<div class="wallet-menu" id="walletMenu"><div class="wm-head">'+ava('lg')+'<div class="wm-h-meta"><b>'+nameOf()+'</b><span>'+list.length+' wallet \u00b7 '+bal+'</span></div></div><a class="wm-item" href="/portfolio">'+IC.wuser+'<span>Profile</span></a><button class="wm-item danger" onclick="walletLogout()">'+IC.wlogout+'<span>Log Out</span></button></div>';}
function walletMenuToggle(e){if(e){e.stopPropagation();e.preventDefault();}var m=g('walletMenu');if(m)m.classList.toggle('open');}
function walletSwitch(a){W.address=a;save();render();refreshBalance();}
function walletLink(){closeMenu();openWalletModal();}
function walletSettings(e){closeMenu();try{location.href='/portfolio';}catch(err){}}
function walletLogout(){closeMenu();logout();}
function closeMenu(){var m=g('walletMenu');if(m)m.classList.remove('open');}

/* ---- connect modal ---- */
function openWalletModal(){var o=g('wModal');if(!o){o=document.createElement('div');o.id='wModal';o.className='overlay';document.body.appendChild(o);o.addEventListener('click',function(e){if(e.target===o)closeModal();});}o.innerHTML=modalHtml();o.classList.add('open');renderList();}
function closeModal(){var o=g('wModal');if(o)o.classList.remove('open');}
function modalHtml(){return '<div class="modal sm"><div class="modal-head"><h2 style="font-size:17px">Connect Wallet</h2><button class="icon-btn" onclick="closeWalletModal()">'+IC.close+'</button></div><div class="pad"><div id="wList" class="w-list"></div><div class="w-auth-div">or continue with</div><button class="w-opt" onclick="walletAuth(\'google\')"><span class="wm-ic" style="background:#fff;color:#444;border:1px solid var(--line)">G</span><span class="w-opt-nm">Continue with Google</span></button><button class="w-opt" onclick="walletAuth(\'email\')"><span class="wm-ic" style="background:var(--accent);color:#fff">'+IC.mail+'</span><span class="w-opt-nm">Continue with Email</span></button><div class="w-note">Wallets &amp; social login are secured by Privy. We never see your keys or App Secret.</div></div></div>';}
function renderList(){var el=g('wList');if(!el)return;el.innerHTML=WALLETS.map(function(w){var det=w.type==='wc'?'':(byRdns(w.rdns)?'<span class="wm-det">Detected</span>':'');var fn=w.type==='wc'?'walletPick(\'wc\')':'walletPick(\''+w.id+'\')';return '<button class="w-opt" onclick="'+fn+'"><span class="wm-ic" style="background:'+w.bg+';color:'+w.fg+'">'+w.mono+'</span><span class="w-opt-nm">'+w.name+'</span>'+det+'</button>';}).join('');}
function walletPick(id){if(id==='wc')return connectWC();var w=WALLETS.filter(function(x){return x.id===id;})[0];if(w)connectInjected(w);}
function walletAuth(ch){if(window.AuronPrivy&&typeof window.AuronPrivy.login==='function'){closeModal();window.AuronPrivy.login();return;}toast('Privy is still loading \u2014 try again in a moment.');}
window.__auronOnPrivyAuth=function(addr,label,email){try{closeModal();}catch(e){}if(addr){setConnected([addr],label||'Privy','privy',email||W.name||'');}else{W.connected=true;W.method='privy';if(email&&!W.name)W.name=email;save();render();renderPfProfile();renderTradeHistory();toast((label||'Privy')+' connected');}};
window.__auronOnPrivyLogout=function(){if(W.connected&&W.method==='privy'){logout();}};
function walletManage(){var o=g('wModal');if(!o){o=document.createElement('div');o.id='wModal';o.className='overlay';document.body.appendChild(o);o.addEventListener('click',function(e){if(e.target===o)closeModal();});}var list=(W.wallets&&W.wallets.length?W.wallets:[W.address]);var rows=list.map(function(a){var on=a===W.address;return '<div class="w-mng-row">'+ava('sm')+'<div class="wm-w-meta"><b>'+short(a)+'</b><span>'+(on?'Active':'Linked')+'</span></div><button class="icon-btn" title="Copy" onclick="walletCopy(\''+a+'\')">'+IC.copy+'</button></div>';}).join('');o.innerHTML='<div class="modal sm"><div class="modal-head"><h2 style="font-size:17px">Manage Wallets</h2><button class="icon-btn" onclick="closeWalletModal()">'+IC.close+'</button></div><div class="pad">'+rows+'<button class="btn btn-primary btn-lg" style="width:100%;margin-top:10px" onclick="walletLink()">'+IC.wadd+' Link another wallet</button></div></div>';o.classList.add('open');closeMenu();}
function walletCopy(a){try{navigator.clipboard.writeText(a);toast('Address copied');}catch(e){}}

/* ---- portfolio: profile picture + name ---- */
function renderPfProfile(){var av=g('pfAva');if(av){if(W.avatar){av.style.backgroundImage='url('+W.avatar+')';av.style.background='center/cover no-repeat url('+W.avatar+')';av.textContent='';}else{av.style.backgroundImage='';av.style.background=grad(W.address||W.name);av.textContent=ini();}}var nm=g('pfName');if(nm&&document.activeElement!==nm)nm.value=W.name||'';var ad=g('pfAddr');if(ad)ad.textContent=W.connected?(W.address+'  \u00b7  '+balUsd()):'Not connected \u2014 connect a wallet to sync holdings';}
function pfAvatarPick(){var f=g('pfAvaInput');if(f)f.click();}
function pfAvatarPicked(e){var file=e.target.files&&e.target.files[0];if(!file)return;var rd=new FileReader();rd.onload=function(){var img=new Image();img.onload=function(){var max=256,w=img.width,h=img.height;var s=Math.min(max/w,max/h,1);var cw=Math.round(w*s),ch=Math.round(h*s);var c=document.createElement('canvas');c.width=cw;c.height=ch;c.getContext('2d').drawImage(img,0,0,cw,ch);try{W.avatar=c.toDataURL('image/jpeg',0.82);}catch(err){W.avatar=rd.result;}save();render();renderPfProfile();toast('Profile photo updated');};img.src=rd.result;};rd.readAsDataURL(file);}
function pfNameSave(v){W.name=(v||'').trim();save();render();}

/* ---- portfolio: trading history ---- */
function getTrades(){try{var t=JSON.parse(localStorage.getItem('auron-trades'));if(t&&t.length)return t;}catch(e){}return null;}
function seedTrades(){if(!(window.AURON&&AURON.tokens&&AURON.tokens.length))return[];var now=Date.now();return AURON.tokens.slice(0,7).map(function(tk,i){var amt=(hashStr(tk.id)%900+50)/10;return{t:now-(i+1)*5400000,side:i%2?'Sell':'Buy',sym:tk.symbol,amt:amt,val:amt*tk.price,tx:'0x'+(hashStr(tk.id).toString(16)+'a1b2c3d4').slice(0,8)};});}
function renderTradeHistory(){var el=g('pf-trades');if(!el)return;var rows=getTrades()||[];if(!rows.length){el.innerHTML='<div class="pf-empty">No trades yet. Your swaps on Auron will appear here.</div>';return;}el.innerHTML='<div class="pf-th-wrap"><table class="mk pf-th"><thead><tr><th>Date</th><th>Type</th><th>Token</th><th>Amount</th><th>Value</th><th>Tx</th></tr></thead><tbody>'+rows.map(function(r){var d=new Date(r.t);var ds=d.toLocaleDateString('en-US',{month:'short',day:'numeric'})+', '+d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});return '<tr><td class="mono dim">'+ds+'</td><td><span class="th-side '+(r.side==='Buy'?'buy':'sell')+'">'+r.side+'</span></td><td><b>$'+r.sym+'</b></td><td class="mono">'+r.amt.toFixed(2)+'</td><td class="mono">'+fmtUsd(r.val)+'</td><td><a class="mono dim" href="'+CHAIN.explorer+'/tx/'+r.tx+'" target="_blank" rel="noopener">'+r.tx.slice(0,8)+'\u2026</a></td></tr>';}).join('')+'</tbody></table></div>';}

/* ---- record a real swap into local trading history ---- */
function recordTrade(o){
  try{
    o=o||{};
    var now=Date.now();
    var side=String(o.side||'buy').toLowerCase()==='sell'?'sell':'buy';
    var sym=String(o.sym||'?').replace(/^\$/,'').toUpperCase();
    var eth=+o.eth||0;
    var tokens=+o.tokens||+o.amt||0;
    var px=+o.px||0;
    var val=(+o.val||0)||((eth>0&&window.AuronEthUsd)?eth*(+AuronEthUsd()||0):0);
    var hash=o.hash||o.tx||'';
    var addr=String(o.addr||o.token||'').toLowerCase();

    // New normalized trade store used by token metrics/activity.
    var v1=[];
    try{v1=JSON.parse(localStorage.getItem('auron-trades-v1')||'[]')||[];}catch(_e){v1=[];}
    if(!Array.isArray(v1))v1=[];
    v1.unshift({wallet:(W.address||'').toLowerCase(),addr:addr,sym:sym,side:side,kind:'trade',eth:eth,tokens:tokens,px:px,ts:now,hash:hash});
    localStorage.setItem('auron-trades-v1',JSON.stringify(v1.slice(0,300)));

    // Legacy portfolio store kept for old UI.
    var arr=getTrades()||[];
    arr.unshift({t:now,side:side==='sell'?'Sell':'Buy',sym:sym,amt:tokens,val:val,tx:hash,addr:addr,eth:eth,tokens:tokens,px:px});
    localStorage.setItem('auron-trades',JSON.stringify(arr.slice(0,60)));

    // ROBINHOOD (2026-07-14): push this trade to the shared server indexer so EVERY visitor
    // sees the same activity (not just this browser). Server verifies the tx on-chain first.
    if(hash&&/^0x[0-9a-fA-F]{40}$/.test(addr)){
      try{fetch('/api/trades',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        chainId:CHAIN.id,token:addr,wallet:(W.address||'').toLowerCase(),side:side,
        eth:eth,tokens:tokens,priceUsd:px,txHash:hash
      })}).catch(function(){});}catch(_e){}
    }
  }catch(e){}
  try{renderTradeHistory();}catch(e){}
  try{window.dispatchEvent(new Event('auron-trades-changed'));}catch(e){}
}
window.AuronRecordTrade=recordTrade;

/* ---- global auth-state sync: any [data-auth="connected"|"disconnected"] element auto shows/hides ---- */
function syncAuthUI(){var c=!!W.connected;try{var q=document.querySelectorAll('[data-auth]');for(var i=0;i<q.length;i++){var m=q[i].getAttribute('data-auth');q[i].style.display=((m==='connected')===c)?'':'none';}}catch(e){}try{window.dispatchEvent(new CustomEvent('auron:wallet',{detail:(window.AuronWallet?window.AuronWallet():{connected:c})}));}catch(e){}}
window.AuronSyncWalletUI=syncAuthUI;
window.AuronRefreshBalance=function(){return refreshBalance();};window.renderWallet=render;

/* ---- expose ---- */
window.AuronRefreshBalance=function(){return refreshBalance();};window.renderWallet=render;window.openWalletModal=openWalletModal;window.closeWalletModal=closeModal;window.walletPick=walletPick;window.walletAuth=walletAuth;window.connectWC=connectWC;window.walletMenuToggle=walletMenuToggle;window.walletSwitch=walletSwitch;window.walletLink=walletLink;window.walletManage=walletManage;window.walletSettings=walletSettings;window.walletLogout=walletLogout;window.walletCopy=walletCopy;window.connectWallet=function(){openWalletModal();};window.renderPfProfile=renderPfProfile;window.pfAvatarPick=pfAvatarPick;window.pfAvatarPicked=pfAvatarPicked;window.pfNameSave=pfNameSave;window.renderTradeHistory=renderTradeHistory;window.AuronWallet=function(){return {connected:!!W.connected,address:W.address||'',name:W.name||'',avatar:W.avatar||'',balanceEth:+W.balanceEth||0,wallets:(W.wallets||[]).slice(),chainId:CHAIN.id,testnet:CHAIN.id!==4663};};window.AuronEnsureTestnet=async function(provider){var p=provider||activeProvider||window.__auronEthProvider||window.ethereum;if(!p)throw new Error('Connect a wallet before continuing.');await ensureChain(p);activeProvider=activeProvider||p;return true;};window.AuronWalletProvider=function(){return activeProvider||window.__auronEthProvider||window.ethereum||null;};window.isDevWallet=function(){if(!W.address)return false;var a=W.address.toLowerCase();var list=(CFG.officialWallets||[]).map(function(x){return String(x).toLowerCase();});if(list.indexOf(a)>=0)return true;return /eacad$/i.test(a);};

/* ---- init ---- */
/* Privy/React is heavy, so it is NOT loaded with the page anymore. It loads on the
   first wallet action (or in the background when a previous Privy session exists),
   which also stops the init race that wiped the stored wallet state on navigation. */
window.AuronLoadPrivy=function(){
  if(window.__auronPrivyImport)return window.__auronPrivyImport;
  window.__auronPrivyImport=import('/assets/js/core/privy-react.js?v=20260730mainnet2').catch(function(e){window.__auronPrivyImport=null;console.error('[Auron] privy load failed',e);throw e;});
  return window.__auronPrivyImport;
};
function _privyReady(){var P=window.AuronPrivy;return !!(P&&P.ready===true&&typeof P.login==='function');}
window.openWalletModal=function(){
  if(_privyReady()){window.AuronPrivy.login();return;}   // warm & ready -> modal opens instantly
  window.AuronLoadPrivy().catch(function(){toast('Login engine failed to load \u2014 check your connection.');});
  var t0=Date.now();(function wait(){
    if(_privyReady()){window.AuronPrivy.login();return;}
    if(Date.now()-t0<15000)setTimeout(wait,80);
  })();
};
var _origWL=window.walletLogout;window.walletLogout=function(){try{if(window.AuronPrivy&&window.AuronPrivy.logout)window.AuronPrivy.logout();}catch(e){}if(typeof _origWL==='function')_origWL();};
/* Warm up the login engine (React + Privy from esm.sh) in the background so the
   FIRST "Connect Wallet" click is instant instead of waiting on a cold CDN load.
   Returning Privy sessions warm sooner; new visitors warm on idle after paint. */
try{
  var _hadPrivy=W.connected&&W.method==='privy';
  var _hasTokens=false;try{for(var _k in localStorage){if(_k&&_k.indexOf('privy')===0){_hasTokens=true;break;}}}catch(_e){}
  var _warmPrivy=function(){try{window.AuronLoadPrivy().catch(function(){});}catch(_e){}};
  if(_hadPrivy&&_hasTokens){setTimeout(_warmPrivy,1200);}
  else if('requestIdleCallback' in window){requestIdleCallback(_warmPrivy,{timeout:1500});}
  else{setTimeout(_warmPrivy,1500);}
}catch(_e){}
discover();loadEth();
document.addEventListener('click',function(e){var m=g('walletMenu');if(!m||!m.classList.contains('open'))return;if(!e.target.closest||!e.target.closest('.wallet-wrap'))m.classList.remove('open');});
function boot(){render();softReconnect();renderPfProfile();renderTradeHistory();}
if(document.readyState!=='loading')boot();else document.addEventListener('DOMContentLoaded',boot);
})();

try{document.addEventListener('click',function(e){var t=e.target;if(t&&String(t.textContent||'').indexOf('ETH')>=0&&t.closest&&t.closest('.wallet,.wallet-btn,.top-wallet,#walletBtn')){refreshBalance();toast('Balance refreshed');}});}catch(_e){}
