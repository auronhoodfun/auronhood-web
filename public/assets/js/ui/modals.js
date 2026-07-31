/* ============================================================
   Auron — Modals
   Buy popup and Create Token modal (functional, localStorage-backed).
   ============================================================ */
/* ---- BUY popup ---- */
function openBuy(id){const tk=AURON.get(id);if(!tk)return;let o=$('#buyOverlay');if(!o){o=document.createElement('div');o.id='buyOverlay';o.className='overlay';document.body.appendChild(o);}
  o.innerHTML=`<div class="modal sm"><div class="modal-head"><div class="row" style="gap:12px"><div class="av round" style="width:40px;height:40px;${tk.image?`background-image:url('${tk.image}')`:`background:linear-gradient(135deg,hsl(${tk.hue},78%,56%),hsl(${tk.hue2},72%,40%))`}">${tk.image?'':`<span>${tk.symbol.slice(0,3)}</span>`}</div><div><h2 style="font-size:16px">${tk.name} ${(window.tokenTags?tokenTags(tk):(tk.auron?AUR_TAG:''))}</h2><div class="mono dim" style="font-size:12px">$${tk.symbol} · ${fmtPrice(tk.price)}</div></div></div><button class="icon-btn" onclick="closeBuy()"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="pad trade">
      <div class="tabs"><button class="buy on" id="bp-buy" onclick="buySide('buy')">Buy</button><button class="sell" id="bp-sell" onclick="buySide('sell')">Sell</button></div>
      <div class="amount"><div class="row between"><span class="mono dim" style="font-size:11px">YOU PAY</span><span class="mono dim" style="font-size:11px">Balance ${(window.AuronWallet&&AuronWallet().connected)?(AuronWallet().balanceEth||0).toFixed(4):'0.00'}</span></div><div class="row" style="gap:8px"><input value="0.1" id="bp-in"><span class="mono pay-cur">${ethSVG(14)} ETH</span></div></div>
      <div class="chips"><button onclick="bpSet('0.05')">0.05</button><button onclick="bpSet('0.1')">0.1</button><button onclick="bpSet('0.5')">0.5</button><button onclick="bpSet('1')">1</button><button onclick="bpSet('5')">MAX</button></div>
      <div class="flip-wrap"><button class="flip-btn" onclick="buySide(document.getElementById('bp-buy').classList.contains('on')?'sell':'buy')" title="Flip direction" aria-label="Flip buy and sell"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 4v15"/><path d="M20.5 15.5 17 19l-3.5-3.5"/><path d="M7 20V5"/><path d="M3.5 8.5 7 5l3.5 3.5"/></svg></button></div>
      <div class="amount"><div class="row between"><span class="mono dim" style="font-size:11px">YOU RECEIVE ≈</span></div><div class="row" style="gap:8px"><input id="bp-out" readonly><span class="mono" style="font-weight:700">$${tk.symbol}</span></div></div>
      <div style="margin:12px 0"><div class="kv"><span>Price impact</span><b class="pos">0.12%</b></div><div class="kv"><span>LP fee</span><b>1.00%</b></div><div class="kv"><span>Route</span><b>${tk.fairStock?('ETH → $'+(tk.pairSymbol||'STOCK')+' → $'+tk.symbol):'Auron Router'}</b></div></div>
      <button class="btn btn-primary btn-lg" style="width:100%" onclick="bpSwap(this)" ${(tk.auronhood&&window.Auronhood&&Auronhood.tradingLockReason&&Auronhood.tradingLockReason(tk))?'disabled':''}>${(tk.auronhood&&window.Auronhood&&Auronhood.tradingLockReason&&Auronhood.tradingLockReason(tk))?'Preparing Liquidity':((window.AuronWallet&&AuronWallet().connected)?'Swap':'Connect Wallet')}</button>
      <div class="placeholder-note">${tk.fairStock?('⚡ Fair Stock · paired with $'+(tk.pairSymbol||'STOCK')+' · swaps auto-route through the stock pool.'):((tk.auronhood&&window.Auronhood&&Auronhood.tradingLockReason&&Auronhood.tradingLockReason(tk))?'Trading unlocks after liquidity activation.':'⚡ Swaps route through the Auron Router on Robinhood Chain.')}</div>
    </div></div>`;
  o.classList.add('open');window.__buyTk=tk;bpCalc();
  $('#bp-in').oninput=bpCalc;
}
function closeBuy(){$('#buyOverlay')?.classList.remove('open');}
function buySide(s){const buy=s==='buy';$('#bp-buy').classList.toggle('on',buy);$('#bp-sell').classList.toggle('on',!buy);const tk=window.__buyTk;const pc=document.querySelector('#buyOverlay .pay-cur');if(pc&&tk)pc.innerHTML=buy?(ethSVG(14)+' ETH'):('$'+tk.symbol);bpCalc();}
function bpSet(v){const i=$('#bp-in');if(i){i.value=v;bpCalc();}}
let __bpQid=0;
async function bpCalc(){const tk=window.__buyTk;if(!tk)return;const isBuy=$('#bp-buy')?.classList.contains('on');const amt=+($('#bp-in')?.value||0);const o=$('#bp-out');if(!o)return;if(!(amt>0)){o.value='';return;}
  // FAIR STOCK coins: quote through the stock route (ETH -> stock -> coin)
  if(tk.fairStock&&window.AuronStockTrade){const ST=window.AuronStockTrade;const qid=++__bpQid;o.value='…';try{
      const q=isBuy?await ST.quoteCoinBuy(tk.address,tk.pairSymbol||tk.pairAddress,amt):await ST.quoteCoinSell(tk.address,tk.pairSymbol||tk.pairAddress,amt);
      if(qid!==__bpQid)return;const outn=+(ST.format(q.amountOut||0n));
      o.value=outn>0?outn.toLocaleString('en-US',{maximumFractionDigits:isBuy?2:6}):'';return;
    }catch(e){if(qid!==__bpQid)return;o.value='';return;}}
  const W3=window.AuronWeb3;const addr=tk.address||'';const onchain=W3&&W3.quoteBuy&&/^0x[0-9a-fA-F]{40}$/.test(addr)&&!/^0x0+$/.test(addr);
  if(onchain){const qid=++__bpQid;o.value='…';try{const outWei=isBuy?await W3.quoteBuy(addr,amt):await W3.quoteSell(addr,amt);if(qid!==__bpQid)return;const outn=+W3.formatEther(outWei||0n);if(outn>0){o.value=outn.toLocaleString('en-US',{maximumFractionDigits:isBuy?2:6});return;}}catch(e){if(qid!==__bpQid)return;}}
  const px=+tk.price||0;const ethUsd=(window.AuronEthUsd&&+AuronEthUsd())||1577;const out=isBuy?(px>0?amt*ethUsd/px:0):(amt*px/ethUsd);o.value=out?out.toLocaleString('en-US',{maximumFractionDigits:isBuy?2:6}):'';}
