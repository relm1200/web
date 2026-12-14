/* UI for the Forex Pip Trainer. All maths lives in pipmath.js. */
(function () {
  'use strict';
  const P = window.PipMath;
  const $ = (id) => document.getElementById(id);
  const el = (tag, props, children) => {
    const n = document.createElement(tag);
    if (props) Object.keys(props).forEach((k) => {
      if (k === 'text') n.textContent = props[k]; else if (k === 'cls') n.className = props[k]; else n.setAttribute(k, props[k]);
    });
    (children || []).forEach((c) => n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
    return n;
  };
  const store = {
    get(k, d) { try { const v = localStorage.getItem('fpt:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('fpt:' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };

  /* ------------------------------------------------------------ tabs */
  const VIEWS = ['learn', 'quotes', 'calc', 'practice', 'candles', 'structure', 'ema', 'strength', 'quiz'];
  const tabs = Array.from(document.querySelectorAll('.nav [data-tab]'));
  function showTab(name) {
    if (!VIEWS.includes(name)) name = 'learn';
    tabs.forEach((b) => {
      const on = b.dataset.tab === name;
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      $('tab-' + b.dataset.tab).hidden = !on;
    });
    store.set('tab', name);
    if (name === 'practice' && !current) newQuestion();
    document.dispatchEvent(new CustomEvent('fx:show', { detail: name }));
    if (window.scrollY > 0) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
  window.FXApp = { store, el, $, kpi: (k, v, c) => kpi(k, v, c), showTab };

  /* ----------------------------------------------------- learn table */
  (function refTable() {
    const tb = $('ref-table').querySelector('tbody');
    P.ALL_PAIRS.slice().sort().forEach((pair) => {
      const price = P.crossPrice(pair, P.REF_USD_PER);
      const conv = P.quoteToAccount(pair, price, 'USD', P.REF_USD_PER);
      const pv = P.pipValue(pair, 100000, conv.rate);
      tb.appendChild(el('tr', null, [
        el('td', { text: pair }), el('td', { cls: 'num', text: P.fmtPrice(pair, price) }),
        el('td', { cls: 'num', text: String(P.pipSize(pair)) }), el('td', { cls: 'num', text: '$' + P.fmtNum(pv, 2) }),
        el('td', { cls: 'num', text: '$' + P.fmtNum(pv / 10, 2) }), el('td', { cls: 'num', text: '$' + P.fmtNum(pv / 100, 3) }),
      ]));
    });
  })();

  (function ribbon() {
    const r = $('ribbon');
    ['EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD', 'USD/CAD', 'EUR/GBP', 'GBP/JPY'].forEach((pair) => {
      const price = P.crossPrice(pair, P.REF_USD_PER);
      r.appendChild(el('span', { cls: 'tick' }, [el('b', { text: pair }), P.fmtPrice(pair, price) + ' · pip ' + P.pipSize(pair)]));
    });
  })();

  /* ------------------------------------------------------ calculator */
  let side = 'buy';
  const cPair = $('c-pair'), cAcct = $('c-acct');
  P.ALL_PAIRS.slice().sort().forEach((p) => cPair.appendChild(el('option', { value: p, text: p })));
  P.ACCOUNT_CURRENCIES.forEach((c) => cAcct.appendChild(el('option', { value: c, text: c })));

  function num(id) { return P.parseAnswer($(id).value); }

  function setSide(s) {
    side = s;
    $('c-buy').setAttribute('aria-pressed', String(s === 'buy'));
    $('c-sell').setAttribute('aria-pressed', String(s === 'sell'));
  }
  function fillExample(keepPair) {
    const pair = cPair.value;
    const price = P.crossPrice(pair, P.REF_USD_PER);
    $('c-entry').value = P.fmtPrice(pair, price);
    $('c-sl').value = P.fmtPrice(pair, P.priceFromPips(pair, side, price, num('c-slp') || 30, 'sl'));
    $('c-tp').value = P.fmtPrice(pair, P.priceFromPips(pair, side, price, num('c-tpp') || 60, 'tp'));
    if (!keepPair) syncConv(true);
  }
  function syncConv(reset) {
    const pair = cPair.value, acct = cAcct.value, pp = P.parsePair(pair);
    const needs = pp.quote !== acct && pp.base !== acct;
    $('c-conv-wrap').hidden = !needs;
    if (needs) {
      const refPair = P.marketPairName(pp.quote, acct);
      $('c-conv-label').textContent = refPair + ' rate (to convert ' + pp.quote + ' → ' + acct + '; prefilled with a practice rate, enter your live rate)';
      if (reset || !$('c-conv').value || $('c-conv').dataset.pair !== refPair) {
        $('c-conv').value = P.fmtPrice(refPair, P.crossPrice(refPair, P.REF_USD_PER));
        $('c-conv').dataset.pair = refPair;
      }
    }
  }

  function kpi(k, v, cls) {
    return el('div', { cls: 'kpi' }, [el('div', { cls: 'k', text: k }), el('div', { cls: 'v' + (cls ? ' ' + cls : ''), text: v })]);
  }

  function calc() {
    const pair = cPair.value, acct = cAcct.value;
    const entry = num('c-entry'), sl = num('c-sl'), tp = num('c-tp');
    const bal = num('c-bal'), risk = num('c-risk'), lev = num('c-lev');
    const kp = $('c-kpis'), steps = $('c-steps'), warn = $('c-warn');
    kp.replaceChildren(); steps.replaceChildren(); warn.replaceChildren();
    const warnings = [];
    if (![entry, sl, tp, bal, risk, lev].every(Number.isFinite) || entry <= 0 || lev <= 0) {
      warn.appendChild(el('div', { cls: 'note warn', text: 'Enter valid numbers for every field.' }));
      drawLadder(null); return;
    }
    const conv = $('c-conv-wrap').hidden
      ? P.quoteToAccountManual(pair, entry, acct, 1)
      : P.quoteToAccountManual(pair, entry, acct, num('c-conv'));
    if (!Number.isFinite(conv.rate) || conv.rate <= 0) {
      warn.appendChild(el('div', { cls: 'note warn', text: 'Enter a valid conversion rate.' })); return;
    }
    const slPips = -P.tradePips(pair, side, entry, sl); // positive when SL is on the loss side
    const tpPips = P.tradePips(pair, side, entry, tp);
    if (slPips <= 0) warnings.push('Stop-loss is on the wrong side of entry for a ' + side + ' (it should be ' + (side === 'buy' ? 'below' : 'above') + ' entry).');
    if (tpPips <= 0) warnings.push('Take-profit is on the wrong side of entry for a ' + side + ' (it should be ' + (side === 'buy' ? 'above' : 'below') + ' entry).');
    if (risk > 2) warnings.push('Risking more than 1–2% per trade is aggressive; a losing streak compounds quickly.');

    const pvStd = P.pipValue(pair, 100000, conv.rate);
    const ps = slPips > 0 ? P.positionSize(bal, risk, slPips, pvStd) : null;
    const lots = ps ? ps.lots : 0;
    const units = Math.round(lots * 100000);
    const riskAmt = slPips * pvStd * lots;
    const reward = tpPips * pvStd * lots;
    const rr = slPips > 0 ? tpPips / slPips : NaN;
    const b2a = P.baseToAccount(pair, entry, acct, conv.rate);
    const mg = P.margin(units, b2a, lev);

    kp.append(
      kpi('SL distance', P.fmtNum(slPips, 1) + ' pips', slPips > 0 ? 'neg' : ''),
      kpi('TP distance', P.fmtNum(tpPips, 1) + ' pips', tpPips > 0 ? 'pos' : ''),
      kpi('Reward : risk', Number.isFinite(rr) && rr > 0 ? '1 : ' + P.fmtNum(rr, 2) : '–'),
      kpi('Pip value / lot', P.fmtMoney(pvStd, acct)),
      kpi('Position size', ps ? P.fmtNum(lots, 2) + ' lots' : '–'),
      kpi('Units', P.fmtNum(units, 0)),
      kpi('Loss at SL', P.fmtMoney(-riskAmt, acct), 'neg'),
      kpi('Profit at TP', P.fmtMoney(reward, acct), 'pos'),
      kpi('Margin required', P.fmtMoney(mg, acct)),
      kpi('Break-even win rate', Number.isFinite(rr) && rr > 0 ? P.fmtNum(100 / (1 + rr), 1) + '%' : '–'),
    );
    if (ps && lots === 0) warnings.push('Risk amount is too small for even 0.01 lots with this stop. Widen the risk or tighten the stop.');
    if (ps && mg > bal) warnings.push('Margin required exceeds the account balance at this leverage.');
    warnings.forEach((w) => warn.appendChild(el('div', { cls: 'note warn', text: w })));

    const q = P.parsePair(pair).quote, ps0 = P.pipSize(pair);
    const add = (t) => steps.appendChild(el('li', { text: t }));
    add('Pip size for ' + pair + ' = ' + ps0 + (q === 'JPY' ? ' (JPY quote).' : '.'));
    add('SL distance = |' + P.fmtPrice(pair, entry) + ' − ' + P.fmtPrice(pair, sl) + '| ÷ ' + ps0 + ' = ' + P.fmtNum(slPips, 1) + ' pips.');
    add('TP distance = |' + P.fmtPrice(pair, tp) + ' − ' + P.fmtPrice(pair, entry) + '| ÷ ' + ps0 + ' = ' + P.fmtNum(tpPips, 1) + ' pips.');
    let convTxt = 'Quote currency is ' + acct + ' → no conversion.';
    if (conv.how === 'inverse') convTxt = 'Base currency is ' + acct + ' → divide by entry price ' + P.fmtPrice(pair, entry) + '.';
    if (conv.how === 'multiply' || conv.how === 'divide') convTxt = (conv.how === 'multiply' ? 'Multiply' : 'Divide') + ' by ' + conv.refPair + ' ' + conv.refPrice + '.';
    add('Pip value per standard lot = ' + ps0 + ' × 100,000 = ' + P.fmtNum(ps0 * 1e5, 0) + ' ' + q + '. ' + convTxt + ' → ' + P.fmtMoney(pvStd, acct) + '.');
    if (ps) {
      add('Risk amount = ' + P.fmtNum(bal, 2) + ' × ' + risk + '% = ' + P.fmtMoney(ps.riskAmount, acct) + '.');
      add('Lots = ' + P.fmtNum(ps.riskAmount, 2) + ' ÷ (' + P.fmtNum(slPips, 1) + ' × ' + P.fmtNum(pvStd, 4) + ') = ' + P.fmtNum(ps.exactLots, 4) + ' → round down to ' + P.fmtNum(lots, 2) + ' lots (' + P.fmtNum(units, 0) + ' units).');
      add('Actual loss at SL = ' + P.fmtNum(slPips, 1) + ' × ' + P.fmtNum(pvStd * lots, 4) + ' = ' + P.fmtMoney(riskAmt, acct) + '; profit at TP = ' + P.fmtNum(tpPips, 1) + ' × ' + P.fmtNum(pvStd * lots, 4) + ' = ' + P.fmtMoney(reward, acct) + '.');
      add('Margin = ' + P.fmtNum(units, 0) + ' units × ' + P.fmtNum(b2a, 5) + ' (' + P.parsePair(pair).base + '→' + acct + ') ÷ ' + lev + ' = ' + P.fmtMoney(mg, acct) + '.');
    }
    store.set('calc', { pair, acct, side, entry: $('c-entry').value, sl: $('c-sl').value, tp: $('c-tp').value,
      bal: $('c-bal').value, risk: $('c-risk').value, lev: $('c-lev').value, conv: $('c-conv').value });
    drawLadder({ pair, entry, sl, tp });
  }

  function drawLadder(d) {
    const svg = $('c-ladder');
    svg.replaceChildren();
    if (!d) return;
    const ns = 'http://www.w3.org/2000/svg';
    const lo = Math.min(d.entry, d.sl, d.tp), hi = Math.max(d.entry, d.sl, d.tp);
    const span = hi - lo || P.pipSize(d.pair);
    const y = (v) => 30 + (hi - v) / span * 200;
    [['TP', d.tp, 'var(--tp)'], ['Entry', d.entry, 'var(--entry)'], ['SL', d.sl, 'var(--sl)']].forEach(([name, v, col]) => {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', '20'); line.setAttribute('x2', '340'); line.setAttribute('y1', y(v)); line.setAttribute('y2', y(v));
      line.setAttribute('stroke', col); line.setAttribute('stroke-width', '2');
      if (name === 'Entry') line.setAttribute('stroke-dasharray', '5 4');
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', '24'); t.setAttribute('y', y(v) - 8); t.setAttribute('fill', col);
      t.textContent = name + ' ' + P.fmtPrice(d.pair, v);
      svg.append(line, t);
    });
  }

  $('c-buy').addEventListener('click', () => { setSide('buy'); fillExample(true); calc(); });
  $('c-sell').addEventListener('click', () => { setSide('sell'); fillExample(true); calc(); });
  cPair.addEventListener('change', () => { fillExample(false); calc(); });
  cAcct.addEventListener('change', () => { syncConv(true); calc(); });
  ['c-entry', 'c-sl', 'c-tp', 'c-bal', 'c-risk', 'c-lev', 'c-conv'].forEach((id) => $(id).addEventListener('input', calc));
  $('c-fill-pips').addEventListener('click', () => { $('c-pips-row').hidden = !$('c-pips-row').hidden; });
  $('c-apply-pips').addEventListener('click', () => {
    const pair = cPair.value, entry = num('c-entry');
    if (!Number.isFinite(entry)) return;
    $('c-sl').value = P.fmtPrice(pair, P.priceFromPips(pair, side, entry, num('c-slp') || 0, 'sl'));
    $('c-tp').value = P.fmtPrice(pair, P.priceFromPips(pair, side, entry, num('c-tpp') || 0, 'tp'));
    calc();
  });
  $('c-reset').addEventListener('click', () => {
    cPair.value = 'EUR/USD'; cAcct.value = 'USD'; setSide('buy');
    $('c-bal').value = '10000'; $('c-risk').value = '1'; $('c-lev').value = '30';
    $('c-slp').value = '30'; $('c-tpp').value = '60';
    fillExample(false); calc();
  });

  (function restoreCalc() {
    const s = store.get('calc', null);
    if (s && P.ALL_PAIRS.includes(s.pair) && P.ACCOUNT_CURRENCIES.includes(s.acct)) {
      cPair.value = s.pair; cAcct.value = s.acct; setSide(s.side === 'sell' ? 'sell' : 'buy');
      ['entry', 'sl', 'tp', 'bal', 'risk', 'lev'].forEach((k) => { if (typeof s[k] === 'string') $('c-' + k).value = s[k]; });
      syncConv(false);
      if (typeof s.conv === 'string' && s.conv) $('c-conv').value = s.conv;
    } else { cPair.value = 'EUR/USD'; cAcct.value = 'USD'; fillExample(false); }
    calc();
  })();

  /* -------------------------------------------------------- practice */
  const pType = $('p-type'), pLevel = $('p-level');
  pType.appendChild(el('option', { value: 'mixed', text: 'Mixed (all topics)' }));
  Object.keys(P.GENERATORS).forEach((k) => pType.appendChild(el('option', { value: k, text: P.GENERATORS[k].label })));
  pType.value = store.get('ptype', 'mixed'); if (!pType.value) pType.value = 'mixed';
  pLevel.value = store.get('plevel', 'easy'); if (!pLevel.value) pLevel.value = 'easy';

  const blankStats = () => ({ answered: 0, correct: 0, streak: 0, best: 0, byType: {}, history: [] });
  let stats = Object.assign(blankStats(), store.get('stats', {}));
  let current = null, attempted = false, revealed = false;

  function fmtAnswer(q) {
    if (q.unit === 'price') return q.answer.toFixed(q.decimals);
    if (q.unit === 'pips') return P.fmtNum(q.answer, 1) + ' pips';
    if (q.unit === 'lots') return P.fmtNum(q.answer, 2) + ' lots';
    if (q.unit === 'R') return P.fmtNum(q.answer, 2) + ' (1:' + P.fmtNum(q.answer, 2) + ')';
    return P.fmtMoney(q.answer, q.unit);
  }

  function newQuestion() {
    store.set('ptype', pType.value); store.set('plevel', pLevel.value);
    current = P.makeQuestion(pType.value, pLevel.value);
    attempted = false; revealed = false;
    $('p-tag').textContent = current.typeLabel;
    $('p-lvl').textContent = current.level;
    $('p-q').textContent = current.prompt;
    const g = $('p-given'); g.replaceChildren();
    current.given.forEach((t) => g.appendChild(el('li', { text: t })));
    $('p-ans').value = '';
    $('p-ans').placeholder = current.unit === 'price' ? 'e.g. ' + (current.decimals === 3 ? '150.250' : '1.08500')
      : 'Answer in ' + (current.unit === 'R' ? 'R (e.g. 2)' : current.unit);
    $('p-feedback').replaceChildren();
    $('p-steps').hidden = true; $('p-steps').replaceChildren();
    current.steps.forEach((s) => $('p-steps').appendChild(el('li', { text: s })));
    $('p-check').disabled = false;
    $('p-ans').focus({ preventScroll: true });
  }

  function record(ok) {
    stats.answered++; if (ok) stats.correct++;
    stats.streak = ok ? stats.streak + 1 : 0; stats.best = Math.max(stats.best, stats.streak);
    const t = stats.byType[current.type] || (stats.byType[current.type] = { a: 0, c: 0 });
    t.a++; if (ok) t.c++;
    stats.history.unshift({ ok, label: current.typeLabel, ans: fmtAnswer(current) });
    stats.history = stats.history.slice(0, 8);
    store.set('stats', stats); renderStats();
  }

  function check() {
    if (!current) return;
    const raw = $('p-ans').value, fb = $('p-feedback');
    const v = P.parseAnswer(raw);
    fb.replaceChildren();
    if (!Number.isFinite(v)) { fb.appendChild(el('div', { cls: 'note warn', text: 'Enter a number (e.g. 25, -12.5, 1.08530, 0.28).' })); return; }
    const ok = P.isCorrect(v, current);
    if (!attempted && !revealed) record(ok);
    attempted = true;
    if (ok) {
      fb.appendChild(el('div', { cls: 'note good', text: 'Correct: ' + fmtAnswer(current) + '. Press Enter for the next question.' }));
      $('p-steps').hidden = false; $('p-check').disabled = true;
    } else {
      let hint = 'Not quite. Try again or show the solution.';
      if (Math.abs(v + current.answer) <= Math.max(0.011, Math.abs(current.answer) * 0.01) && current.answer !== 0) hint = 'Right size, wrong sign. Check the trade direction.';
      else if (current.answer !== 0 && [10, 100, 0.1, 0.01].some((m) => Math.abs(v - current.answer * m) <= Math.abs(current.answer * m) * 0.01)) hint = 'Off by a factor of 10. Check the pip size (0.0001 vs 0.01) or the lot units.';
      fb.appendChild(el('div', { cls: 'note bad', text: hint }));
    }
  }

  function reveal() {
    if (!current) return;
    if (!attempted && !revealed) record(false);
    revealed = true;
    $('p-feedback').replaceChildren(el('div', { cls: 'note warn', text: 'Answer: ' + fmtAnswer(current) }));
    $('p-steps').hidden = false; $('p-check').disabled = true;
  }

  function renderStats() {
    const acc = stats.answered ? Math.round(stats.correct / stats.answered * 100) + '%' : '–';
    $('p-stats').replaceChildren(kpi('Answered', String(stats.answered)), kpi('Accuracy', acc),
      kpi('Streak', String(stats.streak)), kpi('Best streak', String(stats.best)));
    const tb = $('p-bytype').querySelector('tbody'); tb.replaceChildren();
    Object.keys(P.GENERATORS).forEach((k) => {
      const t = stats.byType[k];
      tb.appendChild(el('tr', null, [el('td', { text: P.GENERATORS[k].label }),
        el('td', { cls: 'num', text: t ? t.c + '/' + t.a : '–' })]));
    });
    const h = $('p-history'); h.replaceChildren();
    if (!stats.history.length) h.appendChild(el('li', { cls: 'muted', text: 'No answers yet.' }));
    stats.history.forEach((r) => h.appendChild(el('li', { text: (r.ok ? '✓ ' : '✗ ') + r.label + ': ' + r.ans })));
  }

  $('p-new').addEventListener('click', newQuestion);
  pType.addEventListener('change', newQuestion);
  pLevel.addEventListener('change', newQuestion);
  $('p-check').addEventListener('click', check);
  $('p-show').addEventListener('click', reveal);
  $('p-ans').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if ($('p-check').disabled) newQuestion(); else check();
  });
  $('p-reset').addEventListener('click', () => { stats = blankStats(); store.set('stats', stats); renderStats(); });
  renderStats();

  const fromHash = location.hash.slice(1);
  showTab(VIEWS.includes(fromHash) ? fromHash : store.get('tab', 'learn'));
})();
