(function () {
  'use strict';

  function bind(root) {
    if (!root || root.dataset.categoryReady === '1') return;
    var target = document.getElementById(root.dataset.target || '');
    var buttons = Array.from(root.querySelectorAll('button[data-value]'));
    if (!target || !buttons.length) return;

    function select(button, focus) {
      buttons.forEach(function (item) {
        var active = item === button;
        item.classList.toggle('on', active);
        item.setAttribute('aria-checked', active ? 'true' : 'false');
        item.tabIndex = active ? 0 : -1;
      });
      target.value = button.dataset.value || '';
      target.dispatchEvent(new Event('change', { bubbles: true }));
      if (focus) button.focus();
    }

    buttons.forEach(function (button, index) {
      button.addEventListener('click', function () { select(button, false); });
      button.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        var step = event.key === 'ArrowRight' ? 1 : -1;
        select(buttons[(index + step + buttons.length) % buttons.length], true);
      });
    });
    select(buttons.find(function (button) { return button.dataset.value === target.value; }) || buttons[0], false);
    root.dataset.categoryReady = '1';
  }

  function init() {
    document.querySelectorAll('[data-nft-category]').forEach(bind);
  }

  document.addEventListener('auron:route', init);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