async function bpSwap(btn){
  const tk=window.__buyTk;if(!tk)return;
  const W=(window.AuronWallet?AuronWallet():{connected:false});
  if(!W.connected){if(window.AuronPrivy&&AuronPrivy.login)AuronPrivy.login();else if(window.connectWallet)connectWallet();return;}
  if(tk.auronhood&&window.Auronhood&&Auronhood.tradingLockReason){const reason=Auronhood.tradingLockReason(tk);if(reason){toast(reason);return;}}
  const W3=window.AuronWeb3;
  const isFS=tk.fairStock===true;
  if(isFS&&!window.AuronStockTrade){toast('Fair Stock engine still loading, try again in a moment.');return;}
  if(!isFS&&(!W3||!W3.buy)){toast('Swap engine still loading, try again in a moment.');return;}
  const isBuy=$('#bp-buy').classList.contains('on');
  const amt=+($('#bp-in')?.value||0);
  if(!(amt>0)){toast('Enter an amount first.');return;}
  const old=btn.textContent;btn.disabled=true;
  try{
    let res;
    if(isFS){const ST=window.AuronStockTrade;const pair=tk.pairSymbol||tk.pairAddress;
      if(isBuy){btn.textContent='Swapping…';res=await ST.buyCoin({coin:tk.address,quoteStock:pair,ethAmount:amt,slippagePct:8});}
      else{btn.textContent='Approving & swapping…';res=await ST.sellCoin({coin:tk.address,quoteStock:pair,tokenAmount:amt,slippagePct:8});}}
    else if(isBuy){btn.textContent='Swapping…';res=await W3.buy({token:tk.address,ethAmount:amt,slippagePct:8});}
    else{btn.textContent='Approving & swapping…';res=await W3.sell({token:tk.address,tokenAmount:amt,slippagePct:8});}
    const outv=(($('#bp-out')&&$('#bp-out').value)||'').replace(/,/g,'');
    const tokQty=isBuy?(+outv||0):amt;
    var _ethAmt=isBuy?amt:(+outv||0);if(window.AuronRecordTrade)AuronRecordTrade({addr:tk.address,sym:tk.symbol,side:isBuy?'buy':'sell',eth:_ethAmt,tokens:tokQty,px:+tk.price||0,hash:(res&&res.hash)});
    toast('✅ Swap complete · '+String((res&&res.hash)||'').slice(0,10)+'…');closeBuy();
  }catch(e){console.error('[bpSwap]',e);toast('Swap failed: '+String((e&&e.shortMessage)||(e&&e.message)||'error').slice(0,90));}
  btn.disabled=false;btn.textContent=(W.connected?'Swap':old);
}


/* ============================================================
   CREATE TOKEN modal (functional — saves to AURON user store)
   ============================================================ */
let createStep=0;
window.__ctImg=null;      /* logo data-URL (auto-resized) */
let ctSocOpen=false;      /* social links collapsible */
let ctAdvOpen=false;      /* advanced settings collapsible */
let ctAirOn=true;         /* normal token launches can toggle this; NFT bonding keeps it required */

/* ---- small inline icons ---- */
const CT_UPLOAD='<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/><path d="M12 4v11M8 8l4-4 4 4"/></svg>';
const CT_PLUS='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const CT_CHK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';

function openCreate(){let o=$('#createOverlay');if(!o){o=document.createElement('div');o.id='createOverlay';o.className='overlay';o.innerHTML=`<div class="modal ct-modal"><div class="modal-head"><h2>Create Token</h2><button class="icon-btn" onclick="closeCreate()"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div id="createBody"></div></div>`;document.body.appendChild(o);}o.classList.add('open');createStep=0;window.__ctImg=null;ctSocOpen=false;ctAdvOpen=false;ctAirOn=true;window.__ctForm={};ctWarmStocks();renderCreate();}
/* FAIR STOCKS: pair selector data (WETH + curated stocks from stockTokens.json) */
function ctWarmStocks(){try{if(window.AuronStocks&&!window.__ctStocks){window.AuronStocks.list().then(function(l){window.__ctStocks=l||[];const sel=document.getElementById('ct-pair');if(sel){const cur=(window.__ctForm&&window.__ctForm.pair)||'WETH';sel.innerHTML=ctPairOptions(cur);}});}}catch(_){}}
function ctPairOptions(sel){sel=String(sel||'WETH');let h='<option value="WETH"'+(sel==='WETH'?' selected':'')+'>WETH · classic (default)</option>';(window.__ctStocks||[]).forEach(function(s){h+='<option value="'+s.symbol+'"'+(sel===s.symbol?' selected':'')+'>'+s.symbol+' · '+(s.name||'')+' (Fair Stock)</option>';});return h;}
function ctPairStock(){const p=(window.__ctForm&&window.__ctForm.pair)||'WETH';if(p==='WETH')return null;return (window.__ctStocks||[]).find(function(s){return s.symbol===p;})||null;}
function closeCreate(){$('#createOverlay')?.classList.remove('open');}

