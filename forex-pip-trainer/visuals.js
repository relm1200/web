/*
 * FXVisuals — SVG candlestick renderer, candlestick-pattern library,
 * market-structure scenario generator and a shared multiple-choice widget.
 * Pure data + DOM helpers; no external libraries.
 */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  /* ---------------------------------------------------------- utils */
  function seededRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rand = (rng, lo, hi) => lo + rng() * (hi - lo);
  const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function svgEl(tag, attrs, text) {
    const n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k]));
    if (text != null) n.textContent = text;
    return n;
  }

  /* -------------------------------------------------------- renderer */
  /**
   * candles: [{o,h,l,c}], opts: { width, height, highlight:[from,to], labels:[{i, v, text, pos, cls}],
   *   lines:[{v, text, cls, from, to}], grid:true, title }
   */
  function renderCandles(svg, candles, opts) {
    opts = opts || {};
    const W = opts.width || 640, H = opts.height || 300;
    const padT = 28, padB = 28, padL = 12, padR = opts.lines && opts.lines.length ? 92 : 12;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.replaceChildren();
    if (opts.title) svg.appendChild(svgEl('title', {}, opts.title));
    let lo = Infinity, hi = -Infinity;
    candles.forEach((k) => { lo = Math.min(lo, k.l); hi = Math.max(hi, k.h + (opts.ghost || 0)); });
    (opts.lines || []).forEach((ln) => { lo = Math.min(lo, ln.v); hi = Math.max(hi, ln.v); });
    const span = (hi - lo) || 1;
    const y = (v) => padT + (hi - v) / span * (H - padT - padB);
    const n = candles.length, slot = (W - padL - padR) / n;
    const x = (i) => padL + slot * (i + 0.5);
    const bw = Math.max(3, Math.min(26, slot * 0.62));

    if (opts.grid !== false) {
      for (let g = 0; g <= 4; g++) {
        const gy = padT + g * (H - padT - padB) / 4;
        svg.appendChild(svgEl('line', { x1: padL, x2: W - padR, y1: gy, y2: gy, class: 'fx-grid' }));
      }
    }
    if (opts.highlight) {
      const [a, b] = opts.highlight;
      svg.appendChild(svgEl('rect', { x: x(a) - slot / 2 + 1, y: 6, width: slot * (b - a + 1) - 2, height: H - 12, rx: 10, class: 'fx-hl' }));
    }
    (opts.lines || []).forEach((ln) => {
      const x1 = ln.from != null ? x(ln.from) - slot / 2 : padL, x2 = ln.to != null ? x(ln.to) + slot / 2 : W - padR;
      svg.appendChild(svgEl('line', { x1, x2, y1: y(ln.v), y2: y(ln.v), class: 'fx-level ' + (ln.cls || '') }));
      if (ln.text) svg.appendChild(svgEl('text', { x: W - padR + 6, y: y(ln.v) + 4, class: 'fx-level-text ' + (ln.cls || '') }, ln.text));
    });
    candles.forEach((k, i) => {
      const bull = k.c >= k.o, cls = bull ? 'fx-bull' : 'fx-bear';
      const top = y(Math.max(k.o, k.c)), bot = y(Math.min(k.o, k.c));
      svg.appendChild(svgEl('line', { x1: x(i), x2: x(i), y1: y(k.h), y2: y(k.l), class: 'fx-wick ' + cls }));
      svg.appendChild(svgEl('rect', { x: x(i) - bw / 2, y: top, width: bw, height: Math.max(1.5, bot - top), rx: Math.min(2, bw / 6), class: 'fx-body ' + cls }));
    });
    if (opts.ghost) { // hidden ask: bid + spread above each candle's high
      candles.forEach((k, i) => {
        svg.appendChild(svgEl('line', { x1: x(i) - bw / 2, x2: x(i) + bw / 2, y1: y(k.h + opts.ghost), y2: y(k.h + opts.ghost), class: 'fx-ask' }));
        svg.appendChild(svgEl('line', { x1: x(i), x2: x(i), y1: y(k.h), y2: y(k.h + opts.ghost), class: 'fx-ask fx-ask-dash' }));
      });
    }
    (opts.labels || []).forEach((lb) => {
      const above = lb.pos !== 'below';
      const ly = above ? y(lb.v) - 10 : y(lb.v) + 19;
      const t = svgEl('text', { x: x(lb.i), y: ly, 'text-anchor': 'middle', class: 'fx-label ' + (lb.cls || '') }, lb.text);
      svg.appendChild(t);
    });
    return svg;
  }

  /* ---------------------------------------------- candlestick library */
  const SIGNALS = {
    bullRev: 'Bullish reversal', bearRev: 'Bearish reversal', indecision: 'Indecision',
    bullCont: 'Bullish continuation', bearCont: 'Bearish continuation',
  };
  // OHLC in abstract units; the first candle opens at 0. trend = required prior trend.
  const PATTERNS = [
    { id: 'hammer', name: 'Hammer', group: 1, trend: 'down', signal: 'bullRev',
      c: [[0, 0.15, -2.7, 0.8]],
      spot: 'Small body at the top of the range, lower wick at least twice the body, little or no upper wick. Appears after a decline.',
      means: 'Sellers pushed price down hard, but buyers drove it back up before the close. Selling pressure may be exhausted.',
      confirm: 'A bullish candle closing above the hammer\'s high. Best at a support level.' },
    { id: 'hanging-man', name: 'Hanging Man', group: 1, trend: 'up', signal: 'bearRev',
      c: [[0, 0.15, -2.7, -0.7]],
      spot: 'Same shape as a hammer (small body on top, long lower wick) but it appears after a rally.',
      means: 'Sellers managed a deep intrabar sell-off at the top of an uptrend. It is an early warning that buyers are tiring.',
      confirm: 'A bearish candle closing below the hanging man\'s body. Context separates it from a hammer.' },
    { id: 'inverted-hammer', name: 'Inverted Hammer', group: 1, trend: 'down', signal: 'bullRev',
      c: [[0, 2.8, -0.15, 0.7]],
      spot: 'Small body at the bottom, long upper wick, almost no lower wick, after a downtrend.',
      means: 'Buyers tested higher prices for the first time in a while. Rejected for now, but demand is appearing.',
      confirm: 'Needs a strong bullish follow-through candle.' },
    { id: 'shooting-star', name: 'Shooting Star', group: 1, trend: 'up', signal: 'bearRev',
      c: [[0, 2.8, -0.85, -0.7]],
      spot: 'Small body near the low, long upper wick (2× body or more), after an uptrend.',
      means: 'Buyers spiked price higher but sellers slammed it back down. A rejection of higher prices, often at resistance.',
      confirm: 'A bearish candle closing below the star\'s body.' },
    { id: 'doji', name: 'Doji', group: 1, trend: 'none', signal: 'indecision',
      c: [[0, 1.4, -1.4, 0.03]],
      spot: 'Open and close are (almost) equal, so the body is a thin line with wicks on both sides.',
      means: 'A tug-of-war with no winner. After a long trend it can warn of a pause or reversal.',
      confirm: 'Wait for the next candle to show which side takes control.' },
    { id: 'dragonfly', name: 'Dragonfly Doji', group: 1, trend: 'down', signal: 'bullRev',
      c: [[0, 0.05, -2.6, 0.02]],
      spot: 'A doji with a long lower wick and open/close at the high: a "T" shape.',
      means: 'Sellers drove price down, buyers returned it all the way to the open. Bullish when found at support after a decline.',
      confirm: 'A bullish close above the dragonfly\'s high.' },
    { id: 'gravestone', name: 'Gravestone Doji', group: 1, trend: 'up', signal: 'bearRev',
      c: [[0, 2.6, -0.05, -0.02]],
      spot: 'A doji with a long upper wick and open/close at the low: an upside-down "T".',
      means: 'Buyers pushed higher, sellers returned price to the open. Bearish at resistance after a rally.',
      confirm: 'A bearish close below the gravestone\'s low.' },
    { id: 'spinning-top', name: 'Spinning Top', group: 1, trend: 'none', signal: 'indecision',
      c: [[0, 1.8, -1.3, 0.5]],
      spot: 'Small body in the middle with upper and lower wicks of similar length, longer than the body.',
      means: 'Neither buyers nor sellers are in control. Momentum is slowing.',
      confirm: 'Treat as a pause; act on the breakout of its high or low.' },
    { id: 'bull-marubozu', name: 'Bullish Marubozu', group: 1, trend: 'up', signal: 'bullCont',
      c: [[0, 3.6, 0, 3.6]],
      spot: 'A long bullish body with no (or tiny) wicks: opens at the low, closes at the high.',
      means: 'Buyers controlled every moment of the session. Strong momentum that often continues.',
      confirm: 'Look for shallow pullbacks that hold above the candle\'s midpoint.' },
    { id: 'bear-marubozu', name: 'Bearish Marubozu', group: 1, trend: 'down', signal: 'bearCont',
      c: [[0, 0, -3.6, -3.6]],
      spot: 'A long bearish body with no wicks: opens at the high, closes at the low.',
      means: 'Sellers dominated the whole session. Strong downside momentum.',
      confirm: 'Weak bounces that fail below the candle\'s midpoint.' },
    { id: 'bull-engulfing', name: 'Bullish Engulfing', group: 2, trend: 'down', signal: 'bullRev',
      c: [[0, 0.2, -1.3, -1.1], [-1.3, 1.0, -1.5, 0.7]],
      spot: 'A small bearish candle followed by a larger bullish candle whose body completely covers the first body.',
      means: 'Buyers overpowered all of the previous session\'s selling. A strong reversal signal at support.',
      confirm: 'Next candle holds above the engulfing candle\'s midpoint.' },
    { id: 'bear-engulfing', name: 'Bearish Engulfing', group: 2, trend: 'up', signal: 'bearRev',
      c: [[0, 1.3, -0.2, 1.1], [1.3, 1.5, -1.0, -0.4]],
      spot: 'A small bullish candle followed by a larger bearish candle whose body swallows the first body.',
      means: 'Sellers wiped out the prior session\'s buying. A strong reversal signal at resistance.',
      confirm: 'Next candle stays below the engulfing candle\'s midpoint.' },
    { id: 'piercing', name: 'Piercing Line', group: 2, trend: 'down', signal: 'bullRev',
      c: [[0, 0.2, -2.4, -2.2], [-2.5, -0.6, -2.8, -0.8]],
      spot: 'A long bearish candle, then a bullish candle that opens at or below the prior close and closes above the middle of the first body.',
      means: 'Buyers recovered more than half of the previous loss.',
      confirm: 'A close above the first candle\'s open makes it much stronger.' },
    { id: 'dark-cloud', name: 'Dark Cloud Cover', group: 2, trend: 'up', signal: 'bearRev',
      c: [[0, 2.4, -0.2, 2.2], [2.5, 2.8, 0.6, 0.8]],
      spot: 'A long bullish candle, then a bearish candle opening at or above the prior close and closing below the middle of the first body.',
      means: 'Sellers erased more than half of the previous gain. The mirror image of the piercing line.',
      confirm: 'A follow-up close below the first candle\'s open.' },
    { id: 'bull-harami', name: 'Bullish Harami', group: 2, trend: 'down', signal: 'bullRev',
      c: [[0, 0.2, -3.0, -2.8], [-2.2, -1.0, -2.4, -1.2]],
      spot: 'A long bearish candle followed by a small bullish body that sits entirely inside the first body ("harami" means pregnant).',
      means: 'Selling momentum has stalled. A weaker signal than engulfing.',
      confirm: 'Break above the first candle\'s high (the "mother" candle).' },
    { id: 'bear-harami', name: 'Bearish Harami', group: 2, trend: 'up', signal: 'bearRev',
      c: [[0, 3.0, -0.2, 2.8], [2.2, 2.4, 1.0, 1.2]],
      spot: 'A long bullish candle followed by a small bearish body inside the first body.',
      means: 'Buying momentum has stalled near the top.',
      confirm: 'Break below the mother candle\'s low.' },
    { id: 'tweezer-bottom', name: 'Tweezer Bottom', group: 2, trend: 'down', signal: 'bullRev',
      c: [[0, 0.2, -2.0, -1.5], [-1.5, 0.2, -2.0, -0.1]],
      spot: 'Two candles with matching lows after a decline, usually bearish then bullish.',
      means: 'The same price was rejected twice: a short-term floor (support).',
      confirm: 'Price holds above the shared low.' },
    { id: 'tweezer-top', name: 'Tweezer Top', group: 2, trend: 'up', signal: 'bearRev',
      c: [[0, 2.0, -0.2, 1.5], [1.5, 2.0, -0.2, 0.1]],
      spot: 'Two candles with matching highs after a rally, usually bullish then bearish.',
      means: 'The same price was rejected twice: a short-term ceiling (resistance).',
      confirm: 'Price stays below the shared high.' },
    { id: 'morning-star', name: 'Morning Star', group: 3, trend: 'down', signal: 'bullRev',
      c: [[0, 0.2, -3.0, -2.8], [-3.1, -2.6, -3.6, -3.2], [-2.9, -0.4, -3.0, -0.6]],
      spot: 'Long bearish candle, a small "star" candle that gaps or sits lower, then a long bullish candle closing well into the first body.',
      means: 'Selling, then hesitation, then buyers taking over. A classic three-step bottom.',
      confirm: 'The third candle should close above the midpoint of the first.' },
    { id: 'evening-star', name: 'Evening Star', group: 3, trend: 'up', signal: 'bearRev',
      c: [[0, 3.0, -0.2, 2.8], [3.1, 3.6, 2.6, 3.2], [2.9, 3.0, 0.4, 0.6]],
      spot: 'Long bullish candle, a small star candle at the top, then a long bearish candle closing deep into the first body.',
      means: 'Buying, then hesitation, then sellers taking over. A classic three-step top.',
      confirm: 'The third candle should close below the midpoint of the first.' },
    { id: 'three-soldiers', name: 'Three White Soldiers', group: 3, trend: 'down', signal: 'bullRev',
      c: [[0, 1.6, -0.1, 1.4], [1.1, 2.9, 1.0, 2.7], [2.4, 4.2, 2.3, 4.0]],
      spot: 'Three long bullish candles in a row, each opening inside the previous body and closing near its high.',
      means: 'Steady, sustained buying after a decline. A strong bullish reversal.',
      confirm: 'Watch for overextension; small upper wicks are best.' },
    { id: 'three-crows', name: 'Three Black Crows', group: 3, trend: 'up', signal: 'bearRev',
      c: [[0, 0.1, -1.6, -1.4], [-1.1, -1.0, -2.9, -2.7], [-2.4, -2.3, -4.2, -4.0]],
      spot: 'Three long bearish candles in a row, each opening inside the previous body and closing near its low.',
      means: 'Steady, sustained selling after a rally. A strong bearish reversal.',
      confirm: 'Small lower wicks show sellers closed at the lows.' },
  ];

  /** Builds context candles + the pattern, returns { candles, highlight }. */
  function patternChart(p, rng, ctxLen) {
    rng = rng || Math.random;
    ctxLen = ctxLen || 7;
    const scale = rand(rng, 0.9, 1.1);
    const ctx = [];
    let level = 0;
    for (let k = 0; k < ctxLen; k++) {
      let dir;
      if (p.trend === 'down') dir = rng() < 0.8 ? -1 : 1;
      else if (p.trend === 'up') dir = rng() < 0.8 ? 1 : -1;
      else dir = rng() < 0.5 ? -1 : 1;
      const size = (p.trend === 'none' ? rand(rng, 0.3, 0.9) : rand(rng, 0.5, 1.2)) * (dir === (p.trend === 'up' ? 1 : -1) ? 1 : 0.55);
      const o = level, c = level + dir * size;
      ctx.push({ o, c, h: Math.max(o, c) + rand(rng, 0.05, 0.4), l: Math.min(o, c) - rand(rng, 0.05, 0.4) });
      level = c;
      if (p.trend === 'none' && Math.abs(level) > 1.2) level *= 0.4;
    }
    const off = level - p.c[0][0] * scale;
    const pat = p.c.map((k) => ({ o: k[0] * scale + off, h: k[1] * scale + off, l: k[2] * scale + off, c: k[3] * scale + off }));
    return { candles: ctx.concat(pat), highlight: [ctx.length, ctx.length + pat.length - 1] };
  }

  /* -------------------------------------------- market structure */
  const STRUCTURES = {
    up: { name: 'Uptrend', short: 'Higher highs + higher lows', side: 'Buyers\' territory',
      text: 'Each swing high beats the last (HH) and each pullback holds above the previous low (HL). Look for buys on pullbacks to support or a higher low.' },
    down: { name: 'Downtrend', short: 'Lower highs + lower lows', side: 'Sellers\' territory',
      text: 'Each rally fails below the last high (LH) and each drop breaks the previous low (LL). Look for sells on rallies to resistance or a lower high.' },
    range: { name: 'Range', short: 'Sideways between support and resistance', side: 'Neither side in control',
      text: 'Highs stall at the same ceiling (resistance) and lows bounce from the same floor (support). Trade the edges or wait for a breakout.' },
    chochUp: { name: 'Bullish change of character', short: 'Downtrend breaks above its last lower high', side: 'Control shifting to buyers',
      text: 'The first sign a downtrend may be ending: price closes above the most recent lower high. The next higher low is often the entry area.' },
    chochDown: { name: 'Bearish change of character', short: 'Uptrend breaks below its last higher low', side: 'Control shifting to sellers',
      text: 'The first sign an uptrend may be ending: price closes below the most recent higher low. Prepare for a sell on the next lower high.' },
  };

  function swingPoints(type, rng) {
    const pts = [];
    const leg = () => rand(rng, 3, 5);
    if (type === 'up' || type === 'down') {
      const s = type === 'up' ? 1 : -1;
      let v = 0; pts.push(v);
      for (let i = 0; i < 7; i++) { // impulse then smaller retracement
        v += (i % 2 === 0 ? s * leg() : -s * leg() * rand(rng, 0.4, 0.7));
        pts.push(v);
      }
    } else if (type === 'range') {
      const R = rand(rng, 4, 5.5);
      pts.push(R * 0.5);
      for (let i = 0; i < 7; i++) pts.push(i % 2 === 0 ? rand(rng, -0.25, 0.25) : R + rand(rng, -0.25, 0.25));
    } else {
      const s = type === 'chochDown' ? 1 : -1; // prior trend direction
      let v = 0; pts.push(v);
      for (let i = 0; i < 5; i++) { v += (i % 2 === 0 ? s * leg() : -s * leg() * rand(rng, 0.4, 0.65)); pts.push(v); }
      // pts: start, H1, L1, H2(HH), L2(HL), H3(HH) for uptrend case; then break below L2
      const lastSwingAgainst = pts[pts.length - 2];
      pts.push(lastSwingAgainst - s * rand(rng, 1.2, 2.2));
    }
    return pts;
  }

  function labelSwings(type, pts) {
    // pts alternate low/high (or high/low). Return labels per point index >= 1.
    const labels = [];
    for (let i = 1; i < pts.length; i++) {
      const isHigh = pts[i] > pts[i - 1];
      let prevSame = null;
      for (let j = i - 2; j >= 0; j -= 2) { prevSame = pts[j]; break; }
      let text;
      if (type === 'range') text = isHigh ? 'R' : 'S';
      else if (i < 2 || prevSame == null || i === 1) text = isHigh ? 'H' : 'L';
      else text = isHigh ? (pts[i] > prevSame ? 'HH' : 'LH') : (pts[i] > prevSame ? 'HL' : 'LL');
      labels.push({ idx: i, isHigh, text });
    }
    if (labels.length) {
      // the first swing has nothing to compare against
      labels[0].text = type === 'range' ? labels[0].text : (labels[0].isHigh ? 'H' : 'L');
    }
    return labels;
  }

  function structureChart(type, rng) {
    rng = rng || Math.random;
    const pts = swingPoints(type, rng);
    const candles = [];
    const pivotIdx = [0];
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1], b = pts[s], n = randInt(rng, 3, 5);
      const amp = Math.abs(b - a);
      for (let k = 1; k <= n; k++) {
        const prev = candles.length ? candles[candles.length - 1].c : a;
        const target = a + (b - a) * (k / n) + (k < n ? rand(rng, -0.18, 0.18) * amp : 0);
        const o = prev, c = target;
        candles.push({ o, c, h: Math.max(o, c) + rand(rng, 0.05, 0.3), l: Math.min(o, c) - rand(rng, 0.05, 0.3) });
      }
      // make the pivot candle's wick the swing extreme
      const last = candles[candles.length - 1];
      if (b > a) last.h = Math.max(last.h, b + rand(rng, 0.1, 0.3)); else last.l = Math.min(last.l, b - rand(rng, 0.1, 0.3));
      pivotIdx.push(candles.length - 1);
    }
    const labels = labelSwings(type, pts).map((lb) => {
      const k = candles[pivotIdx[lb.idx]];
      return { i: pivotIdx[lb.idx], v: lb.isHigh ? k.h : k.l, text: lb.text, pos: lb.isHigh ? 'above' : 'below',
        cls: /HH|HL/.test(lb.text) ? 'up' : /LH|LL/.test(lb.text) ? 'down' : '' , isHigh: lb.isHigh };
    });
    const lines = [];
    if (type === 'range') {
      const highs = labels.filter((l) => l.isHigh).map((l) => l.v), lows = labels.filter((l) => !l.isHigh).map((l) => l.v);
      lines.push({ v: highs.reduce((a, b) => a + b, 0) / highs.length, text: 'Resistance', cls: 'down' });
      lines.push({ v: lows.reduce((a, b) => a + b, 0) / lows.length, text: 'Support', cls: 'up' });
    }
    if (type === 'chochUp' || type === 'chochDown') {
      const broken = labels[labels.length - 3]; // the last swing against the old trend
      lines.push({ v: broken.v, text: 'CHoCH', cls: type === 'chochUp' ? 'up' : 'down', from: broken.i });
      labels[labels.length - 1].text = type === 'chochUp' ? 'Break ↑' : 'Break ↓';
    }
    return { candles, labels, lines, type };
  }

  /* -------------------------------------------- multiple-choice widget */
  /**
   * mcq(container, { options:[text], correct:index, onAnswer(ok, idx), explain: Node|string })
   * Renders option buttons with keyboard 1–4 support while the container is visible.
   */
  function mcq(container, q) {
    container.replaceChildren();
    const list = document.createElement('div');
    list.className = 'mcq';
    let done = false;
    const btns = q.options.map((t, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'mcq-opt';
      const k = document.createElement('span'); k.className = 'mcq-key'; k.textContent = String.fromCharCode(65 + i);
      const s = document.createElement('span'); s.textContent = t;
      b.append(k, s);
      b.addEventListener('click', () => choose(i));
      list.appendChild(b);
      return b;
    });
    const fb = document.createElement('div'); fb.className = 'mcq-feedback'; fb.setAttribute('aria-live', 'polite');
    container.append(list, fb);
    function choose(i) {
      if (done) return;
      done = true;
      const ok = i === q.correct;
      btns.forEach((b, j) => {
        b.disabled = true;
        if (j === q.correct) b.classList.add('is-correct');
        else if (j === i) b.classList.add('is-wrong');
        else b.classList.add('is-dim');
      });
      const head = document.createElement('div');
      head.className = 'mcq-verdict ' + (ok ? 'good' : 'bad');
      head.textContent = ok ? 'Correct' : 'Not quite. The answer is ' + String.fromCharCode(65 + q.correct) + ': ' + q.options[q.correct];
      fb.appendChild(head);
      if (q.explain) {
        const ex = document.createElement('div'); ex.className = 'mcq-explain';
        if (typeof q.explain === 'string') ex.textContent = q.explain; else ex.appendChild(q.explain);
        fb.appendChild(ex);
      }
      if (q.onAnswer) q.onAnswer(ok, i);
    }
    return { choose, isDone: () => done, buttons: btns };
  }

  root.FXVisuals = { seededRng, shuffle, rand, randInt, renderCandles, PATTERNS, SIGNALS, patternChart,
    STRUCTURES, structureChart, swingPoints, labelSwings, mcq };
})(typeof self !== 'undefined' ? self : this);
