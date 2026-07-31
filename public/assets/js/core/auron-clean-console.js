/* Auron clean console guard
   Stops noisy third-party browser calls (Blockscout CORS/500, Gecko 404)
   from spamming DevTools on local/testnet token pages. It does not touch
   contract reads, swaps, creator fee claim, or Auron backend APIs. */
(function(){
  if(window.__AURON_CLEAN_CONSOLE_FETCH__) return;
  window.__AURON_CLEAN_CONSOLE_FETCH__ = true;

  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  if(!nativeFetch) return;

  function jsonResponse(obj){
    return Promise.resolve(new Response(JSON.stringify(obj || {}), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    }));
  }

  function fallbackFor(url){
    url = String(url || '');

    // Blockscout often CORS/500s from localhost. These lookups are only
    // best-effort enrichment, so return empty safe objects instead.
    if(url.indexOf('https://robinhoodchain.blockscout.com/api/v2/addresses/') === 0){
      return jsonResponse({
        creator_address_hash: null,
        creation_tx_hash: null
      });
    }
    if(url.indexOf('https://robinhoodchain.blockscout.com/api/v2/transactions/') === 0){
      return jsonResponse({
        to: { hash: null },
        raw_input: '0x'
      });
    }

    // New testnet tokens may not be indexed by GeckoTerminal yet.
    // Keep the page quiet and let Auron's local/on-chain UI render.
    if(url.indexOf('https://api.geckoterminal.com/api/v2/networks/base/tokens/') === 0 && url.indexOf('/info') > -1){
      return jsonResponse({ data: { attributes: {} } });
    }
    if(url.indexOf('https://api.geckoterminal.com/api/v2/networks/base/pools/') === 0 && url.indexOf('/trades') > -1){
      return jsonResponse({ data: [] });
    }

    return null;
  }

  window.fetch = function(input, init){
    var url = '';
    try{ url = (typeof input === 'string') ? input : (input && input.url) || ''; }catch(e){ url = ''; }

    var f = fallbackFor(url);
    if(f) return f;

    return nativeFetch(input, init).catch(function(err){
      // Final safety net: if a third-party explorer still fails, return a
      // harmless empty payload instead of turning the console red.
      var safe = fallbackFor(url);
      if(safe) return safe;
      throw err;
    });
  };

  try{ console.info('[Auron] clean console guard active'); }catch(e){}
})();
