// Lot 19 mockups: each list shows what fits (+N for the rest) and each KPI curve is drawn at its container's size,
// so every sub-tab fills the window height at any size. The generator waits for body[data-ready].
(function () {
  var C = { gold: '#D4A24C', goldB: '#F0C873', win: '#7FCB8E', grave: '#F0A860', low: '#A8987D', line: '#3D2F1F' };
  function num(v, dec) { return dec ? v.toFixed(1).replace('.', ',') : String(Math.round(v)); }
  function fmt(k, v, dec) { var t = num(Math.abs(v) < 1e-9 ? 0 : v, dec); return (v < -1e-9 ? '−' + t.replace('-', '') : (v > 1e-9 ? k.pre || '' : '') + t) + (k.u || ''); }
  function curve(el) {
    var k = JSON.parse(el.getAttribute('data-k')), w = el.clientWidth, h = el.clientHeight, p = k.p, n = p.length;
    var all = p.concat(k.t == null ? [] : [k.t]), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    var pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad; if (k.lo != null) lo = Math.min(lo, k.lo); if (k.hi != null) hi = Math.max(hi, k.hi); // Lot 20 : plage imposée (winrate)
    var want = k.ticks || (h > 170 ? 4 : h > 100 ? 2 : 1), raw = (hi - lo) / want, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map(function (m) { return m * mag; }).filter(function (x) { return x >= raw; })[0];
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (k.u === ' %') { hi = Math.min(hi, 100); lo = Math.max(lo, 0); }
    var dec = step < 1, L = 40, R = 10, T = 16, B = 18;
    function X(i) { return L + i * (w - L - R) / (n - 1); }
    function Y(v) { return T + (hi - v) / (hi - lo) * (h - T - B); }
    var good = k.b === 'up' ? p[n - 1] >= p[0] : p[n - 1] <= p[0];
    var col = k.ghost ? C.low : (k.warn || !good) ? C.grave : C.goldB;
    var s = '<svg width="' + w + '" height="' + h + '" style="display:block">';
    var rows = Math.round((hi - lo) / step);
    for (var r = 0; r <= rows; r++) {
      var v = lo + (hi - lo) * r / rows, y = Y(v);
      s += '<line x1="' + L + '" x2="' + (w - R) + '" y1="' + y + '" y2="' + y + '" stroke="' + C.line + '"/>';
      if (h >= 60) s += '<text x="' + (L - 6) + '" y="' + (y + 3.5) + '" fill="' + C.low + '" font-size="10" text-anchor="end">' + fmt(k, v, dec) + '</text>';
    }
    if (k.t != null) {
      var yt = Y(k.t);
      s += '<line x1="' + L + '" x2="' + (w - R) + '" y1="' + yt + '" y2="' + yt + '" stroke="' + C.win + '" stroke-dasharray="5 4" opacity=".85"/>';
      s += '<text x="' + (w - R) + '" y="' + (yt - 4) + '" fill="' + C.win + '" font-size="10.5" text-anchor="end">cible ' + fmt(k, k.t, dec && k.t % 1 !== 0) + '</text>';
    }
    if (k.s != null) {
      var xs = X(k.s), right = k.s > (n - 1) / 2;
      s += '<line x1="' + xs + '" x2="' + xs + '" y1="' + T + '" y2="' + (h - B) + '" stroke="' + C.gold + '" stroke-dasharray="2 3"/>';
      s += '<text x="' + (right ? xs - 4 : xs + 4) + '" y="' + (T - 4) + '" fill="' + C.goldB + '" font-size="10.5" text-anchor="' + (right ? 'end' : 'start') + '">point posé</text>';
    }
    var pts = p.map(function (v, i) { return X(i) + ',' + Y(v); }).join(' ');
    if (h > 120) s += '<polygon points="' + X(0) + ',' + (h - B) + ' ' + pts + ' ' + X(n - 1) + ',' + (h - B) + '" fill="' + col + '" opacity=".07"/>';
    s += '<polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="2"/>';
    p.forEach(function (v, i) { s += '<circle cx="' + X(i) + '" cy="' + Y(v) + '" r="' + (i === n - 1 ? 3.6 : 2.6) + '" fill="' + col + '"/>'; });
    var lab = k.nolab ? [] : (k.lab || ['S-5', 'S-4', 'S-3', 'S-2', 'S-1', 'auj.'].slice(-n));
    lab.forEach(function (l, i) { s += '<text x="' + X(i) + '" y="' + (h - 3) + '" fill="' + C.low + '" font-size="10" text-anchor="' + (i === n - 1 ? 'end' : 'middle') + '">' + l + '</text>'; });
    el.innerHTML = s + '</svg>';
  }
  function fit(L) {
    var items = [].slice.call(L.children).filter(function (c) { return c.classList.contains('fi'); });
    var more = L.querySelector(':scope > .more'), hidden = 0;
    if (more) more.style.display = 'none';
    while (L.scrollHeight > L.clientHeight + 1 && hidden < items.length - 1) {
      hidden++; items[items.length - hidden].style.display = 'none';
      if (more) { more.style.display = ''; more.textContent = more.getAttribute('data-t').replace('N', hidden); }
    }
    // Lot 20: a group heading left alone at the end goes too (it is not counted in +N).
    var vis = items.filter(function (c) { return c.style.display !== 'none'; }), last = vis[vis.length - 1];
    if (hidden && last && last.querySelector('.wk')) last.style.display = 'none';
  }
  function run() {
    [].forEach.call(document.querySelectorAll('.fit'), function (L) { if (L.offsetParent) fit(L); });
    [].forEach.call(document.querySelectorAll('.kc'), function (el) { if (el.offsetParent) curve(el); });
    document.body.setAttribute('data-ready', '1');
  }
  // Lot 20: load the faces before measuring (fonts.ready alone can resolve before the web fonts are fetched).
  var faces = document.fonts ? Promise.all(['400 13px "Sofia Sans"', '600 13px "Sofia Sans"', '800 20px "Big Shoulders Display"'].map(function (f) { return document.fonts.load(f); })).then(function () { return document.fonts.ready; }) : Promise.resolve();
  faces.then(run, run);
})();
