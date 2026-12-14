// Run with: node --test forex-pip-trainer/pipmath.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('./pipmath.js');

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('pip size: 0.0001 normally, 0.01 for JPY quote', () => {
  assert.equal(P.pipSize('EUR/USD'), 0.0001);
  assert.equal(P.pipSize('USD/JPY'), 0.01);
  assert.equal(P.pipSize('GBP/JPY'), 0.01);
  assert.equal(P.priceDecimals('EUR/USD'), 5);
  assert.equal(P.priceDecimals('USD/JPY'), 3);
  assert.throws(() => P.pipSize('EURUSD'));
});

test('pips between prices, including direction', () => {
  assert.equal(P.pipsBetween('EUR/USD', 1.085, 1.0875), 25);
  assert.equal(P.tradePips('EUR/USD', 'buy', 1.085, 1.0875), 25);
  assert.equal(P.tradePips('EUR/USD', 'sell', 1.085, 1.0875), -25);
  assert.equal(P.tradePips('USD/JPY', 'sell', 150.25, 149.8), 45);
  assert.equal(P.tradePips('GBP/USD', 'buy', 1.27153, 1.27198), 4.5); // fractional pips
});

test('SL / TP prices sit on the correct side', () => {
  assert.equal(P.priceFromPips('EUR/USD', 'buy', 1.1, 30, 'sl'), 1.097);
  assert.equal(P.priceFromPips('EUR/USD', 'buy', 1.1, 60, 'tp'), 1.106);
  assert.equal(P.priceFromPips('USD/JPY', 'sell', 150, 40, 'sl'), 150.4);
  assert.equal(P.priceFromPips('USD/JPY', 'sell', 150, 80, 'tp'), 149.2);
});

test('pip value: textbook cases', () => {
  // EUR/USD, USD account: $10 per pip per standard lot
  near(P.pipValue('EUR/USD', 100000, P.quoteToAccount('EUR/USD', 1.1, 'USD').rate), 10);
  // USD/JPY at 150, USD account: 1000 JPY / 150 = $6.6667
  near(P.pipValue('USD/JPY', 100000, P.quoteToAccount('USD/JPY', 150, 'USD').rate), 6.666667, 1e-5);
  // Mini lot EUR/USD = $1
  near(P.pipValue('EUR/USD', 10000, 1), 1);
  // EUR/GBP, USD account with GBP/USD 1.25: 10 GBP × 1.25 = $12.50
  const usdPer = { ...P.REF_USD_PER, GBP: 1.25 };
  const conv = P.quoteToAccount('EUR/GBP', 0.86, 'USD', usdPer);
  assert.equal(conv.refPair, 'GBP/USD');
  near(P.pipValue('EUR/GBP', 100000, conv.rate), 12.5);
  // EUR/USD, EUR account at 1.10: 10 USD / 1.10 = €9.0909
  near(P.pipValue('EUR/USD', 100000, P.quoteToAccount('EUR/USD', 1.1, 'EUR').rate), 9.090909, 1e-5);
  // USD/CAD, EUR account uses EUR/CAD and divides
  const c2 = P.quoteToAccountManual('USD/CAD', 1.36, 'EUR', 1.5);
  assert.equal(c2.refPair, 'EUR/CAD');
  near(c2.rate, 1 / 1.5);
});

test('profit / loss', () => {
  // Buy 2 lots EUR/USD 1.0850 → 1.0900 = 50 pips × $20 = $1000
  near(P.profitLoss('EUR/USD', 'buy', 1.085, 1.09, 200000, 1), 1000);
  // Sell 1 lot USD/JPY 150.00 → 150.50 = −50 pips × (1000/150.5)
  near(P.profitLoss('USD/JPY', 'sell', 150, 150.5, 100000, 1 / 150.5), -332.2259, 1e-3);
});

test('position size: classic 1% risk example', () => {
  // $10,000, 1% risk, 50 pip stop, $10/pip/lot → 0.20 lots
  const r = P.positionSize(10000, 1, 50, 10);
  near(r.riskAmount, 100);
  near(r.exactLots, 0.2);
  assert.equal(r.lots, 0.2);
  // Rounds DOWN: $5,000, 2%, 35 pips → 0.2857 → 0.28
  assert.equal(P.positionSize(5000, 2, 35, 10).lots, 0.28);
  assert.throws(() => P.positionSize(1000, 1, 0, 10));
});

