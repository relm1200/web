/* Quotes & Spread page: live quote ticket, bid-only chart with hidden ask, spread cost calculator. */
(function () {
  'use strict';
  const P = window.PipMath, V = window.FXVisuals, A = window.FXApp;
  const { $, el, store } = A;
  const kpi = A.kpi;

  // Illustrative retail spreads in pips (they vary by broker, session and news).
  const TYPICAL = { 'EUR/USD': 1.0, 'GBP/USD': 1.4, 'AUD/USD': 1.2, 'NZD/USD': 1.8, 'USD/JPY': 1.2, 'USD/CHF': 1.6, 'USD/CAD': 1.8,
    'EUR/GBP': 1.5, 'EUR/JPY': 2.0, 'GBP/JPY': 3.0, 'AUD/JPY': 2.2, 'EUR/CHF': 2.0, 'GBP/CHF': 3.2, 'AUD/CAD': 2.4, 'EUR/AUD': 2.6, 'CAD/JPY': 2.4 };
  const pairs = P.ALL_PAIRS.slice().sort();
  const typical = (p) => TYPICAL[p] || 2;

  /* ---------------------------------------------------- quote ticket */
  const qPair = $('q-pair');
  pairs.forEach((p) => qPair.appendChild(el('option', { value: p, text: p })));
  qPair.value = store.get('qPair', 'GBP/JPY');
  if (!qPair.value) qPair.value = 'GBP/JPY';
  let bid = 0, spread = 0;

  function priceNode(pair, v) {
    // Split like a dealing screen: big figure, then the two pip digits, then the pipette.
    const s = P.fmtPrice(pair, v);
    const span = el('span');
    span.append(s.slice(0, -3), el('b', { text: s.slice(-3, -1) }), el('sup', { text: s.slice(-1) }));
    return span;
  }
  function renderTicket() {
    const pair = qPair.value, pp = P.parsePair(pair), ps = P.pipSize(pair);
    const ask = P.round(bid + spread * ps, P.priceDecimals(pair));
    $('q-bid').replaceChildren(priceNode(pair, bid));
    $('q-ask').replaceChildren(priceNode(pair, ask));
    $('q-spread').textContent = P.fmtNum(spread, 1);
    $('q-head').replaceChildren(
      el('span', { cls: 'cur' }, [el('small', { text: 'Base · 1 unit' }), pp.base]),
      el('span', { cls: 'cur', text: '/' }),
      el('span', { cls: 'cur' }, [el('small', { text: 'Quote · prices the base' }), pp.quote]));
    const units = 100000;
    $('q-explain').textContent = '1 ' + pp.base + ' costs ' + P.fmtPrice(pair, bid) + '–' + P.fmtPrice(pair, ask) + ' ' + pp.quote +
      '. Buying 1 lot means long ' + P.fmtNum(units, 0) + ' ' + pp.base + ' and short about ' + P.fmtNum(units * ask, 0) + ' ' + pp.quote +
      '. The spread of ' + P.fmtNum(spread, 1) + ' pips (' + P.fmtNum(spread * ps, P.priceDecimals(pair)) + ' ' + pp.quote +
      ' per unit) is the cost of crossing from one side to the other. Spreads shown are illustrative.';
    store.set('qPair', pair);
  }
  function resetTicket() {
    bid = P.crossPrice(qPair.value, P.REF_USD_PER);
    spread = typical(qPair.value);
    renderTicket(); drawChart();
  }
  function tick() {
    const pair = qPair.value;
    bid = P.round(bid + (Math.random() - 0.5) * 8 * P.pipSize(pair), P.priceDecimals(pair));
    spread = P.round(Math.max(0.3, typical(pair) * (0.7 + Math.random() * 0.8)), 1);
    renderTicket();
  }
  qPair.addEventListener('change', resetTicket);
  $('q-tick').addEventListener('click', tick);

  /* ------------------------------------- bid chart with hidden ask */
  function drawChart() {
    const rng = V.seededRng(77);
    const cs = []; let v = 0;
    for (let i = 0; i < 18; i++) {
      const o = v, c = v + (rng() - 0.48) * 6;
      cs.push({ o, c, h: Math.max(o, c) + rng() * 2.5, l: Math.min(o, c) - rng() * 2.5 }); v = c;
    }
    const sp = Math.max(2, typical(qPair.value)) * 1.0;
    const hiIdx = cs.reduce((m, k, i) => (k.h > cs[m].h ? i : m), 0);
    const stop = cs[hiIdx].h + sp * 0.6; // above every visible high, below the ask spike
    V.renderCandles($('q-chart'), cs, {
      ghost: sp, width: 640, height: 280, title: 'Bid candles with hidden ask',
      lines: [{ v: stop, text: 'Short stop', cls: 'down' }],
      labels: [{ i: hiIdx, v: cs[hiIdx].h + sp, text: 'Ask hits stop', pos: 'above', cls: 'ask' }],
    });
  }

  /* ----------------------------------------------- spread calculator */
  const sPair = $('s-pair'), sAcct = $('s-acct');
  pairs.forEach((p) => sPair.appendChild(el('option', { value: p, text: p })));
  P.ACCOUNT_CURRENCIES.forEach((c) => sAcct.appendChild(el('option', { value: c, text: c })));
  const num = (id) => P.parseAnswer($(id).value);

  function fillPair() {
    const pair = sPair.value, b = P.crossPrice(pair, P.REF_USD_PER);
    $('s-bid').value = P.fmtPrice(pair, b);
    $('s-ask').value = P.fmtPrice(pair, P.round(b + typical(pair) * P.pipSize(pair), P.priceDecimals(pair)));
  }
  function calc() {
    const pair = sPair.value, acct = sAcct.value;
    const b = num('s-bid'), a = num('s-ask'), lots = num('s-lots'), stop = num('s-stop'), comm = num('s-comm') || 0;
    const k = $('s-kpis'), w = $('s-warn'), st = $('s-steps');
    k.replaceChildren(); w.replaceChildren(); st.replaceChildren();
    if (![b, a, lots, stop].every(Number.isFinite) || b <= 0 || lots <= 0) {
      w.appendChild(el('div', { cls: 'note warn', text: 'Enter a bid, an ask, a lot size and a stop distance.' })); return;
    }
    if (a <= b) { w.appendChild(el('div', { cls: 'note warn', text: 'The ask must be higher than the bid. Check that the two prices are not swapped.' })); return; }
    const conv = P.quoteToAccount(pair, b, acct, P.REF_USD_PER);
    const sp = P.spreadPips(pair, b, a);
    const pvLot = P.pipValue(pair, 100000, conv.rate);
    const pv = pvLot * lots;
    const cost = sp * pv, commTotal = comm * lots, total = cost + commTotal;
    const risk = stop > 0 ? stop * pv : NaN;
    const bePips = total / pv;
    const mid = (a + b) / 2;
    k.append(
      kpi('Spread', P.fmtNum(sp, 1) + ' pips'),
      kpi('Mid price', P.fmtPrice(pair, mid)),
      kpi('Spread cost', P.fmtMoney(cost, acct), 'neg'),
      kpi('Commission', P.fmtMoney(commTotal, acct)),
      kpi('Total entry cost', P.fmtMoney(total, acct), 'neg'),
      kpi('Break-even move', P.fmtNum(bePips, 1) + ' pips'),
      kpi('Cost vs stop risk', Number.isFinite(risk) && risk > 0 ? P.fmtNum(total / risk * 100, 1) + '%' : '–'),
      kpi('Risk at stop', Number.isFinite(risk) ? P.fmtMoney(risk, acct) : '–'),
    );
    if (Number.isFinite(risk) && total / risk > 0.15) {
      w.appendChild(el('div', { cls: 'note warn', text: 'Trading costs are more than 15% of your planned risk. Consider a wider stop and target, a more liquid pair, or trading outside rollover and news.' }));
    }
    const ps = P.pipSize(pair), q = P.parsePair(pair).quote;
    const add = (t) => st.appendChild(el('li', { text: t }));
    add('Spread = (' + P.fmtPrice(pair, a) + ' − ' + P.fmtPrice(pair, b) + ') ÷ ' + ps + ' = ' + P.fmtNum(sp, 1) + ' pips.');
    let ct = 'Quote currency is ' + acct + ', so no conversion.';
    if (conv.how === 'inverse') ct = 'Base is ' + acct + ': divide by ' + P.fmtPrice(pair, b) + '.';
    if (conv.how === 'multiply' || conv.how === 'divide') ct = (conv.how === 'multiply' ? 'Multiply' : 'Divide') + ' by ' + conv.refPair + ' ' + P.fmtPrice(conv.refPair, conv.refPrice) + ' (practice rate).';
    add('Pip value per lot = ' + ps + ' × 100,000 = ' + P.fmtNum(ps * 1e5, 0) + ' ' + q + '. ' + ct + ' → ' + P.fmtMoney(pvLot, acct) + '; × ' + lots + ' lots = ' + P.fmtMoney(pv, acct) + ' per pip.');
    add('Spread cost = ' + P.fmtNum(sp, 1) + ' × ' + P.fmtNum(pv, 4) + ' = ' + P.fmtMoney(cost, acct) + (commTotal ? '; plus commission ' + P.fmtMoney(commTotal, acct) + ' = ' + P.fmtMoney(total, acct) : '') + '.');
    add('Break-even: price must move ' + P.fmtNum(bePips, 1) + ' pips in your favour just to cover costs. A long opens at the ask and is closed at the bid.');
    if (Number.isFinite(risk) && risk > 0) add('With a ' + stop + '-pip stop you risk ' + P.fmtMoney(risk, acct) + '; entry costs are ' + P.fmtNum(total / risk * 100, 1) + '% of that.');
    store.set('spreadCalc', { pair, acct, bid: $('s-bid').value, ask: $('s-ask').value, lots: $('s-lots').value, stop: $('s-stop').value, comm: $('s-comm').value });
  }
  sPair.addEventListener('change', () => { fillPair(); calc(); });
  sAcct.addEventListener('change', calc);
  ['s-bid', 's-ask', 's-lots', 's-stop', 's-comm'].forEach((id) => $(id).addEventListener('input', calc));

  const saved = store.get('spreadCalc', null);
  if (saved && pairs.includes(saved.pair) && P.ACCOUNT_CURRENCIES.includes(saved.acct)) {
    sPair.value = saved.pair; sAcct.value = saved.acct;
    ['bid', 'ask', 'lots', 'stop', 'comm'].forEach((k) => { if (typeof saved[k] === 'string') $('s-' + k).value = saved[k]; });
  } else { sPair.value = 'GBP/JPY'; sAcct.value = 'USD'; fillPair(); }

  resetTicket();
  calc();
})();
