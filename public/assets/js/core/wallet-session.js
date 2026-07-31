/* ============================================================
   Auron V20 — shared wallet session
   One provider/address source for every module. No module should call
   eth_requestAccounts unless the existing session has no account.
   ============================================================ */
const listeners = new Set();
let cachedProvider = null;
let cachedAddress = '';
let boundProvider = null;

function providerFromApp() {
  return (window.AuronWalletProvider && window.AuronWalletProvider())
    || window.__auronEthProvider
    || window.ethereum
    || null;
}

function normalizeAddress(value) {
  const v = String(value || '');
  return /^0x[0-9a-fA-F]{40}$/.test(v) ? v : '';
}

function emit(type) {
  const detail = { type, provider: cachedProvider, address: cachedAddress };
  listeners.forEach((fn) => { try { fn(detail); } catch (_) {} });
  try { window.dispatchEvent(new CustomEvent('auron:wallet-session', { detail })); } catch (_) {}
}

function bind(provider) {
  if (!provider || provider === boundProvider || typeof provider.on !== 'function') return;
  boundProvider = provider;
  provider.on('accountsChanged', (accounts) => {
    cachedAddress = normalizeAddress(accounts && accounts[0]);
    emit('accountsChanged');
  });
  provider.on('chainChanged', () => emit('chainChanged'));
  provider.on('disconnect', () => {
    cachedAddress = '';
    emit('disconnect');
  });
}

export function getProvider() {
  const provider = providerFromApp();
  if (provider) {
    cachedProvider = provider;
    bind(provider);
  }
  return cachedProvider;
}

export async function getAddress({ requestIfMissing = false } = {}) {
  const provider = getProvider();
  if (!provider || typeof provider.request !== 'function') return '';
  let accounts = [];
  try { accounts = await provider.request({ method: 'eth_accounts' }) || []; } catch (_) {}
  if (!accounts.length && requestIfMissing) {
    accounts = await provider.request({ method: 'eth_requestAccounts' }) || [];
  }
  cachedAddress = normalizeAddress(accounts[0]);
  if (cachedAddress) emit('connected');
  return cachedAddress;
}

export async function ensureChain(chain) {
  const provider = getProvider();
  if (!provider || typeof provider.request !== 'function') throw new Error('Connect a wallet first.');
  const wanted = String(chain.hex || `0x${Number(chain.id).toString(16)}`).toLowerCase();
  const current = String(await provider.request({ method: 'eth_chainId' })).toLowerCase();
  if (current !== wanted) {
    try {
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: wanted }] });
    } catch (error) {
      if (error && (error.code === 4902 || error.code === -32603)) {
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: wanted,
            chainName: chain.name,
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
            rpcUrls: [chain.rpc],
            blockExplorerUrls: [chain.explorer]
          }]
        });
        await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: wanted }] });
      } else {
        throw error;
      }
    }
  }
  const verified = String(await provider.request({ method: 'eth_chainId' })).toLowerCase();
  if (verified !== wanted) throw new Error(`Wrong network. Switch to ${chain.name}.`);
  return provider;
}

export async function requireSession(chain) {
  const provider = await ensureChain(chain);
  const address = await getAddress({ requestIfMissing: false });
  if (!address) throw new Error('Connect/login wallet once before continuing.');
  return { provider, address };
}

export function subscribe(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const AuronWalletSession = { getProvider, getAddress, ensureChain, requireSession, subscribe };
try { window.AuronWalletSession = AuronWalletSession; } catch (_) {}
