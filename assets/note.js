/* A link to a heading inside the folded part opens the fold first. */
(function () {
  function reveal() {
    let id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { return; }
    const el = id && document.getElementById(id);
    if (!el) return;
    const fold = el.closest('details.n-full');
    if (fold) fold.open = true;
    el.scrollIntoView();
  }
  addEventListener('hashchange', reveal);
  document.addEventListener('click', function (e) {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (a && a.getAttribute('href') === location.hash) setTimeout(reveal, 0);
  });
  // drawings that measured themselves while folded get a chance to measure again
  document.querySelectorAll('details.n-full').forEach(function (d) {
    d.addEventListener('toggle', function () { if (d.open) dispatchEvent(new Event('resize')); });
  });
  reveal();
  // fonts and folded drawings change the height after the first jump, so jump once more unless the reader has moved
  if (location.hash) {
    let moved = false;
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (t) { addEventListener(t, function () { moved = true; }, { once: true, passive: true }); });
    addEventListener('load', function () {
      document.fonts.ready.then(function () { setTimeout(function () { if (!moved) reveal(); }, 60); });
    });
  }
})();
