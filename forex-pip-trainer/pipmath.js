/*
 * PipMath — pure Forex pip / lot / P&L / position-size calculations and
 * practice-question generators. No DOM access; works in the browser
 * (window.PipMath) and in Node (require('./pipmath.js')) for testing.
 *
 * Conventions used throughout:
 *  - A pip is 0.0001 for most pairs and 0.01 when the quote currency is JPY.
 *    Prices are quoted to one extra digit (a "pipette" = 1/10 pip).
 *  - Lot sizes: standard 100,000 units, mini 10,000, micro 1,000, nano 100.
 *  - Pip value is earned in the QUOTE currency, then converted to the
 *    account currency.
 *  - Exchange rates in practice questions are a randomised snapshot for
 *    training only. They are not live market prices.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PipMath = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LOT_UNITS = { standard: 100000, mini: 10000, micro: 1000, nano: 100 };

  // Market quoting priority: the higher-priority currency is the base.
  const PRIORITY = ['EUR', 'GBP', 'AUD', 'NZD', 'USD', 'CAD', 'CHF', 'JPY'];

  // Reference USD value of one unit of each currency (practice snapshot).
  const REF_USD_PER = {
    USD: 1, EUR: 1.08, GBP: 1.27, AUD: 0.66, NZD: 0.6,
    JPY: 1 / 150, CHF: 1 / 0.88, CAD: 1 / 1.36,
  };

  const PAIRS = {
    easy: ['EUR/USD', 'GBP/USD', 'AUD/USD', 'NZD/USD'],
    medium: ['EUR/USD', 'GBP/USD', 'AUD/USD', 'USD/JPY', 'USD/CHF', 'USD/CAD'],
    hard: ['EUR/GBP', 'EUR/JPY', 'GBP/JPY', 'AUD/JPY', 'EUR/CHF', 'GBP/CHF',
      'AUD/CAD', 'EUR/AUD', 'CAD/JPY', 'USD/JPY', 'USD/CAD', 'GBP/USD'],
  };
  const ALL_PAIRS = Array.from(new Set([].concat(PAIRS.easy, PAIRS.medium, PAIRS.hard)));
  const ACCOUNT_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF'];

  /* ------------------------------------------------------------ helpers */

  // Sign-symmetric decimal rounding that tolerates binary float noise.
  function round(x, d) {
    const f = Math.pow(10, d);
    const s = x < 0 ? -1 : 1;
    return (s * Math.round(Math.abs(x) * f * (1 + 1e-12))) / f;
  }
  function floorTo(x, d) {
    const f = Math.pow(10, d);
    return Math.floor(x * f * (1 + 1e-12)) / f;
  }
  function parsePair(pair) {
    const m = /^([A-Z]{3})\/([A-Z]{3})$/.exec(String(pair).trim().toUpperCase());
    if (!m) throw new Error('Invalid pair: ' + pair);
    return { base: m[1], quote: m[2] };
  }
  function pipSize(pair) { return parsePair(pair).quote === 'JPY' ? 0.01 : 0.0001; }
  function priceDecimals(pair) { return parsePair(pair).quote === 'JPY' ? 3 : 5; }
  function sideSign(side) {
    if (side !== 'buy' && side !== 'sell') throw new Error('Side must be buy or sell');
    return side === 'buy' ? 1 : -1;
  }
  function marketPairName(a, b) {
    return PRIORITY.indexOf(a) < PRIORITY.indexOf(b) ? a + '/' + b : b + '/' + a;
  }
  function crossPrice(pair, usdPer) {
    const p = parsePair(pair);
    return round(usdPer[p.base] / usdPer[p.quote], priceDecimals(pair));
  }

  /* ------------------------------------------------------- core maths */

  /** Signed pip distance from `from` to `to` (positive if `to` is higher). */
  function pipsBetween(pair, from, to) {
    return round((to - from) / pipSize(pair), 1);
  }

  /** Pips gained (+) or lost (−) on a trade, accounting for direction. */
  function tradePips(pair, side, entry, exit) {
    return round(sideSign(side) * (exit - entry) / pipSize(pair), 1);
  }

  /** Price `pips` away from entry, on the profit ('tp') or loss ('sl') side. */
  function priceFromPips(pair, side, entry, pips, kind) {
    const dir = kind === 'tp' ? sideSign(side) : -sideSign(side);
    return round(entry + dir * pips * pipSize(pair), priceDecimals(pair));
  }

  /**
   * Rate that turns one unit of the pair's QUOTE currency into the account
   * currency. Returns { rate, how, refPair, refPrice }.
   *   - quote == account  → 1
   *   - base  == account  → 1 / price of the traded pair
   *   - otherwise         → via the market pair quote/account (refPair)
   */
  function quoteToAccount(pair, price, account, usdPer) {
    const p = parsePair(pair);
    if (p.quote === account) return { rate: 1, how: 'same' };
    if (p.base === account) return { rate: 1 / price, how: 'inverse', refPair: pair, refPrice: price };
    const refPair = marketPairName(p.quote, account);
    const refPrice = crossPrice(refPair, usdPer || REF_USD_PER);
    const rate = refPair.indexOf(p.quote) === 0 ? refPrice : 1 / refPrice;
    return { rate, how: refPair.indexOf(p.quote) === 0 ? 'multiply' : 'divide', refPair, refPrice };
  }

  /** Same as quoteToAccount but with an explicit user-supplied cross rate. */
  function quoteToAccountManual(pair, price, account, refPrice) {
    const p = parsePair(pair);
    if (p.quote === account) return { rate: 1, how: 'same' };
    if (p.base === account) return { rate: 1 / price, how: 'inverse', refPair: pair, refPrice: price };
    const refPair = marketPairName(p.quote, account);
    const rate = refPair.indexOf(p.quote) === 0 ? refPrice : 1 / refPrice;
    return { rate, how: refPair.indexOf(p.quote) === 0 ? 'multiply' : 'divide', refPair, refPrice };
  }

  /** Value of one pip, in account currency, for `units` of the pair. */
  function pipValue(pair, units, conversionRate) {
    return pipSize(pair) * units * conversionRate;
  }

  /** Profit (+) / loss (−) in account currency. */
  function profitLoss(pair, side, entry, exit, units, conversionRate) {
    return sideSign(side) * (exit - entry) * units * conversionRate;
  }

  /**
   * Position size for a fixed-fractional risk.
   * Returns exact lots and lots floored to the 0.01 broker step.
   */
  function positionSize(balance, riskPct, stopPips, pipValuePerStdLot) {
    if (stopPips <= 0) throw new Error('Stop loss must be greater than 0 pips');
    const riskAmount = balance * riskPct / 100;
    const exactLots = riskAmount / (stopPips * pipValuePerStdLot);
    return { riskAmount, exactLots, lots: floorTo(exactLots, 2) };
  }

  function riskReward(slPips, tpPips) { return slPips > 0 ? tpPips / slPips : NaN; }

  /** Margin required in account currency. baseToAccount converts 1 base unit. */
  function margin(units, baseToAccount, leverage) { return units * baseToAccount / leverage; }

  function baseToAccount(pair, price, account, quoteRate) {
    const p = parsePair(pair);
    if (p.base === account) return 1;
    return price * quoteRate; // base→quote (price) then quote→account
  }

  /* --------------------------------------------- answer checking */

  function parseAnswer(text) {
    if (text == null) return NaN;
    const cleaned = String(text).replace(/[\u2212\u2012\u2013\u2014]/g, '-').replace(/[,\s$€£¥]/g, '').replace(/^\+/, '').replace(/(lots?|pips?)$/i, '');
    if (!/^-?\d*\.?\d+$/.test(cleaned)) return NaN;
    return Number(cleaned);
  }

  function isCorrect(given, question) {
    const v = typeof given === 'number' ? given : parseAnswer(given);
    if (!Number.isFinite(v)) return false;
    const t = question.tolerance;
    const allowed = Math.max(t.abs || 0, Math.abs(question.answer) * (t.rel || 0));
    return Math.abs(v - question.answer) <= allowed + 1e-9;
  }

  /* --------------------------------------------- question generators */

  function rngPick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
  function rngInt(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }

  /** Seeded PRNG (mulberry32) so question sets are reproducible in tests. */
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

  /** Randomise each currency's USD value by up to ±3 % around the reference. */
  function randomMarket(rng) {
    const m = {};
    Object.keys(REF_USD_PER).forEach(function (c) {
      m[c] = c === 'USD' ? 1 : REF_USD_PER[c] * (1 + (rng() - 0.5) * 0.06);
    });
    return m;
  }

  function fmtNum(x, d) {
    return Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtPrice(pair, x) { return Number(x).toFixed(priceDecimals(pair)); }
  function fmtMoney(x, ccy) {
    const d = ccy === 'JPY' ? 0 : 2;
    return (x < 0 ? '−' : '') + fmtNum(Math.abs(x), d) + ' ' + ccy;
  }

  function pickLots(rng, level) {
    if (level === 'easy') return rngPick(rng, [1, 2, 3, 5]);
    if (level === 'medium') return rngPick(rng, [0.1, 0.5, 1, 1.5, 2, 0.25, 0.05]);
    return rngPick(rng, [0.03, 0.15, 0.37, 0.8, 1.25, 2.4, 3.6]);
  }
  function pickPips(rng, level) {
    if (level === 'easy') return rngInt(rng, 2, 20) * 5;
    if (level === 'medium') return rngInt(rng, 8, 150);
    return round(rngInt(rng, 50, 2500) / 10, 1);
  }

  function contextFor(rng, level) {
    const market = randomMarket(rng);
    const pair = rngPick(rng, PAIRS[level]);
    const account = level === 'hard' ? rngPick(rng, ['USD', 'USD', 'EUR', 'GBP']) : 'USD';
    const price = crossPrice(pair, market);
    return { market, pair, account, price };
  }

  function conversionText(pair, conv, account) {
    if (conv.how === 'same') return 'Quote currency is ' + account + ', so no conversion is needed (rate = 1).';
    if (conv.how === 'inverse') return 'Base currency is ' + account + ': divide by the ' + pair + ' price (' +
      fmtPrice(pair, conv.refPrice) + '), i.e. × ' + fmtNum(conv.rate, 6) + '.';
    return 'Convert ' + parsePair(pair).quote + ' → ' + account + ' with ' + conv.refPair + ' = ' +
      fmtPrice(conv.refPair, conv.refPrice) + ' (' + (conv.how === 'multiply' ? 'multiply' : 'divide') +
      '), i.e. × ' + fmtNum(conv.rate, 6) + '.';
  }
  function conversionGiven(conv) {
    return conv.how === 'multiply' || conv.how === 'divide'
      ? [conv.refPair + ' = ' + fmtPrice(conv.refPair, conv.refPrice) + ' (for currency conversion)']
      : [];
  }

  const GENERATORS = {
    pipCount: {
      label: 'Count pips between two prices',
      make: function (rng, level) {
        const c = contextFor(rng, level);
        const side = rngPick(rng, ['buy', 'sell']);
        const pips = pickPips(rng, level) * (rng() < 0.4 ? -1 : 1);
        const entry = c.price;
        const exit = round(entry + sideSign(side) * pips * pipSize(c.pair), priceDecimals(c.pair));
        const ans = tradePips(c.pair, side, entry, exit);
        const ps = pipSize(c.pair);
        return {
          prompt: 'You ' + side + ' ' + c.pair + ' at ' + fmtPrice(c.pair, entry) + ' and close at ' +
            fmtPrice(c.pair, exit) + '. How many pips did you gain or lose? (use − for a loss)',
          given: ['Pip size for ' + c.pair + ' = ' + ps],
          answer: ans, unit: 'pips', tolerance: { abs: 0.1 },
          steps: [
            'Pip size: ' + c.pair + (ps === 0.01 ? ' has JPY as quote → 0.01.' : ' → 0.0001.'),
            'Price change: ' + fmtPrice(c.pair, exit) + ' − ' + fmtPrice(c.pair, entry) + ' = ' +
              fmtNum(exit - entry, priceDecimals(c.pair)) + '.',
            (side === 'buy' ? 'Buy: profit when price rises, so keep the sign.' : 'Sell: profit when price falls, so flip the sign.'),
            'Pips = ' + (side === 'sell' ? '−' : '') + '(' + fmtNum(exit - entry, priceDecimals(c.pair)) + ') ÷ ' + ps +
              ' = ' + fmtNum(ans, 1) + ' pips.',
          ],
        };
      },
    },

    pipValue: {
      label: 'Pip value for a lot size',
      make: function (rng, level) {
        const c = contextFor(rng, level);
        const lots = pickLots(rng, level);
        const units = lots * LOT_UNITS.standard;
        const conv = quoteToAccount(c.pair, c.price, c.account, c.market);
        const ans = pipValue(c.pair, units, conv.rate);
        const q = parsePair(c.pair).quote;
        return {
          prompt: 'What is the value of 1 pip on ' + lots + ' lot(s) of ' + c.pair + ' at ' +
            fmtPrice(c.pair, c.price) + ', in ' + c.account + '?',
          given: ['1 standard lot = 100,000 units'].concat(conversionGiven(conv)),
          answer: ans, unit: c.account, tolerance: { rel: 0.01, abs: c.account === 'JPY' ? 1 : 0.01 },
          steps: [
            'Units = ' + lots + ' × 100,000 = ' + fmtNum(units, 0) + '.',
            'Pip value in ' + q + ' = pip size × units = ' + pipSize(c.pair) + ' × ' + fmtNum(units, 0) +
              ' = ' + fmtNum(pipSize(c.pair) * units, 2) + ' ' + q + '.',
            conversionText(c.pair, conv, c.account),
            'Pip value = ' + fmtMoney(ans, c.account) + ' per pip.',
          ],
        };
      },
    },

    profitLoss: {
      label: 'Profit / loss of a closed trade',
      make: function (rng, level) {
        const c = contextFor(rng, level);
        const side = rngPick(rng, ['buy', 'sell']);
        const lots = pickLots(rng, level);
        const units = lots * LOT_UNITS.standard;
        const pips = pickPips(rng, level) * (rng() < 0.45 ? -1 : 1);
        const entry = c.price;
        const exit = round(entry + sideSign(side) * pips * pipSize(c.pair), priceDecimals(c.pair));
        const conv = quoteToAccount(c.pair, exit, c.account, c.market);
        const tp = tradePips(c.pair, side, entry, exit);
        const pv = pipValue(c.pair, units, conv.rate);
        const ans = profitLoss(c.pair, side, entry, exit, units, conv.rate);
        return {
          prompt: side.charAt(0).toUpperCase() + side.slice(1) + ' ' + lots + ' lot(s) of ' + c.pair + ' at ' +
            fmtPrice(c.pair, entry) + ', closed at ' + fmtPrice(c.pair, exit) + '. Profit or loss in ' +
            c.account + '? (use − for a loss)',
          given: ['Convert at the exit price'].concat(conversionGiven(conv)),
          answer: ans, unit: c.account, tolerance: { rel: 0.01, abs: c.account === 'JPY' ? 50 : 0.5 },
          steps: [
            'Pips = ' + fmtNum(tp, 1) + ' (' + side + ': ' + (side === 'buy' ? 'exit − entry' : 'entry − exit') + ', ÷ ' + pipSize(c.pair) + ').',
            'Pip value: ' + pipSize(c.pair) + ' × ' + fmtNum(units, 0) + ' units = ' +
              fmtNum(pipSize(c.pair) * units, 2) + ' ' + parsePair(c.pair).quote + '. ' + conversionText(c.pair, conv, c.account),
            'Pip value = ' + fmtMoney(pv, c.account) + '.',
            'P/L = ' + fmtNum(tp, 1) + ' × ' + fmtNum(pv, 4) + ' = ' + fmtMoney(ans, c.account) + '.',
          ],
        };
      },
    },

    positionSize: {
      label: 'Position size from risk %',
      make: function (rng, level) {
        const c = contextFor(rng, level);
        const balance = rngPick(rng, level === 'easy' ? [1000, 5000, 10000, 20000] : [2500, 7500, 12000, 25000, 48000, 100000]);
        const riskPct = rngPick(rng, level === 'easy' ? [1, 2] : [0.5, 1, 1.5, 2, 3]);
        const sl = level === 'hard' ? pickPips(rng, level) : rngInt(rng, 2, 16) * 5;
        const conv = quoteToAccount(c.pair, c.price, c.account, c.market);
        const pvStd = pipValue(c.pair, LOT_UNITS.standard, conv.rate);
        const ps = positionSize(balance, riskPct, sl, pvStd);
        return {
          prompt: 'Account: ' + fmtNum(balance, 0) + ' ' + c.account + '. You risk ' + riskPct + '% with a ' + sl +
            '-pip stop on ' + c.pair + ' (price ' + fmtPrice(c.pair, c.price) + '). How many lots? (round down to 0.01)',
          given: ['1 standard lot = 100,000 units'].concat(conversionGiven(conv)),
          answer: ps.lots, unit: 'lots', tolerance: { abs: 0.01 },
          steps: [
            'Risk amount = ' + fmtNum(balance, 0) + ' × ' + riskPct + '% = ' + fmtMoney(ps.riskAmount, c.account) + '.',
            'Pip value per standard lot: ' + pipSize(c.pair) + ' × 100,000 = ' + fmtNum(pipSize(c.pair) * 1e5, 0) + ' ' +
              parsePair(c.pair).quote + '. ' + conversionText(c.pair, conv, c.account) + ' → ' + fmtMoney(pvStd, c.account) + '.',
            'Lots = risk ÷ (stop pips × pip value per lot) = ' + fmtNum(ps.riskAmount, 2) + ' ÷ (' + sl + ' × ' +
              fmtNum(pvStd, 4) + ') = ' + fmtNum(ps.exactLots, 4) + '.',
            'Round down so you never exceed your risk: ' + fmtNum(ps.lots, 2) + ' lots.',
          ],
        };
      },
    },

    stopTarget: {
      label: 'Stop-loss / take-profit price',
      make: function (rng, level) {
        const c = contextFor(rng, level);
        const side = rngPick(rng, ['buy', 'sell']);
        const kind = rngPick(rng, ['sl', 'tp']);
        const pips = pickPips(rng, level);
        const ans = priceFromPips(c.pair, side, c.price, pips, kind);
        const up = (kind === 'tp') === (side === 'buy');
        return {
          prompt: 'You ' + side + ' ' + c.pair + ' at ' + fmtPrice(c.pair, c.price) + '. Where is a ' + pips + '-pip ' +
            (kind === 'tp' ? 'take-profit' : 'stop-loss') + '? (enter the price)',
          given: ['Pip size for ' + c.pair + ' = ' + pipSize(c.pair)],
          answer: ans, unit: 'price', tolerance: { abs: pipSize(c.pair) * 0.1 + 1e-12 },
          decimals: priceDecimals(c.pair),
          steps: [
            'Distance in price = ' + pips + ' × ' + pipSize(c.pair) + ' = ' + fmtNum(pips * pipSize(c.pair), priceDecimals(c.pair)) + '.',
            (side === 'buy' ? 'Buy' : 'Sell') + ' ' + (kind === 'tp' ? 'take-profit' : 'stop-loss') + ' sits ' +
              (up ? 'ABOVE' : 'BELOW') + ' entry.',
            fmtPrice(c.pair, c.price) + (up ? ' + ' : ' − ') + fmtNum(pips * pipSize(c.pair), priceDecimals(c.pair)) +
              ' = ' + fmtPrice(c.pair, ans) + '.',
          ],
        };
      },
    },

    riskReward: {
      label: 'Risk : reward ratio',
      make: function (rng, level) {
        const c = contextFor(rng, level);
        const side = rngPick(rng, ['buy', 'sell']);
        const slp = level === 'easy' ? rngInt(rng, 2, 10) * 5 : pickPips(rng, level);
        const mult = rngPick(rng, level === 'easy' ? [1, 1.5, 2, 3] : [0.8, 1.2, 1.5, 1.8, 2, 2.5, 3.2]);
        const tpp = round(slp * mult, 1);
        const sl = priceFromPips(c.pair, side, c.price, slp, 'sl');
        const tp = priceFromPips(c.pair, side, c.price, tpp, 'tp');
        const realSl = Math.abs(pipsBetween(c.pair, c.price, sl));
        const realTp = Math.abs(pipsBetween(c.pair, c.price, tp));
        const ans = round(riskReward(realSl, realTp), 2);
        return {
          prompt: side.charAt(0).toUpperCase() + side.slice(1) + ' ' + c.pair + ' at ' + fmtPrice(c.pair, c.price) + ', stop-loss ' +
            fmtPrice(c.pair, sl) + ', take-profit ' + fmtPrice(c.pair, tp) + '. What is the reward-to-risk ratio (R)? e.g. 2 for 1:2',
          given: ['R = TP distance ÷ SL distance'],
          answer: ans, unit: 'R', tolerance: { abs: 0.02 },
          steps: [
            'SL distance = |' + fmtPrice(c.pair, c.price) + ' − ' + fmtPrice(c.pair, sl) + '| ÷ ' + pipSize(c.pair) + ' = ' + fmtNum(realSl, 1) + ' pips.',
            'TP distance = |' + fmtPrice(c.pair, tp) + ' − ' + fmtPrice(c.pair, c.price) + '| ÷ ' + pipSize(c.pair) + ' = ' + fmtNum(realTp, 1) + ' pips.',
            'R = ' + fmtNum(realTp, 1) + ' ÷ ' + fmtNum(realSl, 1) + ' = ' + fmtNum(ans, 2) + ' → 1:' + fmtNum(ans, 2) + '.',
          ],
        };
      },
    },
  };

  /**
   * Exponential moving average. k = 2 / (period + 1).
   * seed 'sma' (classic): first value is the simple average of the first `period` prices.
   * seed 'first' (TradingView ta.ema style): starts from the first price.
   * Returns an array aligned with `values`; entries before the EMA exists are null.
   */
  function ema(values, period, seed) {
    const out = new Array(values.length).fill(null);
    period = Math.floor(period);
    if (!(period >= 1) || !values.length) return out;
    const k = 2 / (period + 1);
    let prev, start;
    if (seed === 'first') { prev = values[0]; out[0] = prev; start = 1; }
    else {
      if (values.length < period) return out;
      let sum = 0; for (let i = 0; i < period; i++) sum += values[i];
      prev = sum / period; out[period - 1] = prev; start = period;
    }
    for (let i = start; i < values.length; i++) { prev = values[i] * k + prev * (1 - k); out[i] = prev; }
    return out;
  }

  /** Bars where `fast` crosses `slow`: [{ i, dir: 'up' | 'down' }]. */
  function crossovers(fast, slow) {
    const res = [];
    for (let i = 1; i < fast.length; i++) {
      if (fast[i] == null || slow[i] == null || fast[i - 1] == null || slow[i - 1] == null) continue;
      const a = fast[i - 1] - slow[i - 1], b = fast[i] - slow[i];
      if (a <= 0 && b > 0) res.push({ i, dir: 'up' });
      else if (a >= 0 && b < 0) res.push({ i, dir: 'down' });
    }
    return res;
  }

  /** Spread in pips between bid and ask. */
  function spreadPips(pair, bid, ask) { return round((ask - bid) / pipSize(pair), 1); }

  GENERATORS.spread = {
    label: 'Bid / ask spread & its cost',
    make: function (rng, level) {
      const c = contextFor(rng, level);
      const sp = level === 'easy' ? rngInt(rng, 1, 3) : level === 'medium' ? round(rngInt(rng, 6, 45) / 10, 1) : round(rngInt(rng, 12, 80) / 10, 1);
      const bid = c.price;
      const ask = round(bid + sp * pipSize(c.pair), priceDecimals(c.pair));
      const pips = spreadPips(c.pair, bid, ask);
      const askCost = rng() < 0.5;
      if (!askCost) {
        return {
          prompt: c.pair + ' is quoted ' + fmtPrice(c.pair, bid) + ' / ' + fmtPrice(c.pair, ask) + ' (bid / ask). What is the spread in pips?',
          given: ['Pip size for ' + c.pair + ' = ' + pipSize(c.pair)],
          answer: pips, unit: 'pips', tolerance: { abs: 0.1 },
          steps: [
            'Spread = ask − bid = ' + fmtPrice(c.pair, ask) + ' − ' + fmtPrice(c.pair, bid) + ' = ' + fmtNum(ask - bid, priceDecimals(c.pair)) + '.',
            'In pips: ' + fmtNum(ask - bid, priceDecimals(c.pair)) + ' ÷ ' + pipSize(c.pair) + ' = ' + fmtNum(pips, 1) + ' pips.',
            'A long opens at the ask and is valued at the bid, so it starts ' + fmtNum(pips, 1) + ' pips in the red.',
          ],
        };
      }
      const lots = pickLots(rng, level);
      const units = lots * LOT_UNITS.standard;
      const conv = quoteToAccount(c.pair, bid, c.account, c.market);
      const pv = pipValue(c.pair, units, conv.rate);
      const cost = pips * pv;
      return {
        prompt: 'You open ' + lots + ' lot(s) of ' + c.pair + ' quoted ' + fmtPrice(c.pair, bid) + ' / ' + fmtPrice(c.pair, ask) +
          '. How much does the spread cost you, in ' + c.account + '?',
        given: ['1 standard lot = 100,000 units'].concat(conversionGiven(conv)),
        answer: cost, unit: c.account, tolerance: { rel: 0.015, abs: c.account === 'JPY' ? 5 : 0.05 },
        steps: [
          'Spread = (' + fmtPrice(c.pair, ask) + ' − ' + fmtPrice(c.pair, bid) + ') ÷ ' + pipSize(c.pair) + ' = ' + fmtNum(pips, 1) + ' pips.',
          'Pip value: ' + pipSize(c.pair) + ' × ' + fmtNum(units, 0) + ' = ' + fmtNum(pipSize(c.pair) * units, 2) + ' ' +
            parsePair(c.pair).quote + '. ' + conversionText(c.pair, conv, c.account) + ' → ' + fmtMoney(pv, c.account) + ' per pip.',
          'Spread cost = ' + fmtNum(pips, 1) + ' × ' + fmtNum(pv, 4) + ' = ' + fmtMoney(cost, c.account) + ', paid the moment the trade opens.',
        ],
      };
    },
  };

  function makeQuestion(type, level, rng) {
    rng = rng || Math.random;
    level = PAIRS[level] ? level : 'easy';
    const types = Object.keys(GENERATORS);
    const t = type === 'mixed' || !GENERATORS[type] ? rngPick(rng, types) : type;
    const q = GENERATORS[t].make(rng, level);
    q.type = t;
    q.typeLabel = GENERATORS[t].label;
    q.level = level;
    return q;
  }

  return {
    LOT_UNITS, REF_USD_PER, PAIRS, ALL_PAIRS, ACCOUNT_CURRENCIES, GENERATORS,
    round, floorTo, parsePair, pipSize, priceDecimals, marketPairName, crossPrice,
    pipsBetween, tradePips, priceFromPips, spreadPips, ema, crossovers, quoteToAccount, quoteToAccountManual,
    pipValue, profitLoss, positionSize, riskReward, margin, baseToAccount,
    parseAnswer, isCorrect, makeQuestion, seededRng, fmtNum, fmtPrice, fmtMoney,
  };
});