/* keep field values across step switches */
function ctEthUsd(){return (window.AuronEthUsd&&+window.AuronEthUsd())||3500;}
function ctStartMcapUsd(){return 5000;}
function ctSnapshot(){const f=window.__ctForm||{};['name','sym','sup','desc','devbuy'].forEach(k=>{const el=$('#ct-'+k);if(el)f[k]=el.value;});['x','tg','web','dc'].forEach(k=>{const el=$('#ct-soc-'+k);if(el)f['soc_'+k]=el.value;});if($('#ct-fee'))f.feeCreator=ctResolve('fee',1.5,1.5,5);const pairEl=$('#ct-pair');if(pairEl)f.pair=pairEl.value||'WETH';const psub=$('#ct-pair-sub');if(psub)psub.innerHTML=(f.pair&&f.pair!=='WETH')?'⚡ Fair Stock · 60% locked LP + 5/10/25% vaults · buyable with ETH':'Classic launch · vaults, vesting & airdrop';f.mcap=ctStartMcapUsd();f.mcapWeth=10;f.airdrop=ctAirOn;window.__ctForm=f;return f;}
function ctResolve(grp,def,min,max){const hid=document.getElementById('ct-'+grp);if(!hid)return def;let v=hid.value;if(v==='custom'){const c=document.getElementById('ct-'+grp+'-cust');v=c?c.value:def;}v=parseFloat(String(v).replace(/[,$\s]/g,''));if(!isFinite(v))v=def;return Math.max(min,Math.min(max,v));}
function ctAllocFromForm(f){f=f||{};const vaultBps=3000;const vestingBps=1000;const airdropBps=500;const burnPoolBps=2500;const liquidityBps=6000;return {totalSupply:'1000000000',origin:'launchpad',vaultBps:vaultBps,vestingBps:vestingBps,airdropEnabled:true,airdropVaultShareBps:1667,airdropBps:airdropBps,burnPoolBps:burnPoolBps,liquidityBps:liquidityBps,status:'PENDING_ATOMIC_LAUNCH',vaultSchema:'FOUR_VAULTS_V20',rules:{treasuryEnabled:false,vaultContains:['airdrop','burn'],burnSchedule:{firstBurnAfterHours:24,epochLengthHours:240,fixedBurnBps:1000,basis:'REMAINING_BURN_VAULT'}}};}
function ctChip(grp,val,el){const row=el.parentNode;row.querySelectorAll('.ct-seg-b').forEach(b=>b.classList.remove('on'));el.classList.add('on');const hid=document.getElementById('ct-'+grp);if(hid)hid.value=val;const cust=document.getElementById('ct-'+grp+'-cust');if(cust){cust.style.display=(val==='custom')?'block':'none';if(val==='custom')cust.focus();}}
function segGroup(grp,presets,sel,unit){sel=+sel;unit=unit||'';const fmt=(p)=>unit==='$'?('$'+(+p).toLocaleString('en-US')):(p+unit);const isP=presets.some(p=>Math.abs(p-sel)<1e-9);let h='<div class="ct-seg-row">';presets.forEach(p=>{h+=`<button type="button" class="ct-seg-b${(isP&&Math.abs(p-sel)<1e-9)?' on':''}" onclick="ctChip('${grp}',${p},this)">${fmt(p)}</button>`;});h+=`<button type="button" class="ct-seg-b${!isP?' on':''}" onclick="ctChip('${grp}','custom',this)">Custom</button>`;h+='</div>';h+=`<input id="ct-${grp}" type="hidden" value="${!isP?'custom':sel}">`;h+=`<input id="ct-${grp}-cust" class="ct-cust-in" inputmode="decimal" placeholder="${unit==='$'?'e.g. 10000':'e.g. 2.5'}" value="${!isP?sel:''}" style="display:${!isP?'block':'none'};margin-top:8px">`;return h;}
function ctVal(k,d){const f=window.__ctForm||{};return (f[k]!=null&&f[k]!=='')?f[k]:(d||'');}
function ctNum(s){const n=parseFloat(String(s==null?'':s).replace(/[,$\s]/g,''));return isFinite(n)?n:0;}
function ctFmtInt(n){return Math.round(n).toLocaleString('en-US');}
function ctHue(str){let h=0;str=String(str||'A');for(let i=0;i<str.length;i++)h=(h+str.charCodeAt(i)*7)%360;return h;}

