/* Currency Strength page: ranking, strongest-vs-weakest pick, consistency, combination matrix, path chart, drill. */
(function () {
  'use strict';
  const D = window.FXStrength, V = window.FXVisuals, A = window.FXApp;
  if (!D) return;
  const { $, el, store } = A;
  const kpi = A.kpi;
  const CUR = ['EUR', 'USD', 'JPY', 'GBP', 'CHF', 'AUD', 'NZD', 'CAD'];
  const PRI = ['EUR', 'GBP', 'AUD', 'NZD', 'USD', 'CAD', 'CHF', 'JPY'];
  const COLOR = { EUR: '--s1', USD: '--s2', JPY: '--s3', GBP: '--s4', CHF: '--s5', AUD: '--s6', NZD: '--s7', CAD: '--s8' };
  const TF = { '1W': '1 week', '1M': '1 month', '3M': '3 months', '6M': '6 months', YTD: 'Year to date', '1Y': '1 year' };
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); Object.keys(attrs).forEach((k) => n.setAttribute(k, attrs[k])); if (text != null) n.textContent = text; return n; };
  const sign = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 2 : d) + '%';
  const fmtDate = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  /** Market-convention pair and direction for "strong beats weak". */
  function combo(strong, weak) {
    const baseStrong = PRI.indexOf(strong) < PRI.indexOf(weak);
    const pair = baseStrong ? strong + '/' + weak : weak + '/' + strong;
    return { pair, side: baseStrong ? 'Buy' : 'Sell' };
  }
  const ranked = (scores) => Object.keys(scores).sort((a, b) => scores[b] - scores[a]);

  $('st-asof').textContent = fmtDate(D.asof);
  let tf = store.get('stTf', '3M'); if (!D.periods[tf]) tf = '3M';
  let cell = null;

  const tfEl = $('st-tf');
  Object.keys(TF).forEach((k) => {
    const b = el('button', { cls: 'chip', type: 'button', text: k }); b.dataset.k = k; b.title = TF[k];
    b.addEventListener('click', () => { tf = k; cell = null; store.set('stTf', tf); render(); });
    tfEl.appendChild(b);
  });

  function renderBars(node, scores) {
    node.replaceChildren();
    const order = ranked(scores);
    const max = Math.max(...order.map((c) => Math.abs(scores[c])), 0.5);
    order.forEach((c) => {
      const v = scores[c], cls = v >= 0 ? 'pos' : 'neg';
      const fill = el('div', { cls: 'fill ' + cls }); fill.style.width = (Math.abs(v) / max * 50) + '%';
      node.appendChild(el('div', { cls: 'bar' }, [el('b', { text: c }), el('div', { cls: 'track' }, [fill]), el('span', { cls: 'v ' + cls, text: sign(v) })]));
    });
  }

  function render() {
    Array.from(tfEl.children).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === tf)));
    const s = D.periods[tf], order = ranked(s);
    $('st-rank-title').textContent = 'Strength ranking · ' + TF[tf];
    renderBars($('st-bars'), s);

    // strongest vs weakest
    const strong = order[0], weak = order[order.length - 1], c = combo(strong, weak);
    const mv = D.pairs[c.pair][tf];
    $('st-pick').replaceChildren(
      el('span', { cls: 'src', text: 'Strongest ' + strong + ' (' + sign(s[strong]) + ') · weakest ' + weak + ' (' + sign(s[weak]) + ')' }),
      el('span', { cls: 'big', text: c.side + ' ' + c.pair }),
      el('span', { cls: 'muted', text: c.pair + ' moved ' + sign(mv) + ' over ' + TF[tf].toLowerCase() + ' (now ' + D.pairs[c.pair].price + '). ' +
        (c.side === 'Buy' ? strong + ' is the base, so you buy the pair.' : strong + ' is the quote, so you sell the pair.') }));

    // top combos: strong side from top 3, weak side from bottom 3, ranked by gap
    const combos = [];
    order.slice(0, 3).forEach((a) => order.slice(-3).forEach((b) => { if (a !== b) combos.push({ a, b, gap: s[a] - s[b] }); }));
    combos.sort((x, y) => y.gap - x.gap);
    const tb = $('st-top').querySelector('tbody'); tb.replaceChildren();
    combos.slice(1, 6).forEach((x) => {
      const cc = combo(x.a, x.b), m = D.pairs[cc.pair][tf];
      tb.appendChild(el('tr', null, [el('td', { text: cc.pair }), el('td', null, [el('span', { cls: 'tag ' + (cc.side === 'Buy' ? 'up' : 'down'), text: cc.side })]),
        el('td', { cls: 'num', text: x.gap.toFixed(2) }), el('td', { cls: 'num', text: sign(m) })]));
    });

    renderHeat(); renderMatrix(s);
  }

  function heatColor(v) {
    const a = Math.min(1, Math.abs(v) / 5) * 0.85 + 0.08;
    return v >= 0 ? 'color-mix(in srgb, var(--bull) ' + Math.round(a * 100) + '%, var(--panel))' : 'color-mix(in srgb, var(--bear) ' + Math.round(a * 100) + '%, var(--panel))';
  }
  function renderHeat() {
    const t = $('st-heat'); t.replaceChildren();
    const keys = Object.keys(TF);
    t.appendChild(el('thead', null, [el('tr', null, [el('th', { text: 'Currency' })].concat(keys.map((k) => el('th', { cls: 'num', text: k }))).concat([el('th', { text: 'Avg rank' }), el('th', { text: 'Verdict' })]))]));
    const ranks = {}, all = {};
    ['1M', '3M', '6M', '1Y'].forEach((k) => ranked(D.periods[k]).forEach((c, i) => { ranks[c] = (ranks[c] || 0) + (i + 1); (all[c] = all[c] || []).push(i + 1); }));
    const tb = el('tbody');
    CUR.slice().sort((a, b) => ranks[a] - ranks[b]).forEach((c) => {
      const avg = ranks[c] / 4;
      // Consistent only if it stays in the same half of the table on every timeframe.
      const verdict = all[c].every((r) => r <= 4) && avg <= 3 ? ['Consistently strong', 'up']
        : all[c].every((r) => r >= 5) && avg >= 5.5 ? ['Consistently weak', 'down'] : ['Mixed', 'indecision'];
      tb.appendChild(el('tr', null, [el('td', null, [el('b', { text: c })])].concat(keys.map((k) => {
        const v = D.periods[k][c];
        const td = el('td', { cls: 'cell', text: sign(v, 1) }); td.style.background = heatColor(v); return td;
      })).concat([el('td', { cls: 'num', text: avg.toFixed(2) }), el('td', null, [el('span', { cls: 'tag ' + verdict[1], text: verdict[0] })])])));
    });
    t.appendChild(tb);
  }

  function renderMatrix(s) {
    const t = $('st-matrix'); t.replaceChildren();
    const order = ranked(s);
    t.appendChild(el('thead', null, [el('tr', null, [el('th', { text: '' })].concat(order.map((c) => el('th', { text: c }))))]));
    const tb = el('tbody');
    order.forEach((r) => {
      const row = el('tr', null, [el('th', { text: r })]);
      order.forEach((c) => {
        const td = el('td');
        if (r === c) { td.appendChild(el('span', { cls: 'muted', text: '·' })); row.appendChild(td); return; }
        const g = s[r] - s[c];
        const b = el('button', { type: 'button', text: (g > 0 ? '+' : '') + g.toFixed(1) });
        b.style.background = heatColor(g);
        b.setAttribute('aria-pressed', String(cell === r + c));
        b.setAttribute('aria-label', r + ' versus ' + c + ': gap ' + g.toFixed(2));
        b.addEventListener('click', () => { cell = r + c; renderMatrix(s); showCell(r, c, g); });
        td.appendChild(b); row.appendChild(td);
      });
      tb.appendChild(row);
    });
    t.appendChild(tb);
    if (!cell) { const a = order[0], z = order[order.length - 1]; showCell(a, z, s[a] - s[z]); }
  }
  function showCell(r, c, g) {
    const strong = g >= 0 ? r : c, weak = g >= 0 ? c : r, cc = combo(strong, weak), m = D.pairs[cc.pair][tf];
    $('st-cell').textContent = r + ' vs ' + c + ': gap ' + Math.abs(g).toFixed(2) + ' points. ' + strong + ' was stronger, so the strength trade is ' +
      cc.side.toUpperCase() + ' ' + cc.pair + '. The pair actually moved ' + sign(m) + ' over ' + TF[tf].toLowerCase() + '.';
  }

  /* ---------------------------------------------------- path chart */
  const visible = new Set(store.get('stVisible', CUR));
  function drawPath() {
    const svg = $('st-chart'), W = 900, H = 320, pL = 48, pR = 52, pT = 16, pB = 30;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.replaceChildren();
    const dates = D.monthly.dates, ser = D.monthly.series;
    let lo = 0, hi = 0; CUR.forEach((c) => ser[c].forEach((v) => { lo = Math.min(lo, v); hi = Math.max(hi, v); }));
    lo = Math.floor(lo) - 0.5; hi = Math.ceil(hi) + 0.5;
    const x = (i) => pL + i * (W - pL - pR) / (dates.length - 1), y = (v) => pT + (hi - v) / (hi - lo) * (H - pT - pB);
    for (let v = Math.ceil(lo); v <= hi; v += 2) {
      svg.appendChild(sv('line', { x1: pL, x2: W - pR, y1: y(v), y2: y(v), class: v === 0 ? 'szero' : 'fx-grid' }));
      svg.appendChild(sv('text', { x: pL - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'saxis' }, (v > 0 ? '+' : '') + v + '%'));
    }
    dates.forEach((d, i) => { if (i % 2 === 0 || i === dates.length - 1) svg.appendChild(sv('text', { x: x(i), y: H - 8, 'text-anchor': 'middle', class: 'saxis' }, new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }))); });
    CUR.forEach((c) => {
      const pts = ser[c].map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
      const on = visible.has(c);
      svg.appendChild(sv('polyline', { points: pts, class: 'sline' + (on ? '' : ' dim'), style: 'stroke: var(' + COLOR[c] + ')' }));
      if (on) {
        const last = ser[c][ser[c].length - 1];
        svg.appendChild(sv('circle', { cx: x(dates.length - 1), cy: y(last), r: 3.5, style: 'fill: var(' + COLOR[c] + ')' }));
        svg.appendChild(sv('text', { x: x(dates.length - 1) + 7, y: y(last) + 4, class: 'saxis', style: 'fill: var(' + COLOR[c] + ')' }, c));
      }
    });
    const lg = $('st-legend'); lg.replaceChildren();
    CUR.forEach((c) => {
      const i = el('i'); i.style.background = 'var(' + COLOR[c] + ')';
      const b = el('button', { type: 'button' }, [i, c]); b.setAttribute('aria-pressed', String(visible.has(c)));
      b.addEventListener('click', () => { if (visible.has(c)) visible.delete(c); else visible.add(c); store.set('stVisible', Array.from(visible)); drawPath(); });
      lg.appendChild(b);
    });
  }

  /* --------------------------------------------------------- drill */
  let stats = Object.assign({ a: 0, c: 0, streak: 0, best: 0 }, store.get('stqStats', {}));
  function renderStats() {
    $('stq-stats').replaceChildren(kpi('Answered', String(stats.a)), kpi('Accuracy', stats.a ? Math.round(stats.c / stats.a * 100) + '%' : '–'),
      kpi('Streak', String(stats.streak)), kpi('Best streak', String(stats.best)));
  }
  function drill() {
    const rng = Math.random;
    const scores = {}; V.shuffle(CUR, rng).forEach((c, i) => { scores[c] = Math.round((3.2 - i * 0.9 + (rng() - 0.5) * 0.6) * 100) / 100; });
    const order = ranked(scores), strong = order[0], weak = order[order.length - 1];
    const right = combo(strong, weak);
    const opp = { pair: right.pair, side: right.side === 'Buy' ? 'Sell' : 'Buy' };
    const mid = combo(order[3], order[4]);
    const near = combo(order[0], order[1]);
    const opts = V.shuffle([right, opp, mid, near].map((o) => o.side + ' ' + o.pair), rng);
    $('stq-q').textContent = 'Here is a made-up strength ranking. Which trade pairs the strongest currency against the weakest?';
    renderBars($('stq-bars'), scores);
    const mcq = V.mcq($('stq-opts'), { options: opts, correct: opts.indexOf(right.side + ' ' + right.pair),
      explain: strong + ' is strongest and ' + weak + ' is weakest. In market convention the pair is ' + right.pair + '. ' +
        (right.side === 'Buy' ? strong + ' is the base, so buy it.' : strong + ' is the quote, so sell it (selling the base = buying the quote).'),
      onAnswer: (ok) => { stats.a++; if (ok) stats.c++; stats.streak = ok ? stats.streak + 1 : 0; stats.best = Math.max(stats.best, stats.streak); store.set('stqStats', stats); renderStats(); } });
    return mcq;
  }
  $('stq-next').addEventListener('click', drill);

  render(); drawPath(); renderStats(); drill();
})();
