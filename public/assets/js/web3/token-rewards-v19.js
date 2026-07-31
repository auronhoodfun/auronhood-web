(function(){
  const VERSION = 'v19-clean-rewards-minted-fix';
  const TOKEN_RE = /^0x[a-fA-F0-9]{40}$/;
  const ZERO = '0x0000000000000000000000000000000000000000';
  const isAddr = (v) => TOKEN_RE.test(String(v || '')) && String(v).toLowerCase() !== ZERO;
  const q = () => new URLSearchParams(location.search);
  const tokenAddress = () => q().get('t') || q().get('token') || q().get('address') || (window.__buyTk && window.__buyTk.address) || '';
  const short = (a) => isAddr(a) ? String(a).slice(0,6) + '…' + String(a).slice(-4) : '—';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmtWei = (wei, sym) => {
    try {
      const x = typeof wei === 'bigint' ? wei : BigInt(String(wei || '0'));
      const whole = x / 1000000000000000000n;
      const frac = x % 1000000000000000000n;
      if (whole > 0n) return Number(whole).toLocaleString('en-US') + ' ' + (sym || 'TOKEN');
      if (frac === 0n) return '0 ' + (sym || 'TOKEN');
      return '0.' + String(frac).padStart(18, '0').replace(/0+$/,'').slice(0,6) + ' ' + (sym || 'TOKEN');
    } catch (_) { return '—'; }
  };
  const pctFromBps = (bps, fallback='10%') => {
    const n = Number(bps || 0);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return (n / 100).toFixed(2).replace(/\.00$/,'') + '%';
  };
  const countdown = (unix) => {
    const ms = Math.max(0, Number(unix || 0) * 1000 - Date.now());
    if (!ms) return 'Ready now';
    const d = Math.floor(ms / 86400000);
    const h = Math.floor((ms % 86400000) / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return (d ? d + 'd ' : '') + h + 'h ' + m + 'm';
  };
  function wallet(){ try { return window.AuronWallet ? window.AuronWallet() : { connected:false }; } catch(_) { return { connected:false }; } }
  function toast(msg){ try { if (window.toast) window.toast(msg); else console.log(msg); } catch(_){} }
  function notify(type,title,message,txHash){
    try { if (window.AuronNotify) return window.AuronNotify({ type, title, message, txHash }); } catch(_) {}
    toast((title||'') + (message ? ': '+message : ''));
  }
  function btn(id, label, cls, disabled){
    return '<button id="'+esc(id)+'" class="auron-v18-btn '+(cls||'')+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
  }
  function ensureStyles(){
    if(document.getElementById('auron-v18-rewards-style')) return;
    const st=document.createElement('style');
    st.id='auron-v18-rewards-style';
    st.textContent = `
      #auron-v18-rewards{margin-top:14px;display:flex;flex-direction:column;gap:12px}
      .auron-v18-card{border:1px solid var(--line);background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.025));border-radius:8px;padding:16px;box-shadow:0 16px 34px rgba(0,0,0,.16)}
      html[data-theme=light] .auron-v18-card{background:linear-gradient(180deg,rgba(255,255,255,.94),rgba(248,250,252,.84));box-shadow:0 16px 30px rgba(15,23,42,.08)}
      .auron-v18-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:10px}
      .auron-v18-title{display:flex;flex-direction:column;gap:3px}.auron-v18-title b{font-family:var(--display);font-size:15px}.auron-v18-title span{color:var(--muted);font-size:12px;line-height:1.35}
      .auron-v18-badge{font-size:11px;border:1px solid var(--line);border-radius:999px;padding:5px 9px;color:var(--muted);background:rgba(255,255,255,.04);white-space:nowrap}
      .auron-v18-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}.auron-v18-stat{border:1px solid var(--line);border-radius:8px;padding:10px;background:rgba(255,255,255,.035)}
      .auron-v18-stat .l{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin-bottom:5px}.auron-v18-stat .v{font-family:var(--mono);font-weight:800;font-size:13px;color:var(--txt);word-break:break-word}
      .auron-v18-note{border:1px solid var(--line);border-radius:8px;padding:10px 11px;background:rgba(255,255,255,.03);font-size:12.5px;line-height:1.45;color:var(--muted);margin-top:10px}
      .auron-v18-link{color:var(--txt);text-decoration:none;border-bottom:1px dashed rgba(148,163,184,.45)}.auron-v18-link:hover{color:var(--accent)}
      .auron-v18-btn{width:100%;margin-top:12px;border:1px solid var(--line);background:rgba(148,163,184,.14);color:var(--txt);border-radius:8px;padding:12px 14px;font-family:var(--display);font-weight:800;cursor:pointer}
      .auron-v18-btn:hover:not(:disabled){background:rgba(148,163,184,.22)}.auron-v18-btn:disabled{opacity:.55;cursor:not-allowed}.auron-v18-btn.ok{background:rgba(148,163,184,.18)}
      .auron-v18-epoch{margin-top:10px;display:flex;flex-direction:column;gap:6px}.auron-v18-epoch-row{display:grid;grid-template-columns:78px 1fr;gap:8px;font-size:12px;color:var(--muted)}.auron-v18-epoch-row b{color:var(--txt);font-family:var(--mono)}
      @media(max-width:980px){#auron-v18-rewards{margin-top:18px}.auron-v18-grid{grid-template-columns:1fr}}
    `;
    document.head.appendChild(st);
  }
  function ensureBox(){
    ensureStyles();
    document.getElementById('auron-v17-rewards')?.remove();
    document.getElementById('auron-v16-rewards')?.remove();
    let box = document.getElementById('auron-v18-rewards');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'auron-v18-rewards';
    const root = document.getElementById('tk') || document.body;
    const right = root.querySelector('.td > div:last-child') || root.querySelector('.td > div:nth-child(2)') || root;
    const trade = right.querySelector('.trade') || right.querySelector('.card');
    if (trade && trade.parentNode) trade.insertAdjacentElement('afterend', box);
    else right.appendChild(box);
    return box;
  }
  const explorer = () => (window.CHAIN && CHAIN.explorer) || 'https://robinhoodchain.blockscout.com';
  function vaultLink(a,label){ return isAddr(a) ? '<a class="auron-v18-link mono" href="'+explorer()+'/address/'+esc(a)+'" target="_blank" rel="noopener">'+esc(label||short(a))+'</a>' : '—'; }
  function profileLink(a,label){ return isAddr(a) ? '<a class="auron-v18-link mono" href="/portfolio?a='+encodeURIComponent(a)+'">'+esc(label||short(a))+'</a>' : '—'; }
  function card(title, badge, subtitle, body){
    return '<section class="auron-v18-card">'
      + '<div class="auron-v18-head"><div class="auron-v18-title"><b>'+esc(title)+'</b>'+(subtitle?'<span>'+subtitle+'</span>':'')+'</div><span class="auron-v18-badge">'+esc(badge||'')+'</span></div>'
      + body + '</section>';
  }
  function stat(label,value){ return '<div class="auron-v18-stat"><div class="l">'+esc(label)+'</div><div class="v">'+value+'</div></div>'; }
  async function readAll(){
    const token = tokenAddress();
    if (!isAddr(token)) throw new Error('Invalid token address');
    const W3 = window.AuronWeb3;
    if (!W3 || !W3.auronhoodVaultsOf) throw new Error('AuronWeb3 is not ready');
    const tk = window.__buyTk || window.__currentToken || window.currentToken || {};
    const sym = tk.symbol || (document.getElementById('td-out-cur')?.textContent || '').replace('$','').trim() || 'TOKEN';
    const creator = tk.creator || '';
    const [vaults, burn, fee, airdrop] = await Promise.all([
      W3.auronhoodVaultsOf({ token }).catch(e => ({ error: e })),
      W3.auronhoodBurnStatus({ token }).catch(e => ({ error: e })),
      W3.creatorFeeStatus({ token, receiver: creator }).catch(e => ({ error: e })),
      W3.auronhoodAirdropVaultStatus ? W3.auronhoodAirdropVaultStatus({ token }).catch(e => ({ error: e })) : Promise.resolve({ error: new Error('Airdrop status unavailable') })
    ]);
    return { token, tk, sym, creator, vaults, burn, fee, airdrop };
  }
  function renderLoading(){
    ensureBox().innerHTML = card('Creator Fees','Loading','','<div class="auron-v18-note">Loading on-chain data…</div>');
  }
  function airdropEpochInfo(airdrop, burn){
    const epochCount = 10;
    const epochLength = 10 * 86400;
    const start = Number((airdrop && airdrop.claimsStart) || (burn && burn.startsAt) || 0);
    const now = Math.floor(Date.now()/1000);
    if (!start) return { current: 0, next: 1, nextAt: 0, countdownText: 'Waiting for schedule' };
    if (now < start) return { current: 0, next: 1, nextAt: start, countdownText: countdown(start) };
    const current = Math.min(epochCount, Math.floor((now - start) / epochLength) + 1);
    const next = Math.min(epochCount, current + 1);
    const nextAt = current >= epochCount ? 0 : start + current * epochLength;
    return { current, next, nextAt, countdownText: nextAt ? countdown(nextAt) : 'Final epoch reached' };
  }
  function onTokenPage(){ return /\/token(\.html)?$/i.test(location.pathname) && !!document.getElementById('tk'); }

  /* ===== FAIR STOCK panels (AuronStockLaunchpad coins) =====
     Stock-paired coins use the same 60/5/10/25 V20 vault allocation. The LP is
     permanently locked and the creator earns 65% of LP fees (treasury 35%),
     harvested + claimed in ONE tx via AuronStockTrade.collectAndClaim. */
  async function renderFairStock(tk){
    const token = tokenAddress();
    const ST = window.AuronStockTrade;
    const sym = tk.symbol || 'TOKEN';
    const pair = tk.pairSymbol || 'STOCK';
    if (!ST || !ST.ready || !ST.ready()) {
      ensureBox().innerHTML = card('Fair Stock','Loading','','<div class="auron-v18-note">Fair Stock engine loading…</div>');
      return;
    }
    const W = wallet();
    const [info, locked, mine] = await Promise.all([
      ST.coinInfo(token).catch(() => null),
      ST.lpIsLocked(token).catch(() => false),
      (W.connected && W.address) ? ST.previewCollectAndClaim(token, W.address).catch(() => ({ quoteAmount:0n, tokenAmount:0n })) : Promise.resolve(null)
    ]);
    const creator = (info && info.creator) || tk.creator || '';
    const isCreator = W.connected && W.address && creator && String(W.address).toLowerCase() === String(creator).toLowerCase();
    const hasClaim = !!(mine && (mine.quoteAmount > 0n || mine.tokenAmount > 0n));

    let html = '';
    html += card('Fair Stock', locked ? 'LP Locked' : 'Live', 'Paired with $' + esc(pair) + ' · buyable with ETH',
      '<div class="auron-v18-grid">'
      + stat('Pair', '$' + esc(sym) + ' / $' + esc(pair))
      + stat('Liquidity', locked ? '60% supply · locked forever' : '—')
      + stat('Airdrop vault', '5% · 10 epochs')
      + stat('Creator vesting', '10% · 60d cliff / 18mo')
      + stat('Burn vault', '25% · scheduled')
      + stat('Pool fee', '1% · Uniswap v4')
      + stat('Creator', profileLink(creator))
      + stat('Buy route', 'ETH → $' + esc(pair) + ' → $' + esc(sym))
      + '</div>'
      + '<div class="auron-v18-note">Same V20 vault model as classic tokens. Buyers pay with ETH; the app routes through the $' + esc(pair) + ' stock pool automatically.</div>'
    );

    if (info && info.vaults) {
      html += card('Vaults', 'Funded', '60% LP · 5% airdrop · 10% vesting · 25% burn',
        '<div class="auron-v18-grid">'
        + stat('Liquidity', vaultLink(info.vaults.liquidityVault))
        + stat('Airdrop', vaultLink(info.vaults.airdropVault))
        + stat('Vesting', vaultLink(info.vaults.vestingVault))
        + stat('Burn', vaultLink(info.vaults.burnVault))
        + '</div>');
    }

    html += card('Creator Earnings', hasClaim ? 'Claimable' : 'Accruing', '65% of LP fees, paid in $' + esc(pair) + ' + $' + esc(sym),
      '<div class="auron-v18-grid">'
      + stat('Your ' + esc(pair), mine ? fmtWei(mine.quoteAmount, pair) : '—')
      + stat('Your ' + esc(sym), mine ? fmtWei(mine.tokenAmount, sym) : '—')
      + '</div>'
      + (W.connected
          ? (hasClaim
              ? btn('auron-fs-claim-btn', 'Collect & Claim', 'ok', false)
              : '<div class="auron-v18-note">' + (isCreator ? 'No fees to claim yet — fees accrue as people trade $' + esc(sym) + '.' : 'Connected wallet has no claimable share. Creator and treasury wallets earn the LP fees.') + '</div>')
          : '<div class="auron-v18-note">Connect the creator wallet to collect and claim LP fees in one transaction.</div>')
      + '<div id="auron-fs-claim-result" style="margin-top:10px"></div>'
    );

    ensureBox().innerHTML = html;
    const b = document.getElementById('auron-fs-claim-btn');
    if (b) b.onclick = window.AuronFSCollectClaim;
  }
  window.AuronFSCollectClaim = async function(){
    const token = tokenAddress();
    const btnEl = document.getElementById('auron-fs-claim-btn');
    try {
      await ensureConnected();
      const ST = window.AuronStockTrade;
      if (!ST || !ST.collectAndClaim) throw new Error('Fair Stock engine is not loaded');
      if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Confirm in wallet…'; }
      const res = await ST.collectAndClaim(token);
      notify('success','Fees claimed','LP fees were harvested and sent to your wallet.',res.hash);
      await render();
    } catch(e) {
      notify('error','Claim failed',String(e.shortMessage || e.message || e));
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'Collect & Claim'; }
    }
  };

  async function render(){
    if (!onTokenPage()) { document.getElementById('auron-v18-rewards')?.remove(); return; }
    const tkNow = window.__buyTk || window.__currentToken || window.currentToken || {};
    if (tkNow && tkNow.fairStock) { try { await renderFairStock(tkNow); } catch(e){ ensureBox().innerHTML = card('Fair Stock','Waiting','','<div class="auron-v18-note">'+esc(e.message||e)+'</div>'); } return; }
    renderLoading();
    let data;
    try { data = await readAll(); } catch(e) {
      ensureBox().innerHTML = card('Creator Fees','Waiting','','<div class="auron-v18-note">'+esc(e.message||e)+'</div>');
      return;
    }
    const { token, sym, vaults, burn, fee, airdrop } = data;
    const vOk = vaults && !vaults.error;
    const bOk = burn && !burn.error;
    const fOk = fee && !fee.error;
    const aOk = airdrop && !airdrop.error;
    const feeConfigured = fOk && !!fee.configured;
    const pendingWei = fOk ? (fee.pendingWei || 0n) : 0n;
    // Two-sided creator fee (2026-07-15): creator also accrues the TOKEN itself (from sells).
    const pendingTokenWei = fOk ? BigInt(fee.pendingTokenWei || 0n) : 0n;
    const firstPct = bOk ? pctFromBps(burn.firstBurnBps, '10%') : '10%';
    const nextPct = bOk ? pctFromBps(burn.scheduledBurnBps, '10%') : '10%';
    const finalEpoch = bOk ? Number(burn.finalEpoch || 10) : 10;
    const epochLenDays = bOk && burn.epochLength ? Math.round(Number(burn.epochLength) / 86400) : 10;
    const air = airdropEpochInfo(airdrop, burn);

    let html = '';
    html += card('Creator Fees', feeConfigured ? 'Active' : 'Setup needed', '',
      '<div class="auron-v18-grid">'
      + stat('Receiver', fOk && isAddr(fee.receiver) ? profileLink(fee.receiver) : profileLink(data.creator))
      + stat('Fee', fOk ? esc(fee.feePct || ((Number(fee.feeBps||150)/100)+'%')) : '1.50%')
      + stat('Accrued WETH', fOk ? fmtWei(pendingWei, 'WETH') : '—')
      + stat('Accrued ' + esc(sym), fOk ? fmtWei(pendingTokenWei, sym) : '—')
      + stat('Status', feeConfigured ? 'Active' : 'Not configured')
      + '</div>'
      + (feeConfigured && (pendingWei > 0n || pendingTokenWei > 0n) ? btn('auron-v18-fee-btn', 'Claim Creator Fees', 'ok', false) : '')
      + '<div id="auron-v18-fee-result" style="margin-top:10px"></div>'
    );

    html += card('Burn Vault', bOk && burn.ready ? 'Ready' : 'Scheduled', '',
      '<div class="auron-v18-grid">'
      + stat('Vault', bOk ? vaultLink(burn.burnVault || (vOk && vaults.burnVault)) : '—')
      + stat('Balance', bOk ? fmtWei(burn.balanceWei, sym) : '—')
      + stat('Next burn', bOk ? fmtWei(burn.nextAmountWei, sym) : '—')
      + stat('Countdown', bOk ? (burn.ready ? 'Ready now' : esc(countdown(burn.nextBurnAt))) : '—')
      + stat('Executed epochs', bOk ? String(burn.executedEpochs || 0) + ' / ' + finalEpoch : '—')
      + stat('Total burned', bOk ? fmtWei(burn.totalBurnedWei, sym) : '—')
      + '</div>'
      + '<div class="auron-v18-epoch">'
      + '<div class="auron-v18-epoch-row"><b>Epoch 1</b><span>'+firstPct+' after 24 hours.</span></div>'
      + '<div class="auron-v18-epoch-row"><b>Epoch 2-9</b><span>'+nextPct+' every '+epochLenDays+' days.</span></div>'
      + '<div class="auron-v18-epoch-row"><b>Epoch '+finalEpoch+'</b><span>Final remaining burn.</span></div>'
      + '</div>'
      + btn('auron-v18-burn-btn', bOk && burn.ready ? 'Execute Burn' : 'Not Due Yet', '', !(bOk && burn.ready))
    );

    html += card('Airdrop', aOk && airdrop.claimsOpen ? 'Open' : 'Not open','',
      '<div class="auron-v18-grid">'
      + stat('Per epoch', '1% of supply')
      + stat('Current epoch', '<span id="ad-status">'+String(air.current)+' / 10</span>')
      + stat('Next epoch', air.next ? 'Epoch ' + air.next : '—')
      + stat('Countdown', esc(air.countdownText))
      + stat('NFT rarity pool', '0.8% / epoch')
      + stat('Token holder pool', '<span id="ad-source">0.2% / epoch</span>')
      + '</div>'
      + '<div class="auron-v18-epoch">'
      + '<div class="auron-v18-epoch-row"><b>NFT pool</b><span>Rarity-weighted snapshot.</span></div>'
      + '<div class="auron-v18-epoch-row"><b>Token pool</b><span>Balance-weighted snapshot.</span></div>'
      + '<div class="auron-v18-epoch-row"><b>Details</b><span><a class="auron-v18-link" href="/docs#airdrop">Open docs</a></span></div>'
      + '</div>'
      + btn('auron-v18-airdrop-btn', aOk && airdrop.claimsOpen ? 'Check Eligibility' : 'Claim Not Open', '', !(aOk && airdrop.claimsOpen))
      + '<div id="ad-result" style="margin-top:10px"></div>'
    );

    ensureBox().innerHTML = html;
    const feeBtn = document.getElementById('auron-v18-fee-btn');
    if (feeBtn) feeBtn.onclick = window.AuronV18RewardsClaimFees;
    const burnBtn = document.getElementById('auron-v18-burn-btn');
    if (burnBtn) burnBtn.onclick = window.AuronV18RewardsExecuteBurn;
    const airBtn = document.getElementById('auron-v18-airdrop-btn');
    if (airBtn && aOk && isAddr(airdrop.airdropVault) && typeof window.adCheck === 'function') airBtn.onclick = function(){ window.adCheck(token, airdrop.airdropVault); };
  }
  async function ensureConnected(){
    let W = wallet();
    if (!W.connected) {
      if (window.connectWallet) await window.connectWallet();
      await new Promise(r => setTimeout(r, 700));
      W = wallet();
    }
    if (!W.connected) throw new Error('Connect wallet first');
    return W;
  }
  window.AuronV18RewardsConfigureFee = async function(){
    notify('error','Creator fee unavailable','Creator fee must be configured automatically during launch. Manual setup is disabled in Auron V20.');
  };
  window.AuronV18RewardsClaimFees = async function(){
    const token = tokenAddress();
    const btnEl = document.getElementById('auron-v18-fee-btn');
    try {
      await ensureConnected();
      if (!window.AuronWeb3 || !window.AuronWeb3.collectCreatorFees) throw new Error('collectCreatorFees is not loaded');
      if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Confirm in wallet…'; }
      const res = await window.AuronWeb3.collectCreatorFees({ token });
      notify('success','Creator fees claimed','Fees were sent to the creator wallet.',res.hash);
      await render();
    } catch(e) {
      notify('error','Claim fee failed',String(e.shortMessage || e.message || e));
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'Claim Creator Fees'; }
    }
  };
  window.AuronV18RewardsExecuteBurn = async function(){
    const token = tokenAddress();
    const btnEl = document.getElementById('auron-v18-burn-btn');
    try {
      await ensureConnected();
      if (!window.AuronWeb3 || !window.AuronWeb3.releaseAuronhoodBurn) throw new Error('releaseAuronhoodBurn is not loaded');
      if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Confirm in wallet…'; }
      const res = await window.AuronWeb3.releaseAuronhoodBurn({ token });
      notify('success','Burn executed','Scheduled burn confirmed on-chain.',res.hash);
      await render();
    } catch(e) {
      notify('error','Burn failed',String(e.shortMessage || e.message || e));
      await render();
    }
  };
  window.AuronV18RewardsRender = render;
  function boot(){
    if (!document.body || !/\/token(\.html)?$/i.test(location.pathname)) return;
    const token = tokenAddress();
    if (!isAddr(token)) return;
    let tries = 0;
    const wait = () => {
      const tk=window.__buyTk;
      if (window.AuronWeb3 && window.AuronWeb3.auronhoodVaultsOf && tk) {
        if (tk.auronhood || tk.auron || tk.fairStock || /^0xb200/i.test(token)) render();
        return;
      }
      if (++tries < 30) setTimeout(wait, 300);
      else render();
    };
    wait();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 500);
  window.addEventListener('auron:wallet', function(){ try{ render(); }catch(_){} });
  window.addEventListener('auron:route', function(){ try{ if(!onTokenPage()) document.getElementById('auron-v18-rewards')?.remove(); else boot(); }catch(_){} });
  console.log('[Auron V19 Rewards] active:', VERSION);
})();
