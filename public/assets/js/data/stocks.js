/* ============================================================
   Auron — Fair Stocks data layer
   Loads the curated Robinhood Stock Tokens (chain 4663) from
   /assets/data/stockTokens.json. Addresses are canonical (synced
   from the Robinhood API); NEVER hardcode a stock address elsewhere —
   always read it from here so an impostor ERC-20 can't slip in.
   ============================================================ */
(function () {
  var SRC = '/assets/data/stockTokens.json';
  var _cache = null;
  var _inflight = null;

  function load() {
    if (_cache) return Promise.resolve(_cache);
    if (_inflight) return _inflight;
    _inflight = fetch(SRC, { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('stockTokens ' + r.status); return r.json(); })
      .then(function (j) {
        _cache = {
          chainId: j.chainId || 4663,
          quoteDefault: j.quoteDefault || 'WETH',
          swap: j.swap || null, // usdg address + hop, per-token routes live on tokens[]
          tokens: (j.tokens || []).filter(function (t) {
            return /^0x[0-9a-fA-F]{40}$/.test(t.address || '');
          })
        };
        _inflight = null;
        return _cache;
      })
      .catch(function (e) {
        _inflight = null;
        console.error('[AuronStocks] load failed', e);
        return { chainId: 4663, quoteDefault: 'WETH', tokens: [] };
      });
    return _inflight;
  }

  function list() { return load().then(function (c) { return c.tokens.slice(); }); }

  function get(symbolOrAddr) {
    var key = String(symbolOrAddr || '').toLowerCase();
    return load().then(function (c) {
      return c.tokens.find(function (t) {
        return t.symbol.toLowerCase() === key || t.address.toLowerCase() === key;
      }) || null;
    });
  }

  window.AuronStocks = { load: load, list: list, get: get };
})();
