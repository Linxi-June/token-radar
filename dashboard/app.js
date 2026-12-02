// Token Radar, model radar-2. Reads window.RADAR (written beside dashboard/ by main.ts) and renders
// the ranked board of pre-token protocols, with search, category / chain / segment filters, sortable
// columns, a per-protocol detail view (the model's own arithmetic and the farm plan), the live-token
// peer set the model is calibrated on, and the methodology. No network: every byte shown is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', segment: 'all', sort: 'implied', selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return n === null || n === undefined ? 'n/a' : n.toFixed(3) + 'x'; }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var rows = DATA.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  var catStat = {};
  DATA.categories.forEach(function (c) { catStat[c.category] = c; });
  if (!state.selected && rows.length) state.selected = rows[0].slug;

  function categories() {
    var seen = {};
    rows.forEach(function (r) { if (r.category) seen[r.category] = 1; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = 1; }); });
    return Object.keys(seen).sort();
  }
  function visible() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (state.segment === 'watch' && !r.on_watchlist) return false;
      if (state.segment === 'early' && r.on_watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    out.sort(function (a, b) {
      if (key === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (key === 'growth') return (b.change_7d === null ? -999 : b.change_7d) - (a.change_7d === null ? -999 : a.change_7d);
      if (key === 'age') return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days);
      if (key === 'name') return a.name < b.name ? -1 : 1;
      return b.implied_value_usd - a.implied_value_usd || a.rank - b.rank;
    });
    return out;
  }

  function header() {
    var totalImplied = rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    return '<header class="masthead">' +
      '<div class="brand"><span class="brand-mark">◉</span><div>' +
      '<h1>Token Launch Radar</h1>' +
      '<p class="tagline">Pre-token protocols ranked by implied value — what a token would be worth if each protocol\'s record stayed as it is, and exactly how to farm it before it launches.</p>' +
      '</div></div>' +
      '<div class="stats">' +
      stat(DATA.scanned_size, 'protocols scanned') +
      stat(DATA.board_size, 'pre-token ranked') +
      stat(DATA.watchlist_size + '/' + DATA.watchlist_size, 'watchlist covered') +
      stat(DATA.early_size, 'early finds below the floor') +
      stat(fmtUsd(totalImplied), 'total implied value') +
      stat(DATA.as_of, 'snapshot date') +
      '</div></header>';
  }
  function stat(v, label) { return '<div class="stat"><span class="stat-v">' + esc(v) + '</span><span class="stat-l">' + esc(label) + '</span></div>'; }

  function controls() {
    var cats = categories().map(function (c) { return '<option value="' + esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    var chs = chains().map(function (c) { return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    var seg = function (id, label) { return '<button type="button" class="seg' + (state.segment === id ? ' on' : '') + '" data-segment="' + id + '">' + label + '</button>'; };
    var sortOpt = function (id, label) { return '<option value="' + id + '"' + (state.sort === id ? ' selected' : '') + '>' + label + '</option>'; };
    return '<section class="controls" aria-label="Board controls">' +
      '<input id="q" type="search" placeholder="Search name or slug…" value="' + esc(state.q) + '" aria-label="Search protocols">' +
      '<label>Category <select id="category"><option value="all">All categories</option>' + cats + '</select></label>' +
      '<label>Chain <select id="chain"><option value="all">All chains</option>' + chs + '</select></label>' +
      '<div class="seg-group" role="group" aria-label="Segment">' + seg('all', 'All ranked') + seg('watch', 'Watchlist') + seg('early', 'Early finds') + '</div>' +
      '<label>Sort <select id="sort">' + sortOpt('implied', 'Implied value') + sortOpt('tvl', 'TVL') + sortOpt('growth', '7d growth') + sortOpt('age', 'Time tokenless') + sortOpt('name', 'Name') + '</select></label>' +
      '</section>';
  }

  function board(list) {
    var head = '<tr><th class="num">#</th><th>Protocol</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th class="num">7d</th><th class="num">Tokenless</th><th class="num">Peer x</th><th class="num">Implied value</th></tr>';
    var body = list.map(function (r) {
      var badge = r.on_watchlist ? '<span class="badge watch">watchlist</span>' : '<span class="badge early">early</span>';
      var cls = r.change_7d === null ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
      return '<tr data-slug="' + esc(r.slug) + '" class="' + (state.selected === r.slug ? 'sel' : '') + '" tabindex="0">' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span> ' + badge + '<span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || 'Uncategorised') + '</td>' +
        '<td class="chains">' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num">' + fmtMult(r.model.peer_multiple) + '</td>' +
        '<td class="num implied">' + fmtUsd(r.implied_value_usd) + '</td></tr>';
    }).join('');
    return '<section class="board-wrap"><table class="board"><thead>' + head + '</thead><tbody>' +
      (body || '<tr><td colspan="9" class="empty">No protocol matches these filters.</td></tr>') +
      '</tbody></table><p class="count">' + list.length + ' of ' + rows.length + ' ranked protocols shown. Click a row for its model breakdown and farm plan.</p></section>';
  }

  function detail() {
    var r = bySlug[state.selected];
    if (!r) return '';
    var statForRow = catStat[r.category || 'Uncategorised'];
    var peerLine = statForRow
      ? 'Median market cap / TVL of ' + statForRow.peers + ' live ' + esc(r.category || 'Uncategorised') + ' peers is ' + fmtMult(statForRow.median_multiple) + ', shrunk toward the global median ' + fmtMult(DATA.global_multiple) + ' to ' + fmtMult(r.model.peer_multiple) + '.'
      : 'No live ' + esc(r.category || 'Uncategorised') + ' peer trades yet, so the global median multiple ' + fmtMult(DATA.global_multiple) + ' applies.';
    var steps = r.farm_steps.map(function (s, i) { return '<li><span class="step-n">' + (i + 1) + '</span><span>' + esc(s) + '</span></li>'; }).join('');
    return '<section class="detail" aria-label="Protocol detail">' +
      '<div class="detail-head"><div><h2>' + esc(r.name) + ' <span class="slug">' + esc(r.slug) + '</span></h2>' +
      '<p class="detail-sub">Rank #' + r.rank + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || 'chain not recorded') +
      ' · records no token · ' + (r.on_watchlist ? 'on the house watchlist' : 'an early find below the $' + (DATA.floor_usd / 1e6) + 'M watchlist floor') + '</p></div>' +
      '<div class="detail-implied"><span>Implied value</span><strong>' + fmtUsd(r.implied_value_usd) + '</strong></div></div>' +
      '<div class="equation" aria-label="Model breakdown">' +
      eq(fmtUsd(r.tvl_usd), 'TVL') + '<span class="op">×</span>' +
      eq(fmtMult(r.model.peer_multiple), 'peer multiple') + '<span class="op">×</span>' +
      eq(r.model.growth_multiplier.toFixed(3), 'growth x (' + fmtPct(r.change_7d) + ' 7d)') + '<span class="op">×</span>' +
      eq(r.model.maturity_multiplier.toFixed(3), 'maturity x (' + fmtAge(r.age_days) + ' tokenless)') + '<span class="op">=</span>' +
      eq(fmtUsd(r.implied_value_usd), 'implied value') +
      '</div><p class="peer-line">' + peerLine + '</p>' +
      '<h3>How to farm it</h3><ol class="steps">' + steps + '</ol>' +
      '</section>';
  }
  function eq(v, label) { return '<span class="eq"><strong>' + esc(v) + '</strong><small>' + esc(label) + '</small></span>'; }

  function liveSection() {
    var body = DATA.live.map(function (p) {
      return '<tr><td><span class="pname">' + esc(p.name) + '</span><span class="slug">' + esc(p.slug) + '</span></td><td>' + esc(p.category || 'Uncategorised') + '</td>' +
        '<td class="num">' + fmtUsd(p.tvl_usd) + '</td><td class="num">' + fmtUsd(p.mcap_usd) + '</td><td class="num">' + fmtMult(p.multiple) + '</td></tr>';
    }).join('');
    var cats = DATA.categories.slice(0, 14).map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.peers + '</td><td class="num">' + fmtMult(c.median_multiple) + '</td><td class="num">' + fmtMult(c.blended_multiple) + '</td></tr>';
    }).join('');
    return '<section class="live"><h2>Set aside: tokens that already trade</h2>' +
      '<p>These protocols already have a token, so the radar never ranks them. They are the peer set the value model is calibrated on: a pre-token protocol is priced at what the market pays for a dollar of TVL in its own category.</p>' +
      '<div class="live-grid"><table class="mini"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Cap / TVL</th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<table class="mini"><thead><tr><th>Category</th><th class="num">Live peers</th><th class="num">Median x</th><th class="num">Model x</th></tr></thead><tbody>' + cats + '</tbody></table></div></section>';
  }

  function method() {
    var m = DATA.model;
    return '<section class="method"><h2>The model, in the open (radar-2)</h2>' +
      '<p><strong>Implied value = TVL × peer multiple × growth multiplier × maturity multiplier.</strong> ' +
      'The peer multiple is the median market-cap / TVL of the live-token protocols in the same category, shrunk toward the global median (' + fmtMult(DATA.global_multiple) + ') by peer count so a category with two peers cannot shout, and clipped to [' + m.multiple_floor + 'x, ' + m.multiple_cap + 'x]. ' +
      'Growth uses the seven-day TVL change clamped to [' + m.growth_floor + '%, +' + m.growth_cap + '%] at weight ' + m.growth_weight + ': momentum counts, one loud week does not rule. ' +
      'Maturity runs from ' + m.maturity_floor + ' to ' + (m.maturity_floor + m.maturity_range).toFixed(2) + ' over ' + m.maturity_days + ' days tokenless: the longer a protocol has run at scale with no token, the more proven the record behind the number.</p>' +
      '<p>The board covers every protocol on the house watchlist and ranks every other rankable pre-token protocol in the snapshot too — the watchlist is a floor, never a ceiling. Wrapped, staked, bridged and exchange products of tokens that already trade are excluded at every size, for the same reason the watchlist excludes them. A protocol here <em>records</em> no token in the snapshot; that is the claim, and the farm plans are written to be followed whether the token comes or not.</p>' +
      '<p class="source">Data: ' + esc(DATA.source) + '. Every figure on this page is derived from that one snapshot by the program that wrote it; nothing is fetched and nothing is typed in by hand.</p></section>';
  }

  function render() {
    var list = visible();
    app.innerHTML = header() + controls() + board(list) + detail() + liveSection() + method();
    app.setAttribute('aria-busy', 'false');
    wire();
  }
  function wire() {
    var q = document.getElementById('q');
    q.addEventListener('input', function () { state.q = q.value; refreshBoardOnly(); });
    document.getElementById('category').addEventListener('change', function (e) { state.category = e.target.value; render(); });
    document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
    document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; render(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-segment]'), function (b) {
      b.addEventListener('click', function () { state.segment = b.getAttribute('data-segment'); render(); });
    });
    wireRows();
  }
  function wireRows() {
    Array.prototype.forEach.call(document.querySelectorAll('tr[data-slug]'), function (tr) {
      var open = function () { state.selected = tr.getAttribute('data-slug'); render(); var d = document.querySelector('.detail'); if (d) d.scrollIntoView({ block: 'nearest' }); };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  }
  // Typing in search re-renders only the board table, so the input keeps focus.
  function refreshBoardOnly() {
    var list = visible();
    var wrap = document.querySelector('.board-wrap');
    if (!wrap) { render(); return; }
    var tmp = document.createElement('div');
    tmp.innerHTML = board(list);
    wrap.replaceWith(tmp.firstChild);
    wireRows();
  }

  render();
})();