function ctStyles(){return `
.ct-modal{border-radius:26px}
.ct-modal .modal-head{padding:20px 22px}
.ct-modal .pad{padding:22px}
/* stepper */
.ct-steps{display:flex;align-items:center;gap:14px;padding:16px 22px;border-bottom:1px solid var(--line)}
.ct-stp{display:flex;align-items:center;gap:8px;font-family:var(--display);font-size:11.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--txt-3);white-space:nowrap}
.ct-stp.on{color:var(--txt)}
.ct-stp .n{width:23px;height:23px;border-radius:8px;background:var(--panel-2);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700}
.ct-stp.on .n{background:var(--txt);color:var(--panel);border-color:var(--txt)}
.ct-stp-bar{flex:1;height:3px;border-radius:3px;background:var(--line);overflow:hidden}
.ct-stp-bar i{display:block;height:100%;border-radius:3px;background:var(--accent);transition:width .35s cubic-bezier(.4,0,.2,1)}
/* logo upload */
.ct-logo{display:flex;align-items:center;gap:16px;padding:15px;border:1px solid var(--line);border-radius:20px;background:var(--panel-2);cursor:pointer;transition:border-color .18s,box-shadow .18s,transform .12s}
.ct-logo:hover{border-color:var(--txt-3);box-shadow:var(--shadow)}
.ct-logo:active{transform:scale(.99)}
.ct-logo-prev{position:relative;width:74px;height:74px;border-radius:22px;flex:none;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,rgba(185,255,102,.24),rgba(185,255,102,.24));border:1px solid var(--line);color:var(--accent)}
.ct-logo-prev.has{border:none;box-shadow:0 0 0 1px var(--line)}
.ct-logo-badge{position:absolute;right:-5px;bottom:-5px;width:27px;height:27px;border-radius:50%;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;border:2.5px solid var(--panel-2);box-shadow:0 3px 9px rgba(185,255,102,.42)}
.ct-logo-tx b{font-family:var(--display);font-size:14.5px;font-weight:700;color:var(--txt)}
.ct-logo-tx .s{display:block;margin-top:4px;font-size:11.5px;color:var(--txt-2)}
/* rows */
.ct-row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ct-net{display:flex;align-items:center;gap:8px;height:46px;padding:0 14px;border:1px solid var(--line);border-radius:14px;background:var(--panel-2);font-weight:600;font-size:14px;color:var(--txt)}
.ct-modal .field input,.ct-modal .field textarea{border-radius:14px}
/* collapsible box */
.ct-box{border:1px solid var(--line);border-radius:18px;padding:0 16px;margin-top:14px;background:var(--panel)}
.ct-box-tg{display:flex;width:100%;align-items:center;justify-content:space-between;background:none;border:none;cursor:pointer;color:var(--txt);padding:16px 0;font-size:14px;font-weight:700;font-family:var(--display)}
.ct-box-tg .cx{color:var(--txt-3);font-size:20px;font-weight:400;line-height:1}
.ct-box-sub{color:var(--txt-3);font-weight:500;font-size:12px}
.ct-box-bd{padding-bottom:16px}
/* social icons */
.ct-soc{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ct-soc-in{display:flex;align-items:center;gap:9px;border:1px solid var(--line);border-radius:14px;padding:0 12px;background:var(--panel-2);transition:border-color .16s}
.ct-soc-in svg{width:17px;height:17px;color:var(--txt-2);flex:none}
.ct-soc-in input{border:none;background:none;height:44px;flex:1;color:var(--txt);font-size:13px;outline:none;font-family:var(--mono)}
.ct-soc-in:focus-within{border-color:var(--line-2)}
/* seg buttons — neutral grey + press effect */
.ct-seg-row{display:flex;flex-wrap:wrap;gap:8px}
.ct-seg-b{flex:1;min-width:52px;padding:10px 6px;border:1px solid var(--line);border-radius:12px;background:var(--panel-2);color:var(--txt-2);font-weight:700;font-size:13px;cursor:pointer;font-family:var(--mono);transition:transform .12s,background .16s,color .16s,border-color .16s,box-shadow .16s}
.ct-seg-b:hover{border-color:var(--txt-3);color:var(--txt)}
.ct-seg-b:active{transform:scale(.92)}
.ct-seg-b.on{background:var(--txt);border-color:var(--txt);color:var(--panel);box-shadow:0 7px 18px -9px var(--txt)}
.ct-cust-in{width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:12px;background:var(--panel-2);color:var(--txt);font-family:var(--mono);outline:none}
.ct-cust-in:focus{border-color:var(--line-2)}
/* dev buy — small (3-digit) */
.ct-dev{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:12px;padding:0 12px;background:var(--panel-2);width:132px;transition:border-color .16s}
.ct-dev:focus-within{border-color:var(--line-2)}
.ct-dev input{border:none;background:none;flex:1;padding:11px 0;color:var(--txt);font-family:var(--mono);width:100%;outline:none;text-align:right;min-width:0}
.ct-dev-u{font-weight:700;font-size:13px;color:var(--txt-2);display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
/* clean notice */
.ct-note{border:1px solid var(--line);border-radius:12px;background:var(--panel-2);padding:12px 14px;font-family:var(--mono);font-size:12.5px;color:var(--txt);font-weight:600}
.ct-sub{font-size:11px;color:var(--txt-3);margin-top:8px}
.ct-info{display:inline-flex;width:15px;height:15px;border-radius:50%;border:1px solid currentColor;color:var(--txt-3);font-size:10px;font-style:normal;align-items:center;justify-content:center;cursor:help;vertical-align:middle;margin-left:4px}
/* community airdrops toggle */
.ct-air-tog{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;padding:15px 16px;border:1px solid var(--line);border-radius:18px;background:var(--panel)}
.ct-air-tog .t b{font-family:var(--display);font-size:14px;font-weight:700;color:var(--txt)}
.ct-air-tog .t .s{display:block;font-size:11.5px;color:var(--txt-2);margin-top:2px}
.ct-sw{position:relative;width:46px;height:27px;border-radius:999px;background:var(--line-2);transition:background .2s;flex:none;border:none;cursor:pointer}
.ct-sw i{position:absolute;top:3px;left:3px;width:21px;height:21px;border-radius:50%;background:#fff;transition:left .2s;box-shadow:0 1px 3px rgba(0,0,0,.32)}
.ct-sw.on{background:var(--accent)}
.ct-sw.on i{left:22px}
/* airdrop terminal panel */
.ct-air{margin-top:10px;border:1px solid var(--line);border-radius:16px;padding:16px 18px;background:var(--panel-2);font-family:var(--mono)}
.ct-air-h{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;color:var(--txt)}
.ct-air-tag{font-size:11px;color:var(--accent);font-weight:700}
.ct-air-desc{font-size:11.5px;color:var(--txt-2);margin-top:6px}
.ct-air-cat{margin-top:14px;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--txt-3);font-weight:700}
.ct-air-li{display:flex;align-items:center;gap:9px;font-size:12.5px;color:var(--txt);margin-top:8px}
.ct-air-li svg{width:14px;height:14px;color:var(--green);flex:none}
.ct-air-div{height:1px;background:var(--line);margin:15px 0}
.ct-air-t{display:flex;justify-content:space-between;gap:14px;font-size:12px;padding:4px 0;color:var(--txt-2)}
.ct-air-t b{color:var(--txt);font-weight:600;text-align:right}
.ct-air-note{font-size:10.5px;color:var(--txt-3);margin-top:13px;line-height:1.55}
.ct-air-note a{color:var(--accent);font-weight:600}
/* review */
.ct-rv{text-align:center}
.ct-rv-coin{width:100%;max-width:300px;margin:0 auto;aspect-ratio:1;border-radius:32px;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;border:1px solid var(--line)}
.ct-rv-badge{position:absolute;left:16px;top:16px;width:38px;height:38px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 5px 14px rgba(0,0,0,.2);z-index:2}
.ct-rv-sym{font-family:var(--display);font-weight:900;font-size:66px;color:rgba(255,255,255,.92);letter-spacing:-.04em}
.ct-rv-name{font-family:var(--display);font-weight:800;font-size:23px;margin-top:18px;color:var(--txt)}
.ct-rv-tick{font-family:var(--mono);font-size:14px;color:var(--txt-2);margin-top:3px}
.ct-rv-kv{margin-top:20px;text-align:left;border:1px solid var(--line);border-radius:16px;padding:4px 16px;background:var(--panel-2)}
.ct-rv-kv .kv{padding:11px 0;border-bottom:1px solid var(--line)}
.ct-rv-kv .kv:last-child{border-bottom:none}
`;}

function ctAirPanel(){return `<div class="ct-air">
  <div class="ct-air-h"><span>Community Airdrops</span><span class="ct-air-tag">[Enabled]</span></div>
  <div class="ct-air-desc">5% of total supply is reserved for cumulative community claims</div>
  <div class="ct-air-cat">Reward Categories</div>
  <div class="ct-air-li">${CT_CHK}Trading Incentives</div>
  <div class="ct-air-li">${CT_CHK}Loss Protection</div>
  <div class="ct-air-li">${CT_CHK}Holder Rewards</div>
  <div class="ct-air-li">${CT_CHK}Trading Rebates</div>
  <div class="ct-air-div"></div>
  <div class="ct-air-t"><span>Airdrop Vault</span><b>5% of supply · fixed</b></div>
  <div class="ct-air-t"><span>Start Date</span><b>After launch schedule begins</b></div>
  <div class="ct-air-t"><span>Distribution</span><b>10 Epochs</b></div>
  <div class="ct-air-t"><span>Per Epoch</span><b>Scheduled release</b></div>
  <div class="ct-air-t"><span>Eligibility</span><b>On-Chain Activity</b></div>
  <div class="ct-air-t"><span>Selection</span><b>Automatic</b></div>
  <div class="ct-air-note">Claims are calculated automatically from eligible activity. <a href="/docs#airdrops">View Details</a></div>
</div>`;}

function ctStepper(step){const p=step>=1?100:0;return `<div class="ct-steps"><div class="ct-stp on"><span class="n">${step>=1?'\u2713':'1'}</span>Token</div><div class="ct-stp-bar"><i style="width:${p}%"></i></div><div class="ct-stp ${step>=1?'on':''}"><span class="n">2</span>Review</div></div>`;}

