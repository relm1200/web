/* EMA Calculator page: compares a fast, medium and slow EMA (default 4 / 20 / 50) on pasted or sample closes. */
(function () {
  'use strict';
  const P = window.PipMath, V = window.FXVisuals, A = window.FXApp;
  const { $, el, store } = A;
  const kpi = A.kpi;
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); Object.keys(attrs).forEach((k) => n.setAttribute(k, attrs[k])); if (text != null) n.textContent = text; return n; };
  const COL = ['--s4', '--s1', '--s5']; // fast, medium, slow

  const pairSel = $('e-pair');
  P.ALL_PAIRS.slice().sort().forEach((p) => pairSel.appendChild(el('option', { value: p, text: p })));

  /* -------------------------------------------------------- parsing */
  function parse(text) {
    const lines = String(text || '').trim().split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return [];
    const head = lines[0].toLowerCase().split(/[,;\t]/).map((s) => s.trim().replace(/"/g, ''));
    const ci = head.indexOf('close');
    if (ci >= 0) return lines.slice(1).map((l) => parseFloat(l.split(/[,;\t]/)[ci])).filter(Number.isFinite);
    if (lines.length === 1) return lines[0].split(/[\s,;]+/).map(Number).filter(Number.isFinite);
    return lines.map((l) => {
      const nums = l.split(/[\s,;\t]+/).map((x) => Number(x.replace(/"/g, ''))).filter(Number.isFinite);
      return nums[nums.length - 1];
    }).filter(Number.isFinite);
  }

  /* --------------------------------------------------------- samples */
  function sample(kind) {
    const pair = pairSel.value, ps = P.pipSize(pair), d = P.priceDecimals(pair);
    const rng = V.seededRng(kind === 'up' ? 11 : kind === 'down' ? 29 : 47);
    const drift = kind === 'up' ? 6 : kind === 'down' ? -6 : 0;
    const start = P.crossPrice(pair, P.REF_USD_PER) - drift * 80 * ps;
    let v = start; const out = [];
    for (let i = 0; i < 160; i++) {
      const noise = (rng() + rng() + rng() - 1.5) * 30; // roughly bell-shaped, in pips
      const pull = kind === 'range' ? (start - v) / ps * 0.08 : 0;
      v += (drift + noise + pull) * ps;
      out.push(v.toFixed(d));
    }
    $('e-data').value = out.join('\n');
    calc();
  }
  document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', () => sample(b.dataset.sample)));
  $('e-clear').addEventListener('click', () => { $('e-data').value = ''; calc(); });

  /* ------------------------------------------------------------ calc */
  const periods = () => ['e-p1', 'e-p2', 'e-p3'].map((id) => Math.max(1, Math.min(500, Math.round(Number($(id).value) || 0))));
  let last = null;

  function stackOf(c, a, b, s) {
    if (a == null || b == null || s == null) return 'n/a';
    if (c > a && a > b && b > s) return 'bull';
    if (c < a && a < b && b < s) return 'bear';
    return 'mixed';
  }

  function calc() {
    const pair = pairSel.value, ps = P.pipSize(pair), d = P.priceDecimals(pair), seed = $('e-seed').value;
    const v = parse($('e-data').value), [n1, n2, n3] = periods();
    const e = [n1, n2, n3].map((n) => P.ema(v, n, seed));
    store.set('emaCalc', { pair, seed, p: [n1, n2, n3], data: $('e-data').value.length < 60000 ? $('e-data').value : '' });
    const fmt = (x) => (x == null ? '–' : x.toFixed(d));
    const pip = (x) => (x == null ? null : x / ps);
    const L = v.length - 1;
    const info = $('e-info');
    ['e-stack', 'e-kpis'].forEach((id) => $(id).replaceChildren());
    ['e-gaps', 'e-cross'].forEach((id) => $(id).querySelector('tbody').replaceChildren());
    $('e-table').replaceChildren(); $('e-chart').replaceChildren(); $('e-next-steps').replaceChildren();
    $('e-keys').replaceChildren(...[n1, n2, n3].map((n, i) => { const k = el('i'); k.style.background = 'var(' + COL[i] + ')'; return el('span', { cls: 'ema-key' }, [k, 'EMA ' + n]); }),
      (() => { const k = el('i'); k.style.background = 'var(--muted)'; return el('span', { cls: 'ema-key' }, [k, 'Close']); })());

    if (v.length < 2) { info.textContent = 'Paste at least a few closing prices, or load a sample.'; last = null; return; }
    const need = Math.max(n1, n2, n3);
    info.textContent = v.length + ' closes loaded. ' + (seed === 'sma' && v.length < need ? 'Not enough data for the ' + need + ' EMA with the classic method (needs ' + need + ' closes). ' : '') +
      (v.length < need * 3 ? 'Tip: about ' + need * 3 + '+ closes let the slowest EMA settle.' : 'Enough history for the EMAs to settle.');

    const c = v[L], a = e[0][L], b = e[1][L], s = e[2][L];
    const st = stackOf(c, a, b, s);
    const stackText = {
      bull: ['Bullish stack', 'Price > EMA ' + n1 + ' > EMA ' + n2 + ' > EMA ' + n3 + '. Momentum, short-term and medium-term trends all point up.'],
      bear: ['Bearish stack', 'Price < EMA ' + n1 + ' < EMA ' + n2 + ' < EMA ' + n3 + '. Momentum, short-term and medium-term trends all point down.'],
      mixed: ['Mixed: no clean stack', describeMixed(c, a, b, s, n1, n2, n3)],
      'n/a': ['Not enough data', 'Add more closes so all three EMAs can be calculated.'],
    }[st];
    $('e-stack').className = 'stack ' + (st === 'n/a' ? 'mixed' : st);
    $('e-stack').append(el('span', { cls: 'big', text: stackText[0] }), el('span', { text: stackText[1] }));
    $('e-kpis').append(kpi('Last close', fmt(c)), kpi('EMA ' + n1, fmt(a)), kpi('EMA ' + n2, fmt(b)), kpi('EMA ' + n3, fmt(s)));

    // gaps and slopes
    const gb = $('e-gaps').querySelector('tbody');
    const gapRow = (label, x, upText, downText) => {
      const pp = pip(x);
      gb.appendChild(el('tr', null, [el('td', { text: label }), el('td', { cls: 'num', text: pp == null ? '–' : (pp > 0 ? '+' : '') + pp.toFixed(1) }),
        el('td', null, [pp == null ? '–' : el('span', { cls: 'tag ' + (pp > 0 ? 'up' : pp < 0 ? 'down' : ''), text: pp > 0 ? upText : pp < 0 ? downText : 'Equal' })])]));
    };
    const diff = (x, y) => (x == null || y == null ? null : x - y);
    gapRow('Close − EMA ' + n1, diff(c, a), 'Above', 'Below');
    gapRow('Close − EMA ' + n2, diff(c, b), 'Above', 'Below');
    gapRow('Close − EMA ' + n3, diff(c, s), 'Above', 'Below');
    gapRow('EMA ' + n1 + ' − EMA ' + n2, diff(a, b), 'Fast above', 'Fast below');
    gapRow('EMA ' + n2 + ' − EMA ' + n3, diff(b, s), 'Uptrend bias', 'Downtrend bias');
    const back = Math.min(5, L);
    [[n1, e[0]], [n2, e[1]], [n3, e[2]]].forEach(([n, arr]) => {
      const x = arr[L] != null && arr[L - back] != null ? arr[L] - arr[L - back] : null;
      const pp = pip(x), flat = pp != null && Math.abs(pp) < 2;
      gb.appendChild(el('tr', null, [el('td', { text: 'EMA ' + n + ' slope (last ' + back + ' bars)' }), el('td', { cls: 'num', text: pp == null ? '–' : (pp > 0 ? '+' : '') + pp.toFixed(1) }),
        el('td', null, [pp == null ? '–' : el('span', { cls: 'tag ' + (flat ? 'indecision' : pp > 0 ? 'up' : 'down'), text: flat ? 'Flat' : pp > 0 ? 'Rising' : 'Falling' })])]));
    });

    // crossovers
    const cb = $('e-cross').querySelector('tbody');
    const xs = [[0, 1], [1, 2], [0, 2]].map(([i, j]) => ({ label: 'EMA ' + [n1, n2, n3][i] + ' / ' + [n1, n2, n3][j], list: P.crossovers(e[i], e[j]) }));
    let any = false;
    xs.forEach((x) => x.list.slice(-2).reverse().forEach((cx) => {
      any = true;
      cb.appendChild(el('tr', null, [el('td', { text: x.label }), el('td', null, [el('span', { cls: 'tag ' + (cx.dir === 'up' ? 'up' : 'down'), text: cx.dir === 'up' ? 'Crossed above' : 'Crossed below' })]),
        el('td', { cls: 'num', text: String(L - cx.i) })]));
    }));
    if (!any) cb.appendChild(el('tr', null, [el('td', { text: 'No crossovers in this data.' }), el('td'), el('td')]));

    drawChart(v, e, P.crossovers(e[0], e[1]), d);

    // last 15 bars
    const t = $('e-table');
    t.appendChild(el('thead', null, [el('tr', null, [el('th', { text: 'Bar' }), el('th', { cls: 'num', text: 'Close' })].concat([n1, n2, n3].map((n) => el('th', { cls: 'num', text: 'EMA ' + n }))).concat([el('th', { text: 'Stack' })]))]));
    const tb = el('tbody');
    for (let i = L; i >= Math.max(0, L - 14); i--) {
      const sk = stackOf(v[i], e[0][i], e[1][i], e[2][i]);
      tb.appendChild(el('tr', null, [el('td', { text: i === L ? 'Latest' : '−' + (L - i) }), el('td', { cls: 'num', text: fmt(v[i]) })]
        .concat(e.map((arr) => el('td', { cls: 'num', text: fmt(arr[i]) })))
        .concat([el('td', null, [el('span', { cls: 'tag ' + (sk === 'bull' ? 'up' : sk === 'bear' ? 'down' : 'indecision'), text: sk === 'bull' ? 'Bullish' : sk === 'bear' ? 'Bearish' : sk === 'mixed' ? 'Mixed' : '–' })])])));
    }
    t.appendChild(tb);

    last = { e, L, n: [n1, n2, n3], d, c };
    if (!$('e-next').value) $('e-next').value = fmt(c);
    nextBar();
  }

  function describeMixed(c, a, b, s, n1, n2, n3) {
    const parts = [];
    parts.push(b > s ? 'EMA ' + n2 + ' is above EMA ' + n3 + ' (uptrend bias)' : 'EMA ' + n2 + ' is below EMA ' + n3 + ' (downtrend bias)');
    if (b > s && c < a) parts.push('but price is under EMA ' + n1 + ', so a pullback is under way');
    else if (b < s && c > a) parts.push('but price is over EMA ' + n1 + ', so a bounce is under way');
    else if (b > s && a < b) parts.push('but EMA ' + n1 + ' has dipped below EMA ' + n2 + ': momentum is fading');
    else if (b < s && a > b) parts.push('but EMA ' + n1 + ' has risen above EMA ' + n2 + ': selling momentum is fading');
    else parts.push('and the lines are tangled');
    return parts.join(' ') + '. Wait for the stack to line up, or treat it as a pullback within the larger trend.';
  }

  function nextBar() {
    const ol = $('e-next-steps'); ol.replaceChildren();
    if (!last) return;
    const nx = P.parseAnswer($('e-next').value);
    if (!Number.isFinite(nx)) { ol.appendChild(el('li', { text: 'Enter a price.' })); return; }
    last.n.forEach((n, i) => {
      const prev = last.e[i][last.L];
      if (prev == null) { ol.appendChild(el('li', { text: 'EMA ' + n + ': not enough data yet.' })); return; }
      const k = 2 / (n + 1), nv = nx * k + prev * (1 - k);
      ol.appendChild(el('li', { text: 'EMA ' + n + ': k = 2 ÷ ' + (n + 1) + ' = ' + k.toFixed(4) + '. ' + nx.toFixed(last.d) + ' × ' + k.toFixed(4) + ' + ' + prev.toFixed(last.d) +
        ' × ' + (1 - k).toFixed(4) + ' = ' + nv.toFixed(last.d) + ' (' + (nv >= prev ? '+' : '') + ((nv - prev) / P.pipSize(pairSel.value)).toFixed(1) + ' pips).' }));
    });
  }

  function drawChart(v, e, xs, d) {
    const svg = $('e-chart'), W = 960, H = 340, pL = 70, pR = 16, pT = 14, pB = 24;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.replaceChildren();
    const from = Math.max(0, v.length - 150), n = v.length - from;
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < v.length; i++) [v[i], e[0][i], e[1][i], e[2][i]].forEach((x) => { if (x != null) { lo = Math.min(lo, x); hi = Math.max(hi, x); } });
    const pad = (hi - lo) * 0.06 || 0.001; lo -= pad; hi += pad;
    const x = (i) => pL + (i - from) * (W - pL - pR) / Math.max(1, n - 1), y = (p) => pT + (hi - p) / (hi - lo) * (H - pT - pB);
    for (let g = 0; g <= 4; g++) {
      const p = lo + (hi - lo) * g / 4;
      svg.appendChild(sv('line', { x1: pL, x2: W - pR, y1: y(p), y2: y(p), class: 'fx-grid' }));
      svg.appendChild(sv('text', { x: pL - 8, y: y(p) + 4, 'text-anchor': 'end', class: 'saxis' }, p.toFixed(d)));
    }
    svg.appendChild(sv('text', { x: pL, y: H - 6, class: 'saxis' }, (n - 1) + ' bars ago'));
    svg.appendChild(sv('text', { x: W - pR, y: H - 6, 'text-anchor': 'end', class: 'saxis' }, 'latest'));
    const line = (arr, cls, style) => {
      const pts = []; for (let i = from; i < arr.length; i++) if (arr[i] != null) pts.push(x(i).toFixed(1) + ',' + y(arr[i]).toFixed(1));
      if (pts.length > 1) svg.appendChild(sv('polyline', { points: pts.join(' '), class: cls, style: style || '' }));
    };
    line(v, 'pline');
    [2, 1, 0].forEach((i) => line(e[i], 'eline', 'stroke: var(' + COL[i] + ')'));
    xs.filter((c) => c.i >= from).forEach((c) => svg.appendChild(sv('circle', { cx: x(c.i), cy: y(e[1][c.i]), r: 5, class: 'xmark ' + c.dir })));
  }

  ['e-pair', 'e-seed'].forEach((id) => $(id).addEventListener('change', calc));
  ['e-p1', 'e-p2', 'e-p3', 'e-data'].forEach((id) => $(id).addEventListener('input', calc));
  $('e-next').addEventListener('input', nextBar);

  const saved = store.get('emaCalc', null);
  if (saved && P.ALL_PAIRS.includes(saved.pair) && saved.data) {
    pairSel.value = saved.pair; $('e-seed').value = saved.seed === 'first' ? 'first' : 'sma';
    if (Array.isArray(saved.p)) ['e-p1', 'e-p2', 'e-p3'].forEach((id, i) => { if (saved.p[i]) $(id).value = String(saved.p[i]); });
    $('e-data').value = saved.data; calc();
  } else { pairSel.value = 'EUR/USD'; sample('up'); }
})();
