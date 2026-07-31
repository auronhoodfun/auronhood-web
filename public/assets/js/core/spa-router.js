/* ============================================================
   Auron SPA Router
   Preserves the existing page markup and page scripts while
   changing internal routes without a full document reload.
   ============================================================ */
(function () {
  'use strict';

  if (window.AuronRouter) return;

  var appPages = new Set([
    'index.html',
    'tokens.html',
    'collections.html',
    'drops.html',
    'airdrop.html',
    'portfolio.html',
    'token.html',
    'collection.html',
    'nft-item.html',
    'create-nft.html',
    'create-nft-art.html',
    'create-nft-bonding.html',
    'create-collection.html'
  ]);
  /* Transaction pages keep a fresh document lifecycle until every Web3 module
     has an explicit SPA mount/unmount adapter. This prevents stale providers,
     duplicate listeners, or skipped contract initialization. */
  var hardNavigationPages = new Set([
    'token.html',
    'collection.html',
    'nft-item.html',
    'create-nft-art.html',
    'create-nft-bonding.html',
    'create-collection.html'
    /* Wallet/signature pages need a fresh document lifecycle. Keeping them out
       of SPA prevents stale DOM, missing inline handlers, and skipped Web3
       module initialization. */
  ]);
  var loadedScripts = new Set();
  var navigating = false;

  document.querySelectorAll('script[src]').forEach(function (script) {
    loadedScripts.add(new URL(script.src, location.href).href);
  });

  function routeUrl(value) {
    try {
      var url = new URL(value, location.href);
      if (url.origin !== location.origin) return null;
      return appPages.has(routeFile(url)) ? url : null;
    } catch (_) {
      return null;
    }
  }

  function routeFile(url) {
    // clean URLs: "/tokens" and "/tokens.html" are the same route
    var file = url.pathname.split('/').pop() || 'index.html';
    if (file && file.indexOf('.') === -1) file += '.html';
    return file;
  }

  // what the address bar shows: no raw .html filenames
  function displayPath(url) {
    var p = url.pathname.replace(/\.html$/, '');
    if (/(^|\/)index$/.test(p)) p = p.replace(/index$/, '');
    return (p || '/') + url.search + url.hash;
  }

  // instant back/forward: keep the HTML of visited routes in memory
  var pageCache = new Map();
  var PAGE_CACHE_MAX = 15;
  function cachePage(key, html) {
    if (pageCache.has(key)) pageCache.delete(key);
    pageCache.set(key, html);
    while (pageCache.size > PAGE_CACHE_MAX) pageCache.delete(pageCache.keys().next().value);
  }

  // warm the page cache before the user clicks: main menus after load,
  // any route link on hover/touchstart. First menu tap then swaps instantly.
  function prefetch(value) {
    try {
      var url = routeUrl(value);
      if (!url) return;
      var key = routeFile(url) + url.search;
      if (pageCache.has(key)) return;
      pageCache.set(key, null); /* claim so we fetch once */
      fetch('/' + routeFile(url) + url.search, { headers: { 'X-Auron-Navigation': 'spa' }, cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.text() : null; })
        .then(function (t) { if (t) cachePage(key, t); else pageCache.delete(key); })
        .catch(function () { pageCache.delete(key); });
    } catch (_) {}
  }
  window.addEventListener('load', function () {
    setTimeout(function () {
      ['/index.html', '/tokens.html', '/collections.html'].forEach(prefetch);
    }, 1200);
  });
  ['pointerover', 'touchstart'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (a && !a.target) prefetch(a.href);
    }, { passive: true, capture: true });
  });

  function loadScript(source, type) {
    var absolute = new URL(source, location.href).href;
    if (loadedScripts.has(absolute)) return Promise.resolve();
    loadedScripts.add(absolute);
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = absolute;
      if (type === 'module') script.type = 'module';
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function runInline(code) {
    if (!code || !code.trim()) return;
    try {
      Function(code + '\n//# sourceURL=auron-spa-view.js')();
    } catch (error) {
      console.error('[Auron SPA] View script failed:', error);
    }
  }

  async function activateScripts(page) {
    var scripts = Array.from(page.body.querySelectorAll('script'));
    for (var i = 0; i < scripts.length; i += 1) {
      var script = scripts[i];
      if (script.type === 'importmap') continue;
      if (script.src) {
        await loadScript(script.getAttribute('src'), script.type);
      } else {
        runInline(script.textContent);
      }
    }
  }

  function clearTransientUi() {
    document.querySelectorAll(
      '.overlay.on,.sheet.on,.wallet-menu.on,.side-backdrop.on,.tip-pop,.auron-toast,.create-choice-overlay.open'
    ).forEach(function (node) {
      if (node.classList.contains('create-choice-overlay')) {
        node.classList.remove('open');
      } else if (node.classList.contains('overlay') || node.classList.contains('sheet')) {
        node.classList.remove('on');
      } else {
        node.remove();
      }
    });
    document.body.classList.remove('side-open', 'modal-open');
  }

  async function navigate(value, options) {
    options = options || {};
    var url = routeUrl(value);
    if (!url || navigating) return false;
    if (hardNavigationPages.has(routeFile(url))) {
      location.href = new URL(displayPath(url), location.origin).href;
      return true;
    }

    navigating = true;
    document.documentElement.classList.add('spa-navigating');

    try {
      var cacheKey = routeFile(url) + url.search;
      var html = pageCache.get(cacheKey);
      if (html) {
        // refresh the cached copy in the background for the next visit
        fetch('/' + routeFile(url) + url.search, { headers: { 'X-Auron-Navigation': 'spa' }, cache: 'no-cache' })
          .then(function (r) { return r.ok ? r.text() : null; })
          .then(function (t) { if (t) cachePage(cacheKey, t); })
          .catch(function () {});
      } else {
        var response = await fetch('/' + routeFile(url) + url.search, {
          headers: { 'X-Auron-Navigation': 'spa' },
          cache: 'no-cache'
        });
        if (!response.ok) throw new Error('Route returned ' + response.status);
        html = await response.text();
        cachePage(cacheKey, html);
      }
      var page = new DOMParser().parseFromString(html, 'text/html');
      var nextMain = page.querySelector('main');
      var currentMain = document.querySelector('main');
      if (!nextMain || !currentMain) throw new Error('Route has no main view');

      clearTransientUi();
      currentMain.replaceWith(document.importNode(nextMain, true));
      document.body.dataset.page = page.body.dataset.page || '';
      document.body.className = page.body.className || '';
      document.title = page.title || document.title;

      if (!options.popstate) history.pushState({ auronSpa: true }, '', displayPath(url));
      await activateScripts(page);

      if (typeof window.renderChrome === 'function') window.renderChrome();
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      window.dispatchEvent(new CustomEvent('auron:route', {
        detail: { url: url.href, page: document.body.dataset.page }
      }));
      document.documentElement.classList.add('spa-entering');
      window.setTimeout(function () {
        document.documentElement.classList.remove('spa-entering');
      }, 320);
      return true;
    } catch (error) {
      console.error('[Auron SPA] Navigation failed:', error);
      location.href = new URL(displayPath(url), location.origin).href;
      return false;
    } finally {
      navigating = false;
      requestAnimationFrame(function () {
        document.documentElement.classList.remove('spa-navigating');
      });
    }
  }

  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var anchor = event.target.closest && event.target.closest('a[href]');
    if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
    var url = routeUrl(anchor.href);
    if (!url) return;
    if (hardNavigationPages.has(routeFile(url))) {
      // still a full page load, but with the clean URL in the address bar
      event.preventDefault();
      location.href = new URL(displayPath(url), location.origin).href;
      return;
    }
    event.preventDefault();
    navigate(url.href);
  });

  window.addEventListener('popstate', function () {
    navigate(location.href, { popstate: true });
  });

  // normalize the current address to its clean form (no .html)
  try {
    var here = routeUrl(location.href);
    if (here && /\.html$/.test(location.pathname)) history.replaceState({ auronSpa: true }, '', displayPath(here));
    else history.replaceState({ auronSpa: true }, '', location.href);
  } catch (_) { history.replaceState({ auronSpa: true }, '', location.href); }
  window.AuronRouter = { navigate: navigate, routes: appPages };
})();