function renderCreate(){const b=$('#createBody');if(!b)return;const img=window.__ctImg;
  if(createStep===0){b.innerHTML=`<style>${ctStyles()}</style>${ctStepper(0)}
    <div class="pad">
    <div class="field"><label>Token Image</label>
      <div class="ct-logo" onclick="ctPickImg()">
        <div class="ct-logo-prev ${img?'has':''}" id="ct-prev" style="${img?`background-image:url('${img}');background-size:cover;background-position:center`:''}">${img?'':CT_UPLOAD}<span class="ct-logo-badge">${CT_PLUS}</span></div>
        <div class="ct-logo-tx"><b id="ct-up-text">${img?'Change image':'Upload logo'}</b><span class="s">PNG, JPG or SVG \u00b7 auto-resized to 256px \u00b7 stored locally</span></div>
      </div>
    </div>
    <div class="ct-row2">
      <div class="field" style="margin-bottom:0"><label>Token Name</label><input id="ct-name" placeholder="e.g. Auron" value="${ctVal('name')}"></div>
      <div class="field" style="margin-bottom:0"><label>Ticker</label><input id="ct-sym" placeholder="e.g. AUR" maxlength="12" value="${ctVal('sym')}"></div>
    </div>
    <div class="ct-row2" style="margin-top:16px">
      <div class="field" style="margin-bottom:0"><label>Total Supply</label><input id="ct-sup" value="1,000,000,000" readonly></div>
      <div class="field" style="margin-bottom:0"><label>Network</label><div class="ct-net">${baseSVG(18)} Robinhood Chain</div></div>
    </div>
    <div class="field" style="margin-top:16px"><label>Liquidity Pair <span class="ct-info" data-tip="WETH and FAIR STOCK use the same 60/5/10/25 allocation. Fair Stock liquidity is quoted in the selected tokenized stock; buyers still pay with ETH.">i</span></label>
      <select id="ct-pair" class="ct-cust-in" style="display:block" onchange="ctSnapshot();">${ctPairOptions(ctVal('pair','WETH'))}</select>
      <div class="ct-sub" id="ct-pair-sub">${(ctVal('pair','WETH')==='WETH')?'Classic launch · vaults, vesting & airdrop':'⚡ Fair Stock · 60% locked LP + 5/10/25% vaults · buyable with ETH'}</div>
    </div>
    <div class="field" style="margin-top:16px"><label>Description</label><textarea rows="3" id="ct-desc" placeholder="What is your token about?">${ctVal('desc')}</textarea></div>
    <div class="ct-box">
      <button type="button" class="ct-box-tg" onclick="ctToggleSoc()"><span>Social Links <span class="ct-box-sub">(optional)</span></span><span class="cx">${ctSocOpen?'\u2212':'+'}</span></button>
      <div class="ct-box-bd" style="display:${ctSocOpen?'block':'none'}">
        <div class="ct-soc">
          <div class="ct-soc-in">${IC.x}<input id="ct-soc-x" placeholder="x.com/yourtoken" value="${ctVal('soc_x')}"></div>
          <div class="ct-soc-in">${IC.tg}<input id="ct-soc-tg" placeholder="t.me/yourtoken" value="${ctVal('soc_tg')}"></div>
          <div class="ct-soc-in">${IC.globe}<input id="ct-soc-web" placeholder="yourtoken.xyz" value="${ctVal('soc_web')}"></div>
          <div class="ct-soc-in">${IC.dc}<input id="ct-soc-dc" placeholder="discord.gg/invite" value="${ctVal('soc_dc')}"></div>
        </div>
      </div>
    </div>
    <div class="ct-box">
      <button type="button" class="ct-box-tg" onclick="ctToggleAdv()"><span>Advanced Settings</span><span class="cx">${ctAdvOpen?'\u2212':'+'}</span></button>
      <div class="ct-box-bd" style="display:${ctAdvOpen?'block':'none'}">
        <div class="field"><label>Creator Fee <span class="ct-info" data-tip="Configured automatically during the atomic launch.">i</span></label>${segGroup('fee',[1.5,2,2.5,3,3.5,4,4.5,5],ctNum(ctVal('feeCreator',1.5)),'%')}</div>
        <div class="field"><label>Creator Vesting <span class="ct-info" data-tip="10% of supply reserved for the creator. 60-day cliff, then linear over 18 months.">i</span></label><div class="ct-note">10% • 60-Day Cliff • 18-Month Linear Vesting</div></div>
        <div class="field"><label>Vault Lock <span class="ct-info" data-tip="30% of supply is permanently allocated to Airdrop and Burn vaults.">i</span></label><div class="ct-note">30% Vault • 5% Airdrop + 25% Burn • No Treasury</div></div>
        ${ctAirPanel()}
      </div>
    </div>
    <div class="row" style="margin-top:20px;justify-content:flex-end"><button class="btn btn-primary" onclick="ctSnapshot();createStep=1;renderCreate()">Review</button></div></div>`;}
  else{ctSnapshot();const f=window.__ctForm||{};const nm=f.name||'Untitled';const sym=(f.sym||'?').toUpperCase();const supRaw='1,000,000,000';const supNum=ctNum(supRaw);const air=true;const airdropTok=supNum*0.05;const burnTok=supNum*0.25;const liquidityP=60;const startMcap=ctStartMcapUsd();const startPrice=startMcap/supNum;const hue=ctHue(sym);const fs=ctPairStock();
    const kvFS=fs?`<div class="ct-rv-kv">
        <div class="kv"><span>Network</span><b>${baseSVG(14)} Robinhood Chain</b></div>
        <div class="kv"><span>Type</span><b>⚡ Fair Stock · paired with $${fs.symbol}</b></div>
        <div class="kv"><span>Total Supply</span><b>1,000,000,000</b></div>
        <div class="kv"><span>Liquidity</span><b>60% of supply · locked forever</b></div>
        <div class="kv"><span>Airdrop Vault</span><b>5% · 10 epochs</b></div>
        <div class="kv"><span>Creator Vesting</span><b>10% · 60d cliff / 18mo</b></div>
        <div class="kv"><span>Burn Vault</span><b>25% · scheduled</b></div>
        <div class="kv"><span>Pool</span><b>$${sym} / $${fs.symbol} · Uniswap v4</b></div>
        <div class="kv"><span>Buyable With</span><b>ETH · auto-routed via $${fs.symbol}</b></div>
        <div class="kv"><span>Creator Earnings</span><b>65% of LP fees · treasury 35%</b></div>
        <div class="kv"><span>Vault Model</span><b>Same V20 contracts as classic token</b></div>
      </div>`:'';
    b.innerHTML=`<style>${ctStyles()}</style>${ctStepper(1)}
    <div class="pad ct-rv">
      <div class="ct-rv-coin ${img?'has':''}" style="${img?`background-image:url('${img}');background-size:cover;background-position:center`:`background:linear-gradient(150deg,hsl(${hue},72%,58%),hsl(${(hue+45)%360},70%,44%))`}">
        <div class="ct-rv-badge">${baseSVG(24)}</div>
        ${img?'':`<span class="ct-rv-sym">${sym.slice(0,3)}</span>`}
      </div>
      <div class="ct-rv-name">${nm}</div>
      <div class="ct-rv-tick">$${sym}${fs?` <span style="font-size:11px;font-weight:700;color:var(--accent)">⚡ $${fs.symbol} pair</span>`:''}</div>
      ${kvFS}
      <div class="ct-rv-kv" style="${fs?'display:none':''}">
        <div class="kv"><span>Network</span><b>${baseSVG(14)} Robinhood Chain</b></div>
        <div class="kv"><span>Total Supply</span><b>${supRaw}</b></div>
        <div class="kv"><span>Starting FDV</span><b>${fmtUsd(startMcap)}</b></div>
        <div class="kv"><span>Start Price</span><b>${fmtPrice(startPrice)}</b></div>
        <div class="kv"><span>Vesting Vault</span><b>10% \u00b7 60d / 18mo</b></div>
        <div class="kv"><span>Airdrop Vault</span><b>${ctFmtInt(airdropTok)} $${sym} · fixed</b></div>
        <div class="kv"><span>Burn Vault</span><b>${ctFmtInt(burnTok)} $${sym} · reserved</b></div>
        <div class="kv"><span>Creator Fee</span><b>${ctNum(f.feeCreator||1.5).toFixed(1)}% · automatic</b></div><div class="kv"><span>Liquidity Vault</span><b>${liquidityP}% of supply · activates atomically</b></div>
      </div>
      <div class="row between" style="margin-top:20px"><button class="btn btn-ghost" onclick="createStep=0;renderCreate()">Back</button><button class="btn btn-primary" onclick="ctLaunch()">${fs?'Launch Fair Stock':'Launch Token'}</button></div>
    </div>`;}
}
function ctToggleSoc(){ctSnapshot();ctSocOpen=!ctSocOpen;renderCreate();}
function ctToggleAdv(){ctSnapshot();ctAdvOpen=!ctAdvOpen;renderCreate();}
function ctToggleAir(){ctAirOn=true;toast('Airdrop is fixed at 5% for Create Token V20.');}
/* image pick + auto-resize to 256px square (keeps localStorage small) */
function ctPickImg(){const inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.onchange=function(){const file=inp.files&&inp.files[0];if(!file)return;if(file.size>6*1024*1024){toast('Image too large (max 6MB)');return;}ctResize(file,function(dataUrl){window.__ctImg=dataUrl;const p=$('#ct-prev');if(p){p.style.backgroundImage=`url('${dataUrl}')`;p.style.backgroundSize='cover';p.style.backgroundPosition='center';p.classList.add('has');p.innerHTML='<span class="ct-logo-badge">'+CT_PLUS+'</span>';}const tx=$('#ct-up-text');if(tx)tx.textContent='Change image';});};inp.click();}
function ctResize(file,cb){const r=new FileReader();r.onload=function(){const img=new Image();img.onload=function(){try{const S=256;const c=document.createElement('canvas');c.width=S;c.height=S;const ctx=c.getContext('2d');const scale=Math.max(S/img.width,S/img.height);const w=img.width*scale,h=img.height*scale;ctx.drawImage(img,(S-w)/2,(S-h)/2,w,h);cb(c.toDataURL('image/jpeg',0.85));}catch(e){cb(r.result);}};img.onerror=function(){cb(r.result);};img.src=r.result;};r.readAsDataURL(file);}
if(typeof window.toast!=='function'){window.toast=function(m){try{var t=document.getElementById('wToast');if(!t){t=document.createElement('div');t.id='wToast';t.className='w-toast';document.body.appendChild(t);}t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(function(){t.classList.remove('on');},2800);}catch(_){try{console.log('[toast]',m);}catch(e){}}};}
function waitForAuronhoodReady(ms){
  ms=ms||6000;
  if(window.Auronhood&&window.Auronhood.enabled&&window.Auronhood.launchTestnetProject)return Promise.resolve(window.Auronhood);
  return new Promise(function(resolve){
    var done=false;
    function finish(v){if(done)return;done=true;try{window.removeEventListener('auron:auronhood-ready',onReady);}catch(_){}resolve(v||null);}
    function onReady(){finish(window.Auronhood||null);}
    try{window.addEventListener('auron:auronhood-ready',onReady,{once:true});}catch(_){}
    var t0=Date.now();
    (function tick(){
      if(window.Auronhood&&window.Auronhood.enabled&&window.Auronhood.launchTestnetProject)return finish(window.Auronhood);
      if(Date.now()-t0>=ms)return finish(null);
      setTimeout(tick,120);
    })();
  });
}
async function ctLaunch(){ctSnapshot();const f=window.__ctForm||{};const name=(f.name||'').trim();const sym=(f.sym||'').trim();
  if(!name||!sym){toast('Enter a name and symbol first');createStep=0;renderCreate();return;} if(!/^[A-Z0-9]{2,12}$/.test(String(sym).toUpperCase())){toast('Symbol must be 2-12 letters or numbers with no spaces');createStep=0;renderCreate();return;}
  if(!window.__ctImg){toast('Upload a token logo first');createStep=0;renderCreate();return;}
  const socials={};if(f.soc_x)socials.x=f.soc_x.trim();if(f.soc_tg)socials.tg=f.soc_tg.trim();if(f.soc_web)socials.web=f.soc_web.trim();if(f.soc_dc)socials.dc=f.soc_dc.trim();
  const feePct=Math.max(1.5,Math.min(5,(isFinite(+f.feeCreator)?+f.feeCreator:1.5)));const dev=parseFloat(f.devbuy||'0');const creatorFeeBps=Math.round(feePct*100);const allocation=ctAllocFromForm(f);const burnBps=allocation.burnPoolBps;const ethUsd=ctEthUsd();const startMcap=ctStartMcapUsd();const airdropOn=true;
  const W3=window.AuronWeb3;let Auronhood=window.Auronhood;const btn=document.querySelector('#createBody .btn-primary');const setBtn=(tx,d)=>{if(!btn)return;if(d){btn.innerHTML='<span class="btn-spin"></span>'+String(tx);btn.classList.add('is-deploying');}else{btn.textContent=tx;btn.classList.remove('is-deploying');}btn.disabled=!!d;};

  // FAIR STOCK launch path: stock-paired pool via AuronStockLaunchpad (one signature).
  const fsPair=ctPairStock();
  if(fsPair){
    try{
      setBtn('Deploying',true);
      const ST=window.AuronStockTrade;
      if(!(ST&&ST.ready&&ST.ready()))throw new Error('Fair Stock engine is not ready. Refresh the page and try again.');
      if(!(W3&&W3.uploadLogo))throw new Error('Upload failed. Check your connection and try again.');
      let imageURI='';
      try{
        const blob=await(await fetch(window.__ctImg)).blob();
        const file=new File([blob],'logo.jpg',{type:blob.type||'image/jpeg'});
        imageURI=await W3.uploadLogo(file);
        if(!/^https?:\/\//i.test(String(imageURI||'')))throw new Error('invalid upload URL');
      }catch(e){throw new Error('Upload failed. Check your connection and try again.');}
      setBtn('Launching '+sym+' / '+fsPair.symbol,true);
      const res=await ST.createStockCoin({name:name,symbol:sym,quote:fsPair.symbol});
      const addr=String(res.token||'').toLowerCase();
      if(!/^0x[0-9a-f]{40}$/.test(addr))throw new Error('Launch reverted (no token address).');
      // Server-side verified sync so EVERY visitor sees this launch (mirrors V20 flow).
      // Best-effort: the coin exists on-chain either way; local record below still saves.
      try{
        await fetch('/api/v20/stock-launch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          chainId:(window.AURON_WALLET_CFG&&window.AURON_WALLET_CFG.chain&&window.AURON_WALLET_CFG.chain.id)||4663,tokenAddress:addr,creatorAddress:(ST.getAccount&&ST.getAccount())||'',txHash:res.hash,
          name:name,symbol:sym,description:(f.desc||'').trim(),imageUrl:imageURI,
          pairSymbol:fsPair.symbol,metadata:{socials:socials}
        })});
      }catch(_e){console.warn('[fairstock] server sync pending; koin tetap live on-chain');}
      const t=window.AURON.addUserToken({
        address:addr,name:name,symbol:sym,image:imageURI||null,description:(f.desc||'').trim()||null,
        supply:'1000000000',creatorFeeBps:0,routerFeeBps:0,socials:socials,official:false,
        creator:(ST.getAccount&&ST.getAccount())||null,txHash:res.hash,chainId:(window.AURON_WALLET_CFG&&window.AURON_WALLET_CFG.chain&&window.AURON_WALLET_CFG.chain.id)||4663,onchain:true,
        origin:'stock-launchpad',fairStock:true,pairSymbol:fsPair.symbol,pairAddress:fsPair.address,
        startMcap:5000,tradingActive:true,liquidityActive:true,liquidityTxHash:res.hash,
        allocationPlan:allocation,liquidityBps:6000,airdropBps:500,vestingBps:1000,burnPoolBps:2500,vaultBps:3000,
        liquidityAddress:res.vaults&&res.vaults.liquidityVault,airdropAddress:res.vaults&&res.vaults.airdropVault,
        vestingAddress:res.vaults&&res.vaults.vestingVault,governanceBurnAddress:res.vaults&&res.vaults.burnVault
      });
      window.__ctImg=null;window.__ctForm={};
      closeCreate();
      toast('🎉 '+t.symbol+' live · Fair Stock paired with '+fsPair.symbol+' · buyable with ETH');
      try{['renderFeatured','renderCols','renderTrending','renderMarket','renderGrid','renderExplore'].forEach(fn=>{if(typeof window[fn]==='function')window[fn]();});}catch(e){}
      setTimeout(function(){location.href='/token?t='+t.address;},800);
    }catch(e){
      console.error('[ctLaunch fairstock]',e);
      toast('Launch failed: '+String((e&&e.shortMessage)||(e&&e.message)||'error').slice(0,120));
      setBtn('Launch Fair Stock',false);
    }
    return;
  }

  // Robinhood launch path. Do not fall back to the old protected ERC-20 launcher,
  // because Auron is now configured to create native Robinhood tokens on Robinhood Chain first.
  try{
    setBtn('Deploying',true);
    Auronhood=await waitForAuronhoodReady(7000);
    if(!(Auronhood&&Auronhood.enabled&&Auronhood.launchTestnetProject)){
      throw new Error('Robinhood launch module is not ready. Refresh the page and make sure the launch engine and its CDN imports can load.');
    }
    setBtn('Deploying',true);
    let imageURI='';
    if(!(W3&&W3.uploadLogo)) throw new Error('Upload failed. Check your connection and try again.');
    try{
      setBtn('Deploying',true);
      const blob=await(await fetch(window.__ctImg)).blob();
      const file=new File([blob],'logo.jpg',{type:blob.type||'image/jpeg'});
      imageURI=await W3.uploadLogo(file);
      if(!/^https?:\/\//i.test(String(imageURI||''))) throw new Error('invalid upload URL');
      const verify=await fetch(imageURI,{method:'HEAD',cache:'no-store'}).catch(()=>null);
      if(verify&&!verify.ok) throw new Error('uploaded file is not reachable');
    }catch(e){
      throw new Error('Upload failed. Check your connection and try again.');
    }
    setBtn('Deploying',true);
    const rec=await Auronhood.launchTestnetProject({
      name:name,symbol:sym,decimals:18,supply:'1000000000',supplyCap:'1000000000',
      description:(f.desc||'').trim(),imageUrl:imageURI,socials:socials,
      creatorFeeBps:creatorFeeBps,startMcap:startMcap,startMcapWeth:0,ethUsd:ethUsd,requireV20:true,allocation:allocation,vaultBps:allocation.vaultBps,vestingBps:allocation.vestingBps,airdropBps:allocation.airdropBps,burnPoolBps:allocation.burnPoolBps,origin:'launchpad',contractURI:'',
      onLog:function(n){try{console.log('[Auronhood]',n);var msg=String(n||'');setBtn('Deploying',true);}catch(_){} }
    });
    const addr=String(rec.testnet&&rec.testnet.tokenAddress||'').toLowerCase();
    const t=window.AURON.addUserToken({
      address:addr,name:name,symbol:sym,image:imageURI||null,description:(f.desc||'').trim()||null,
      supply:'1000000000',routerFeeBps:150,creatorFeeBps:creatorFeeBps,burnBps:burnBps,startMcap:startMcap,
      devBuyEth:isNaN(dev)?0:dev,socials:socials,official:false,airdrop:airdropOn,creator:rec.creator,
      txHash:rec.testnet&&rec.testnet.txHash,chainId:(window.AURON_WALLET_CFG&&window.AURON_WALLET_CFG.chain&&window.AURON_WALLET_CFG.chain.id)||4663,onchain:true,auronhood:true,version:'v20',
      launchStage:rec.launchStage,auronhoodProjectId:rec.projectId,auronhoodSalt:rec.auronhood&&rec.auronhood.salt,auronhoodVariant:'ASSET',
      testnetTokenAddress:addr,testnetStartedAt:rec.testnet&&rec.testnet.startedAt,testnetEndsAt:rec.testnet&&rec.testnet.endsAt,
      mainnetTokenAddress:null,origin:'launchpad',allocationPlan:rec.allocationPlan||allocation,airdropSchedule:rec.airdropSchedule||null,vaultPlan:rec.vaultPlan||null,liquidityPlan:rec.liquidityPlan||null,
      vestingBps:allocation.vestingBps,airdropBps:allocation.airdropBps,burnPoolBps:allocation.burnPoolBps,liquidityBps:allocation.liquidityBps,
      tradingActive:!!(rec.liquidity&&rec.liquidity.active),liquidityActive:!!(rec.liquidity&&rec.liquidity.active),liquidityPool:rec.liquidity&&(rec.liquidity.poolId||rec.liquidity.pool)||null,
      liquidityTxHash:rec.liquidity&&rec.liquidity.txHash||null,liquidityPositionId:rec.liquidity&&rec.liquidity.positionId||null
    });
    window.__ctImg=null;window.__ctForm={};
    closeCreate();
    toast('🎉 '+t.symbol+(t.liquidityActive?' live on Robinhood · Trading active':' live on Robinhood · Liquidity preparing'));
    try{['renderFeatured','renderCols','renderTrending','renderMarket','renderGrid','renderExplore'].forEach(fn=>{if(typeof window[fn]==='function')window[fn]();});}catch(e){}
    setTimeout(function(){location.href='/token?t='+t.address;},800);
    return;
  }catch(e){
    console.error('[ctLaunch] token launch failed:',e);
    var msg=e&&e.shortMessage||e&&e.message||'token launch failed';
    if(window.AuronDialog){AuronDialog({type:'warn',title:'Robinhood launch failed',message:msg,okText:'OK'});}else{toast(msg);}
    setBtn('Launch Token',false);
    return;
  }
}
window.openBuy=openBuy;window.closeBuy=closeBuy;window.buySide=buySide;window.bpSet=bpSet;window.bpCalc=bpCalc;window.bpSwap=bpSwap;
window.openCreate=openCreate;window.closeCreate=closeCreate;window.renderCreate=renderCreate;window.ctToggleSoc=ctToggleSoc;window.ctToggleAdv=ctToggleAdv;window.ctToggleAir=ctToggleAir;window.ctPickImg=ctPickImg;window.ctLaunch=ctLaunch;window.ctSnapshot=ctSnapshot;window.ctChip=ctChip;window.ctResolve=ctResolve;