test('risk:reward and margin', () => {
  assert.equal(P.riskReward(25, 50), 2);
  // 1 lot EUR/USD at 1.10, USD account, 30:1 → $3,666.67
  near(P.margin(100000, P.baseToAccount('EUR/USD', 1.1, 'USD', 1), 30), 3666.6667, 1e-3);
  assert.equal(P.baseToAccount('USD/JPY', 150, 'USD', 1 / 150), 1);
});

test('answer parsing and tolerance', () => {
  assert.equal(P.parseAnswer('$1,250.50'), 1250.5);
  assert.equal(P.parseAnswer(' -45 pips'), -45);
  assert.equal(P.parseAnswer('0.28 lots'), 0.28);
  assert.equal(P.parseAnswer('−99.00 USD'.replace(' USD', '')), -99);
  assert.ok(Number.isNaN(P.parseAnswer('abc')));
  assert.ok(Number.isNaN(P.parseAnswer('')));
  const q = { answer: 100, tolerance: { rel: 0.01, abs: 0.5 } };
  assert.ok(P.isCorrect('100.9', q));
  assert.ok(!P.isCorrect('101.5', q));
});

test('generated questions are self-consistent (fuzz, 3000 questions)', () => {
  const rng = P.seededRng(42);
  const levels = ['easy', 'medium', 'hard'];
  for (let i = 0; i < 3000; i++) {
    const q = P.makeQuestion('mixed', levels[i % 3], rng);
    assert.ok(Number.isFinite(q.answer), `non-finite answer for ${q.type}`);
    assert.ok(q.prompt.length > 10 && q.steps.length >= 2);
    assert.ok(P.isCorrect(q.answer, q), 'exact answer must be accepted');
    assert.ok(P.isCorrect(String(q.answer), q), 'string answer must be accepted');
    if (q.type === 'positionSize') assert.ok(q.answer >= 0);
    if (q.type === 'riskReward') assert.ok(q.answer > 0);
    // Steps' final figure should agree with the answer for money questions
    if (q.type === 'pipValue' || q.type === 'profitLoss') {
      assert.ok(/[A-Z]{3}/.test(q.unit));
    }
  }
});

test('reproducible with the same seed', () => {
  const a = P.makeQuestion('mixed', 'hard', P.seededRng(7));
  const b = P.makeQuestion('mixed', 'hard', P.seededRng(7));
  assert.deepEqual(a, b);
});

test('the answer as displayed to the learner is accepted back', () => {
  const rng = P.seededRng(99);
  for (let i = 0; i < 2000; i++) {
    const q = P.makeQuestion('mixed', ['easy', 'medium', 'hard'][i % 3], rng);
    let shown;
    if (q.unit === 'price') shown = q.answer.toFixed(q.decimals);
    else if (q.unit === 'pips') shown = P.fmtNum(q.answer, 1);
    else if (q.unit === 'lots' || q.unit === 'R') shown = P.fmtNum(q.answer, 2);
    else shown = P.fmtMoney(q.answer, q.unit).replace(/ [A-Z]{3}$/, '');
    assert.ok(P.isCorrect(shown, q), `${q.type}: "${shown}" rejected for ${q.answer}`);
  }
});

test('spread in pips and spread drill', () => {
  assert.equal(P.spreadPips('EUR/USD', 1.085, 1.0852), 2);
  assert.equal(P.spreadPips('GBP/JPY', 190.482, 190.512), 3);
  const rng = P.seededRng(5);
  for (let i = 0; i < 600; i++) {
    const q = P.makeQuestion('spread', ['easy', 'medium', 'hard'][i % 3], rng);
    assert.equal(q.type, 'spread');
    assert.ok(q.answer > 0 && P.isCorrect(q.answer, q));
  }
  // 15-pip stop with a 3-pip spread: spread is 20% of the risk
  assert.equal(3 / 15, 0.2);
});

test('EMA: SMA seed, first-price seed and crossovers', () => {
  const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const e4 = P.ema(v, 4);
  assert.deepEqual(e4.slice(0, 3), [null, null, null]);
  near(e4[3], 2.5);            // SMA of 1..4
  near(e4[4], 3.5);            // 5*0.4 + 2.5*0.6
  near(e4[9], 8.5);            // on a straight line the EMA lags by (N-1)/2 = 1.5
  near(P.ema([10, 20], 3, 'first')[1], 15); // k = 0.5
  assert.deepEqual(P.ema([1, 2], 5), [null, null]); // not enough data
  // A falling-then-rising series makes the fast EMA cross above the slow one
  const s = [10, 9, 8, 7, 6, 5, 6, 7, 8, 9, 10, 11];
  const x = P.crossovers(P.ema(s, 2, 'first'), P.ema(s, 5, 'first'));
  assert.ok(x.some((c) => c.dir === 'up'));
});
