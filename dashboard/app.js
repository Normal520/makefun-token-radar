/* Token Radar dashboard. Reads window.RADAR (data.js beside dashboard/),
   renders the ranked board, filters, and a per-protocol detail drawer.
   No network: every number on screen comes from data.js. */
(function () {
  'use strict';
  var DATA = window.RADAR;
  var mount = document.getElementById('board');
  if (!DATA || !mount) return;

  var state = { q: '', category: 'all', chain: 'all', sort: 'implied', dir: -1, selected: null, top10: false };

  /* ---------- formatting ---------- */
  function usd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function age(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + ' yrs';
    return Math.round(d) + ' days';
  }

  function catMult(row) {
    if (typeof row.category_multiple === 'number') return row.category_multiple;
    return (DATA.model && typeof DATA.model.fallback_multiple === 'number') ? DATA.model.fallback_multiple : 0.25;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function catPeers(row) {
    var list = DATA.category_multiples || [];
    var key = row.category || '(no category)';
    for (var i = 0; i < list.length; i++) if (list[i].category === key) return list[i];
    return null;
  }
  /* Recompute every factor from the raw snapshot figures and the model in
     data.js, in the model's own order, so the check below compares the
     board's number with identical arithmetic. */
  function breakdown(row) {
    var m = DATA.model;
    var cat = catMult(row);
    var g = clamp(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, m.growth_floor, m.growth_cap);
    var gm = 1 + (g / 100) * m.growth_weight;
    var a = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var mm = m.maturity_floor + (clamp(a, 0, m.maturity_days) / m.maturity_days) * m.maturity_range;
    var n = (row.chains || []).length;
    var cm = 1 + clamp(n - 1, 0, m.chain_cap) * m.chain_step;
    var base = row.tvl_usd * cat;
    return { base: base, category: cat, growth: gm, maturity: mm, chains: cm, chainCount: n, implied: Math.max(1, Math.round(base * gm * mm * cm)) };
  }

  /* ---------- farm plan, derived from the row's own record ---------- */
  function capital(p) {
    if (p.tvl_usd >= 1e9) return 250;
    if (p.tvl_usd >= 1e8) return 150;
    if (p.tvl_usd >= 1e7) return 100;
    return 50;
  }
  function holdDays(a) { if (a === null || a === undefined) return 45; if (a < 90) return 60; if (a < 365) return 45; return 30; }
  function mainAction(p, cap, chain) {
    var c = (p.category || '').toLowerCase(), n = p.name;
    if (/lend|cdp|collateral/.test(c)) return 'Supply $' + cap + ' of USDC to ' + n + ' on ' + chain + ' as collateral, borrow a little against it, and keep both sides open.';
    if (/dex|leveraged/.test(c)) return 'Add $' + cap + ' of liquidity to ' + n + "'s main pool on " + chain + ' in a tight range and keep it open.';
    if (/yield|allocator|curator|risk/.test(c)) return 'Deposit $' + cap + ' of USDC into a ' + n + ' vault on ' + chain + ' and hold the vault shares.';
    if (/bridge/.test(c)) return 'Bridge $' + cap + ' of USDC into ' + chain + ' with ' + n + ', then put the bridged funds to work in its app.';
    if (/stak|restak/.test(c)) return 'Stake $' + cap + ' of the chain asset through ' + n + ' on ' + chain + ' and keep the receipt token.';
    if (/perpetual|derivat|basis/.test(c)) return 'Post $' + cap + ' of USDC as margin on ' + n + ' and open one small hedged position.';
    if (/rwa/.test(c)) return 'Mint $' + cap + ' of ' + n + "'s yield-bearing asset on " + chain + ' and hold it through a distribution.';
    if (/stable/.test(c)) return 'Mint or deposit $' + cap + ' of the stable asset through ' + n + ' on ' + chain + ' and hold it.';
    if (/payment/.test(c)) return 'Route $' + cap + ' of payments through ' + n + ' on ' + chain + ' across two separate transactions.';
    if (/insurance/.test(c)) return 'Buy $' + cap + ' of cover from ' + n + ' on ' + chain + ' and keep the policy active.';
    if (/prediction/.test(c)) return 'Fund $' + cap + ' and place one market position on ' + n + ' (' + chain + ').';
    return 'Deposit $' + cap + ' of USDC into ' + n + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(p) {
    var c = (p.category || '').toLowerCase();
    if (/lend|cdp|collateral/.test(c)) return 'top up the supply, adjust the borrow, or repay a little';
    if (/dex|leveraged/.test(c)) return 'rebalance the range, add a little liquidity, or collect the fees';
    if (/bridge/.test(c)) return 'bridge a small amount back, or on to a second chain';
    if (/stak|restak/.test(c)) return 'restake the rewards, or add a little more stake';
    if (/perpetual|derivat|basis/.test(c)) return 'close and reopen the hedge, or adjust the margin';
    if (/rwa/.test(c)) return 'check the distribution, or add a little to the holding';
    if (/prediction/.test(c)) return 'settle one market and open another small one';
    return 'make a deposit, a swap, a vote, or another on-chain action';
  }
  function farmSteps(p) {
    var chain = (p.chains && p.chains[0]) || 'its main chain';
    var extra = (p.chains && p.chains.length > 1) ? p.chains.slice(1, 3).join(', ') : '';
    var cap = capital(p), hold = holdDays(p.age_days);
    var gas = cap >= 150 ? 8 : 4;
    var young = (p.age_days !== null && p.age_days !== undefined && p.age_days < 90) ? ' This protocol was listed recently, so a short stay may miss the snapshot window.' : '';
    return [
      { t: 'Set up a fresh wallet that holds only your farming funds, and store its seed phrase offline on paper.', c: 'Under $3 of gas for the first transaction', w: '5 minutes' },
      { t: mainAction(p, cap, chain), c: '$' + cap + ' of capital, about $' + gas + ' of gas', w: '15 minutes to set up' },
      { t: 'Once a week, ' + weeklyFor(p) + ' so the wallet shows repeated activity' + (extra ? ', and repeat the core deposit once on ' + extra + ' if the protocol runs there' : '') + '.', c: 'About $2 of gas a week', w: '10 minutes a week' },
      { t: 'Hold the position for at least ' + hold + ' days,' + young + ' so the activity is counted in more than one snapshot.', c: 'The $' + cap + ' stays locked in the position', w: hold + ' days' },
      { t: "Before withdrawing, open the protocol's own points or rewards page from its official site and claim only from the link it publishes; never pay a fee to claim.", c: 'Free to check — never pay to claim', w: '10 minutes' },
      { t: 'Log the wallet, the dates and every transaction hash, then unwind in reverse: claim first, withdraw the position, and leave a little dust until the rewards land.', c: 'Nothing but the log', w: '5 minutes to log, 15 minutes to unwind' }
    ];
  }

  /* ---------- state from / to the hash ---------- */
  function readHash() {
    var h = window.location.hash.replace(/^#/, '');
    if (!h) return;
    var q = new URLSearchParams(h);
    if (q.get('q')) state.q = q.get('q');
    if (q.get('category')) state.category = q.get('category');
    if (q.get('chain')) state.chain = q.get('chain');
    if (q.get('p')) state.selected = q.get('p');
    if (q.get('top10') === '1') state.top10 = true;
  }
  function writeHash() {
    var q = new URLSearchParams();
    if (state.q) q.set('q', state.q);
    if (state.category !== 'all') q.set('category', state.category);
    if (state.chain !== 'all') q.set('chain', state.chain);
    if (state.top10) q.set('top10', '1');
    if (state.selected) q.set('p', state.selected);
    var s = q.toString();
    window.history.replaceState(null, '', s ? '#' + s : window.location.pathname + window.location.search);
  }

  /* ---------- filtering + sorting ---------- */
  function filtered() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (state.top10 && r.rank > 10) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sorted(list) {
    var k = state.sort, d = state.dir;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (k === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (k === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (k === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (k === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -d;
      if (av > bv) return d;
      return a.rank - b.rank;
    });
  }

  /* ---------- tiny DOM helpers ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function opt(v, label, sel) {
    var o = el('option', null, label); o.value = v;
    if (sel) o.selected = true;
    return o;
  }

  /* ---------- sections ---------- */
  function header() {
    var h = el('header', 'top');
    var brand = el('div', 'brand');
    brand.appendChild(el('span', 'rings'));
    var bt = el('div');
    bt.appendChild(el('b', null, 'TOKEN RADAR'));
    bt.appendChild(el('span', null, 'PRE-TOKEN PROTOCOLS · IMPLIED VALUE'));
    brand.appendChild(bt);
    var meta = el('div', 'meta');
    meta.appendChild(el('span', null, 'Snapshot ' + DATA.as_of));
    var f = el('span');
    f.appendChild(document.createTextNode('Floor '));
    f.appendChild(el('b', null, usd(DATA.floor_usd)));
    meta.appendChild(f);
    meta.appendChild(el('span', null, 'Model ' + DATA.model_version));
    h.appendChild(brand); h.appendChild(meta);
    return h;
  }
  function hero() {
    var s = el('section', 'hero');
    var h1 = el('h1');
    h1.appendChild(document.createTextNode('Which protocol without a registered token is worth '));
    h1.appendChild(el('em', null, 'watching next?'));
    s.appendChild(h1);
    s.appendChild(el('p', 'lede', 'Every protocol below records no token, so there is no market price to read. The radar scores each one from the snapshot alone — its TVL priced at its category\u2019s live-market multiple, its seven-day growth, how long it has run with no token on record, and how many chains it spans — and ranks it by the implied value that score gives. Implied value is a model, not a price and not a promise of a launch.'));
    var m = DATA.model;
    var f = el('div', 'formula');
    [['multiple', 'TVL × category multiple'], ['growth', '× (1 + clamp(7d, ' + m.growth_floor + ', ' + m.growth_cap + ')% × ' + m.growth_weight + ')'], ['maturity', '× (' + m.maturity_floor + ' + age / ' + m.maturity_days + 'd × ' + m.maturity_range + ')'], ['chains', '× (1 + chains × ' + m.chain_step + ')']].forEach(function (pair) {
      var c = el('code');
      c.appendChild(el('b', null, pair[0] + ' '));
      c.appendChild(document.createTextNode(pair[1]));
      f.appendChild(c);
    });
    s.appendChild(f);
    var st = el('div', 'stats');
    [[String(DATA.board_size), 'protocols ranked'], [String(DATA.watchlist_size), 'on the watchlist (≥ ' + usd(DATA.floor_usd) + ' TVL)'], [String(DATA.early_size), 'early rows below the floor'], [String(DATA.live_size), 'live-token protocols set aside']].forEach(function (pair) {
      var d = el('div', 'stat');
      d.appendChild(el('b', null, pair[0]));
      d.appendChild(el('span', null, pair[1]));
      st.appendChild(d);
    });
    s.appendChild(st);
    return s;
  }
  function pickCard() {
    var top = DATA.rows[0];
    if (!top) return null;
    var c = el('section', 'pick');
    var left = el('div');
    left.appendChild(el('div', 'tag', '★ MOST WORTH WATCHING — RANK 1 OF ' + DATA.board_size));
    left.appendChild(el('h2', null, top.name));
    var reason = 'It leads the board on the numbers alone: TVL ' + usd(top.tvl_usd) + ', seven-day change ' + pct(top.change_7d) + ', and ' + age(top.age_days) + ' with no token on record, which the model turns into an implied value of ' + usd(top.implied_value_usd) + ' — the highest of all ' + DATA.board_size + ' ranked protocols.';
    left.appendChild(el('p', null, reason));
    c.appendChild(left);
    var b = el('button', 'cta', 'Open its farm plan →');
    b.type = 'button';
    b.addEventListener('click', function () { openDetail(top.slug); });
    c.appendChild(b);
    return c;
  }
  function controls() {
    var wrap = el('div', 'controls');
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
    var qf = el('div', 'field');
    qf.appendChild(el('label', null, 'Search'));
    var qi = el('input');
    qi.type = 'search'; qi.placeholder = 'Name, category or chain'; qi.value = state.q; qi.setAttribute('aria-label', 'Search the board');
    qi.addEventListener('input', function () { state.q = qi.value; writeHash(); render(); });
    qf.appendChild(qi); wrap.appendChild(qf);
    var cf = el('div', 'field');
    cf.appendChild(el('label', null, 'Category'));
    var cs = el('select');
    cs.appendChild(opt('all', 'All categories', state.category === 'all'));
    cats.forEach(function (x) { cs.appendChild(opt(x, x, state.category === x)); });
    cs.setAttribute('aria-label', 'Filter by category');
    cs.addEventListener('change', function () { state.category = cs.value; writeHash(); render(); });
    cf.appendChild(cs); wrap.appendChild(cf);
    var hf = el('div', 'field');
    hf.appendChild(el('label', null, 'Chain'));
    var hs = el('select');
    hs.appendChild(opt('all', 'All chains', state.chain === 'all'));
    chains.forEach(function (x) { hs.appendChild(opt(x, x, state.chain === x)); });
    hs.setAttribute('aria-label', 'Filter by chain');
    hs.addEventListener('change', function () { state.chain = hs.value; writeHash(); render(); });
    hf.appendChild(hs); wrap.appendChild(hf);
    var t = el('div', 'top10');
    var tb = el('button', null, 'Top 10 only');
    tb.type = 'button'; tb.setAttribute('aria-pressed', state.top10 ? 'true' : 'false');
    tb.addEventListener('click', function () { state.top10 = !state.top10; writeHash(); render(); });
    t.appendChild(tb); wrap.appendChild(t);
    wrap.appendChild(el('span', 'count', filtered().length + ' of ' + DATA.rows.length + ' rows'));
    return wrap;
  }
  function sortTh(key, label) {
    var th = el('th');
    var b = el('button'); b.type = 'button';
    b.appendChild(document.createTextNode(label + ' '));
    if (state.sort === key) b.appendChild(el('span', 'arr', state.dir < 0 ? '▼' : '▲'));
    b.addEventListener('click', function () {
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
      render();
    });
    th.appendChild(b);
    return th;
  }
  function boardTable() {
    var list = sorted(filtered());
    var panel = el('div', 'panel');
    if (list.length === 0) {
      var empty = el('div', 'empty', 'No protocol matches that filter.');
      var clr = el('button', null, 'Clear filters'); clr.type = 'button';
      clr.addEventListener('click', function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.top10 = false; writeHash(); render(); });
      empty.appendChild(clr);
      panel.appendChild(empty);
      return panel;
    }
    var wrap = el('div', 'table-wrap');
    var table = el('table');
    table.appendChild(el('caption', null, 'Pre-token protocols, ranked by implied value. Select a row for its model breakdown and farm plan.'));
    var head = el('tr');
    head.appendChild(sortTh('implied', 'Rank'));
    head.appendChild(sortTh('name', 'Protocol'));
    head.appendChild(sortTh('tvl', 'TVL'));
    head.appendChild(sortTh('growth', '7d'));
    head.appendChild(sortTh('age', 'Age, no token'));
    head.appendChild(sortTh('implied', 'Implied value'));
    head.appendChild(el('th', null, 'Token'));
    var thead = document.createElement('thead'); thead.appendChild(head); table.appendChild(thead);
    var max = DATA.rows[0] ? DATA.rows[0].implied_value_usd : 1;
    var tb = document.createElement('tbody');
    list.forEach(function (r) {
      var tr = document.createElement('tr');
      if (state.selected === r.slug) tr.className = 'sel';
      tr.tabIndex = 0;
      tr.addEventListener('click', function () { openDetail(r.slug); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } });
      tr.appendChild(el('td', 'rank', '#' + r.rank));
      var nm = el('td');
      nm.appendChild(el('b', null, r.name));
      nm.appendChild(el('span', 'sub', (r.category || 'Other') + ' · ' + ((r.chains || []).slice(0, 2).join(', ') || 'chain not listed')));
      tr.appendChild(nm);
      tr.appendChild(el('td', 'num', usd(r.tvl_usd)));
      tr.appendChild(el('td', 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), pct(r.change_7d)));
      tr.appendChild(el('td', 'num', age(r.age_days)));
      var iv = el('td');
      var bar = el('span', 'bar');
      var fill = el('i');
      fill.style.width = Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%';
      bar.appendChild(fill);
      iv.appendChild(bar);
      iv.appendChild(el('span', 'num', usd(r.implied_value_usd)));
      tr.appendChild(iv);
      var tc = el('td');
      tc.appendChild(el('span', 'pill', 'no token on record'));
      tr.appendChild(tc);
      tb.appendChild(tr);
    });
    table.appendChild(tb); wrap.appendChild(table); panel.appendChild(wrap);
    return panel;
  }
  function liveSection() {
    var s = el('section', 'live-sec');
    s.appendChild(el('h2', null, 'Already trading — kept out of the ranking'));
    s.appendChild(el('p', null, 'These protocols have a registered token, so the market already prices them. Their market caps below are real market values from the same snapshot, shown for comparison only — they are never mixed into the pre-token ranking above.'));
    var panel = el('div', 'panel');
    var wrap = el('div', 'table-wrap');
    var table = el('table');
    table.appendChild(el('caption', null, 'Live-token protocols by market cap, largest first.'));
    var head = el('tr');
    ['Protocol', 'TVL', '7d', 'Market cap', 'Token'].forEach(function (x) { head.appendChild(el('th', null, x)); });
    var thead = document.createElement('thead'); thead.appendChild(head); table.appendChild(thead);
    var tb = document.createElement('tbody');
    DATA.live.forEach(function (r) {
      var tr = document.createElement('tr');
      var nm = el('td');
      nm.appendChild(el('b', null, r.name));
      nm.appendChild(el('span', 'sub', (r.category || 'Other') + ' · ' + ((r.chains || []).slice(0, 2).join(', ') || 'chain not listed')));
      tr.appendChild(nm);
      tr.appendChild(el('td', 'num', usd(r.tvl_usd)));
      tr.appendChild(el('td', 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), pct(r.change_7d)));
      tr.appendChild(el('td', 'num', usd(r.mcap_usd)));
      var tc = el('td');
      tc.appendChild(el('span', 'pill live', 'token trading'));
      tr.appendChild(tc);
      tb.appendChild(tr);
    });
    table.appendChild(tb); wrap.appendChild(table); panel.appendChild(wrap);
    s.appendChild(panel);
    return s;
  }
  function multiplesSection() {
    var list = DATA.category_multiples;
    if (!list || !list.length) return null;
    var s = el('section', 'live-sec');
    s.appendChild(el('h2', null, 'How each category is priced'));
    s.appendChild(el('p', null, 'The category multiple is the market speaking: the median mcap/TVL of live-token protocols in the same category. With fewer than ' + DATA.model.min_comparables + ' live peers the model falls back to ' + DATA.model.fallback_multiple + '.'));
    var panel = el('div', 'panel');
    var wrap = el('div', 'table-wrap');
    var table = el('table');
    table.appendChild(el('caption', null, 'One multiple per category, computed from the snapshot alone.'));
    var head = el('tr');
    ['Category', 'Live peers', 'Median mcap / TVL', 'Multiple used'].forEach(function (x) { head.appendChild(el('th', null, x)); });
    var thead = document.createElement('thead'); thead.appendChild(head); table.appendChild(thead);
    var tb = document.createElement('tbody');
    list.forEach(function (c) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', null, c.category));
      tr.appendChild(el('td', 'num', String(c.comparables)));
      tr.appendChild(el('td', 'num', c.median === null ? '—' : c.median.toFixed(4)));
      tr.appendChild(el('td', 'num', c.used_multiple.toFixed(4)));
      tb.appendChild(tr);
    });
    table.appendChild(tb); wrap.appendChild(table); panel.appendChild(wrap);
    s.appendChild(panel);
    return s;
  }
  function modelNote() {
    var n = el('footer', 'note');
    var m = DATA.model;
    var p1 = el('p');
    var formula = DATA.model_formula || 'implied = TVL x category_multiple x growth x maturity x chains';
    p1.appendChild(document.createTextNode('Model ' + DATA.model_version + ': ' + formula + ' '));
    p1.appendChild(el('b', null, 'Data: DefiLlama protocol snapshot, ' + DATA.as_of + '.'));
    p1.appendChild(document.createTextNode(' Age is days since first listing; an unlisted age counts as ' + m.unknown_age_days + ' days. Nothing here predicts a launch date.'));
    n.appendChild(p1);
    return n;
  }

  /* ---------- detail drawer ---------- */
  var scrim = null, drawer = null;
  function closeDetail() {
    state.selected = null; writeHash();
    if (scrim) { scrim.remove(); scrim = null; }
    if (drawer) { drawer.remove(); drawer = null; }
    render();
  }
  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug; writeHash();
    if (scrim) scrim.remove();
    if (drawer) drawer.remove();
    scrim = el('div', 'scrim');
    scrim.addEventListener('click', closeDetail);
    drawer = el('aside', 'drawer');
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-label', row.name + ' details');
    var close = el('button', 'close', '✕'); close.type = 'button'; close.setAttribute('aria-label', 'Close details');
    close.addEventListener('click', closeDetail);
    drawer.appendChild(close);
    drawer.appendChild(el('div', 'kicker', 'RANK ' + row.rank + ' OF ' + DATA.board_size + ' · ' + (row.category || 'Other').toUpperCase()));
    drawer.appendChild(el('h2', null, row.name));
    drawer.appendChild(el('p', 'sub', 'Chains: ' + ((row.chains || []).join(', ') || 'not listed') + ' · First listed ' + (row.listed_at || 'unknown')));
    var bd = breakdown(row);
    var sec = el('section', 'dsec');
    sec.appendChild(el('h3', null, 'Implied value — the model, step by step'));
    var eq = el('div', 'eq');
    var peers = catPeers(row);
    var peerNote;
    if (!peers) peerNote = 'too few live peers — fallback';
    else if (peers.comparables < DATA.model.min_comparables) peerNote = 'only ' + peers.comparables + ' live-token peer' + (peers.comparables === 1 ? '' : 's') + ' — below the minimum, fallback used';
    else peerNote = 'median of ' + peers.comparables + ' live-token peers';
    [['Base value — TVL × ' + bd.category.toFixed(4), usd(bd.base), false],
     ['Category multiple — ' + (row.category || 'no category') + ', ' + peerNote, '× ' + bd.category.toFixed(4), false],
     ['Growth factor — 7d ' + pct(row.change_7d), '× ' + bd.growth.toFixed(4), false],
     ['Maturity factor — ' + age(row.age_days) + ' with no token on record', '× ' + bd.maturity.toFixed(4), false],
     ['Chain factor — ' + bd.chainCount + ' chain' + (bd.chainCount === 1 ? '' : 's'), '× ' + bd.chains.toFixed(4), false],
     ['Implied value', usd(row.implied_value_usd), true]].forEach(function (triple) {
      var d = el('div');
      if (triple[2]) d.className = 'total';
      d.appendChild(el('span', null, triple[0]));
      d.appendChild(triple[2] ? el('b', 'num', triple[1]) : el('span', 'num', triple[1]));
      eq.appendChild(d);
    });
    sec.appendChild(eq);
    var chk = el('p', 'check');
    chk.appendChild(document.createTextNode('The page recomputes this row as ' + usd(bd.implied) + ' — '));
    chk.appendChild(el('b', null, bd.implied === row.implied_value_usd ? 'it matches the board.' : 'it differs from the board: the data may be stale.'));
    sec.appendChild(chk);
    drawer.appendChild(sec);
    var sec2 = el('section', 'dsec');
    sec2.appendChild(el('h3', null, 'Farm plan — six steps'));
    var ol = el('ol', 'steps');
    farmSteps(row).forEach(function (s) {
      var li = el('li');
      li.appendChild(el('b', null, s.t));
      li.appendChild(el('span', 'cost', 'Cost: ' + s.c + ' · Time: ' + s.w));
      ol.appendChild(li);
    });
    sec2.appendChild(ol);
    sec2.appendChild(el('p', 'warn', 'A farm plan is a routine, not a guarantee: no step here promises a token, an airdrop, or any payout.'));
    drawer.appendChild(sec2);
    document.body.appendChild(scrim);
    document.body.appendChild(drawer);
  }

  /* ---------- render ---------- */
  function render() {
    mount.textContent = '';
    var shell = el('div', 'shell');
    shell.appendChild(header());
    shell.appendChild(hero());
    var pick = pickCard();
    if (pick) shell.appendChild(pick);
    shell.appendChild(controls());
    shell.appendChild(boardTable());
    var mult = multiplesSection();
    if (mult) shell.appendChild(mult);
    shell.appendChild(liveSection());
    shell.appendChild(modelNote());
    mount.appendChild(shell);
    mount.setAttribute('aria-busy', 'false');
    if (state.selected) {
      var keep = state.selected;
      state.selected = null;
      openDetail(keep);
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && drawer) closeDetail();
  });
  readHash();
  render();
})();