/* ============================================================
   Auron — global centered dialog (validation + notices)
   Replaces native alert() with a branded, animated popup.
   API: AuronDialog({type:'error'|'info'|'success', title, message,
        fields:[id|el], items:[string], okText, onClose})
   ============================================================ */
(function(){
  if(window.AuronDialog)return;
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c];});}
  var IC={
    error:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 7.5v5.5"></path><path d="M12 16.6h.01"></path></svg>',
    info:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v5"></path><path d="M12 7.6h.01"></path></svg>',
    success:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>'
  };
  function resolve(f){if(!f)return null;if(typeof f==='string')return document.getElementById(f)||document.querySelector(f);return f;}
  function labelFor(el){if(!el)return '';if(el.getAttribute&&el.getAttribute('data-label'))return el.getAttribute('data-label');var box=el.closest?(el.closest('.field')||el.closest('.cn-card')||el.closest('.cc-field')):null;if(box){var l=box.querySelector('label');if(l)return (l.textContent||'').trim();}return (el.getAttribute&&(el.getAttribute('placeholder')||el.getAttribute('aria-label')))||'';}
  window.AuronDialog=function(opt){
    opt=opt||{};
    var type=opt.type==='info'?'info':(opt.type==='success'?'success':'error');
    var title=opt.title||(type==='error'?'Please check this':(type==='success'?'Done':'Heads up'));
    var msg=opt.message||'';
    var fields=(opt.fields||[]).map(resolve).filter(Boolean);
    var items=(opt.items||[]).slice();
    fields.forEach(function(el){el.classList.add('field-err');var clr=function(){el.classList.remove('field-err');el.removeEventListener('input',clr);el.removeEventListener('change',clr);};el.addEventListener('input',clr);el.addEventListener('change',clr);});
    var liHtml='';
    if(items.length){liHtml=items.map(function(t){return '<li><span class="av-dot"></span><span class="av-li-t">'+esc(t)+'</span></li>';}).join('');}
    else if(fields.length){liHtml=fields.map(function(el){var lb=labelFor(el)||'This field';return '<li><span class="av-dot"></span><b>'+esc(lb)+'</b><em>required</em></li>';}).join('');}
    var list=liHtml?'<ul class="av-dlg-list">'+liHtml+'</ul>':'';
    var o=document.createElement('div');o.className='av-dlg-overlay';
    o.innerHTML='<div class="av-dlg av-dlg-'+type+'" role="dialog" aria-modal="true"><button class="av-dlg-x" type="button" aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><path d="M6 6l12 12M18 6 6 18"/></svg></button><div class="av-dlg-ic">'+IC[type]+'</div><h3 class="av-dlg-t">'+esc(title)+'</h3>'+(msg?'<p class="av-dlg-m">'+esc(msg)+'</p>':'')+list+'<div class="av-dlg-foot"><button class="av-dlg-ok" type="button">'+esc(opt.okText||'Got it')+'</button></div></div>';
    document.body.appendChild(o);
    var closed=false;
    function done(){if(closed)return;closed=true;o.classList.remove('open');document.removeEventListener('keydown',onKey);setTimeout(function(){if(o.parentNode)o.parentNode.removeChild(o);},280);if(fields.length){try{fields[0].scrollIntoView({behavior:'smooth',block:'center'});}catch(e){}try{fields[0].focus({preventScroll:true});}catch(e){}}if(typeof opt.onClose==='function')opt.onClose();}
    function onKey(e){if(e.key==='Escape')done();}
    o.addEventListener('click',function(e){if(e.target===o)done();});
    o.querySelector('.av-dlg-x').addEventListener('click',done);
    o.querySelector('.av-dlg-ok').addEventListener('click',done);
    document.addEventListener('keydown',onKey);
    requestAnimationFrame(function(){requestAnimationFrame(function(){o.classList.add('open');});});
    return {close:done};
  };
})();
