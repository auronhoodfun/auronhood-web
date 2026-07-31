(function(){
  'use strict';

  function validAddress(value){
    return /^0x[0-9a-fA-F]{40}$/.test(String(value||''))&&!/^0x0{40}$/i.test(String(value||''));
  }
  function feeTokens(){
    var out=[],seen={};
    function add(t){
      t=t||{};var address=String(t.address||t.tokenAddress||t.testnetTokenAddress||'');
      if(!validAddress(address))return;
      var key=address.toLowerCase();if(seen[key])return;seen[key]=true;
      out.push({address:address,name:t.name||t.tokenName||'Auron Token',symbol:t.symbol||''});
    }
    try{if(window.AURON&&AURON.userTokens)AURON.userTokens().forEach(function(t){if(t.onchain!==false)add(t);});}catch(e){}
    try{if(window.AURON&&AURON.bondingTokens)AURON.bondingTokens().forEach(function(t){if(t.onchain===true||t.graduated===true||t.txHash)add(t);});}catch(e){}
    try{
      var deployed=JSON.parse(localStorage.getItem('auron-deployed-v1')||'{}'),launches=deployed.launches||{};
      Object.keys(launches).forEach(function(address){add(Object.assign({address:address},launches[address]||{}));});
      if(deployed.official&&deployed.official.token)add({address:deployed.official.token,name:'Auron Official',symbol:'AUR'});
    }catch(e){}
    try{
      var store=(window.Auronhood&&Auronhood.readStore)?Auronhood.readStore():JSON.parse(localStorage.getItem('auron-auronhood-launches-v1')||'{}');
      Object.keys(store||{}).forEach(function(key){var row=store[key]||{};add({address:(row.testnet&&row.testnet.tokenAddress)||row.address||key,name:row.name,symbol:row.symbol});});
    }catch(e){}
    return out;
  }
  function esc(value){
    return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});
  }
  function amount(value){
    var n=Number(value||0);if(!isFinite(n)||n<=0)return '0 WETH';
    return n.toLocaleString(undefined,{maximumFractionDigits:8})+' WETH';
  }
  async function scanFees(button){
    var wallet=window.AuronWallet?window.AuronWallet():{connected:false};
    var box=document.getElementById('adFeePrograms');
    if(!wallet.connected){if(window.openWalletModal)window.openWalletModal();return;}
    if(!box)return;
    if(!window.AuronWeb3||!window.AuronWeb3.creatorFeeStatus){box.innerHTML='<span class="dim">Wallet engine still loading. Try again.</span>';return;}
    var idle=button?(button.dataset.idleLabel||button.textContent):'';
    if(button){button.dataset.idleLabel=idle;button.disabled=true;button.textContent='Scanning\u2026';}
    box.className='';box.innerHTML='<span class="dim mono" style="font-size:12px">Loading the global token index\u2026</span>';
    try{if(window.AURON&&AURON.loadGlobalTokens)await AURON.loadGlobalTokens();}catch(e){}
    var tokens=feeTokens(),claimable=[];
    box.innerHTML='<span class="dim mono" style="font-size:12px">Checking '+tokens.length+' token(s) on-chain\u2026</span>';
    for(var i=0;i<tokens.length;i+=8){
      var rows=await Promise.all(tokens.slice(i,i+8).map(async function(token){
        try{
          var status=await window.AuronWeb3.creatorFeeStatus({token:token.address,receiver:wallet.address});
          return BigInt(status.pendingWei||0)>0n?{token:token,status:status}:null;
        }catch(e){return null;}
      }));
      claimable=claimable.concat(rows.filter(Boolean));
    }
    window.__adFeeClaims={};
    claimable.forEach(function(item){window.__adFeeClaims[item.token.address.toLowerCase()]=item;});
    box.innerHTML=claimable.length?claimable.map(function(item){
      var token=item.token,status=item.status;
      return '<div class="card" style="margin-top:10px"><div class="pad">'
        +'<div class="row between"><b>'+esc(token.name)+'</b><span class="badge">Claimable</span></div>'
        +'<div class="dim mono" style="font-size:11px;margin-top:6px">'+esc(token.symbol||'TOKEN')+' · '+esc(token.address.slice(0,6)+'\u2026'+token.address.slice(-4))+'</div>'
        +'<div class="ad-ok" style="margin-top:8px">'+esc(amount(status.pending))+'</div>'
        +'<button class="btn btn-grey" style="width:100%;margin-top:8px" onclick="adClaimFee(\''+token.address+'\',this)">Claim Creator Fees</button>'
        +'</div></div>';
    }).join(''):'<span class="dim">Checked '+tokens.length+' token(s). No creator fees are currently claimable by this wallet.</span>';
    if(button){button.disabled=false;button.textContent=idle;}
  }
  async function claimFee(token,button){
    try{
      if(button){button.disabled=true;button.textContent='Confirm in wallet\u2026';}
      var result=await window.AuronWeb3.collectCreatorFees({token:token});
      if(window.AuronNotify)window.AuronNotify({type:'success',title:'Creator fees claimed',message:'WETH fees were sent to your wallet.',txHash:result.hash});
      await scanFees();
    }catch(error){
      if(window.AuronNotifyError)window.AuronNotifyError(error);else if(window.toast)window.toast(error&&error.message||'Claim failed');
      if(button){button.disabled=false;button.textContent='Claim Creator Fees';}
    }
  }

  window.adFeeTokens=feeTokens;
  window.adScanFees=scanFees;
  window.adClaimFee=claimFee;
})();
