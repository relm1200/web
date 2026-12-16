# Forex Pip Trainer

A self-contained practice tool for Forex pip maths. Open `index.html` in any browser; no build step or server needed.

Sections (sidebar on desktop, tab strip on phones): Pip Basics, Trade Calculator, Pip Drills, Candlesticks, Market Structure, Study Quiz.

**Candlesticks**: library of 22 patterns (single, two- and three-candle), each drawn after the trend it needs, with how to spot it, what it means and how to confirm it; plus an identify quiz (name the pattern / what it signals).

**Market Structure**: swing points (HH/HL/LH/LL), BOS, CHoCH, support/resistance, retracements and multiple time frames, with generated example charts and a quiz (identify the structure / label the swing).

**Quotes & Spread**: base vs quote, bid vs ask (who fills where), the spread and its cost, a live quote ticket, a bid-only chart showing the hidden ask, and a spread cost calculator (spread, commission, break-even, cost as % of stop risk).

**EMA Calculator**: paste closing prices (or a TradingView CSV export) or load a sample, and compare a fast, medium and slow EMA (default 4, 20, 50): stack (bullish/bearish/mixed), gaps and slopes in pips, crossovers, a chart, a next-bar update with the formula, and the last 15 bars. Classic SMA start or TradingView-style first-close start.

**Currency Strength**: ranks the eight majors by average % change against the other seven over 1W, 1M, 3M, 6M, YTD and 1Y (ECB reference rates to 10 Dec 2026, in `strength-data.js`), names the strongest-vs-weakest pair and direction, shows consistency across timeframes, a combination matrix, a monthly strength chart and a pick-the-trade drill.

**Study Quiz**: 201 multiple-choice questions from four sources: a quotes set (base/quote, bid/ask, spread, Behind the Curtain infographic), a participants set (for-profit vs not-for-profit, grey areas, and market data from the BIS 2025 Triennial Survey, Japan MoF interventions, World Bank remittances and the FX Global Code), plus the FMI Forex Study Guide (quotes, bid/ask and spread; pips and lots; macroeconomics; technical analysis) and the Level G guide to institutional structure (market participants; central banks, funds and carry trades; SHAM roles; brokers, execution and the London Fix), with explanations, source references, topic filters and a review of missed questions.

**Learn**: pips and pipettes, lot sizes, pip value (quote / base / cross conversion), SL/TP placement, position sizing, risk:reward, and margin, with a pip-value reference table.

**Calculator**: enter the pair, account currency, direction, entry, stop-loss, take-profit, balance, risk % and leverage. It shows SL/TP distance in pips, reward:risk, pip value, position size (rounded down to 0.01 lots), loss at SL, profit at TP, margin, the break-even win rate, a price ladder, and every calculation step.

**Practice**: endless generated questions in 6 topics and 3 difficulty levels:

| Topic | Example |
|---|---|
| Count pips | Sell USD/JPY 150.250 → 149.800 = ? pips |
| Pip value | 0.5 lots EUR/GBP, USD account = ? per pip |
| Profit / loss | Buy 2 lots GBP/USD 1.27100 → 1.26850 = ? |
| Position size | $10,000, 1% risk, 35-pip stop = ? lots |
| SL / TP price | Buy EUR/USD 1.08500, 40-pip stop = ? |
| Risk : reward | Entry, SL, TP prices → R = ? |

Answers are checked with sensible tolerances. Wrong answers get targeted hints (wrong sign, off by a factor of 10), and every question has a worked solution. Progress is kept in your browser's local storage.

## Conventions
- Pip = 0.0001, or 0.01 when the quote currency is JPY. Prices are shown to the pipette.
- 1 standard lot = 100,000 units, mini = 10,000, micro = 1,000.
- Pip value is earned in the quote currency, then converted to the account currency. Practice questions give the conversion rate you need. P/L converts at the exit price.
- Position size is always rounded **down** so the trade never risks more than the target.

## Tests
```
node --test forex-pip-trainer/pipmath.test.js
```
All maths lives in `pipmath.js` (no DOM). Tests cover textbook values plus fuzzing thousands of generated questions for consistency.

Practice rates are randomised and are not live prices. The tool ignores spread, commission, swap and slippage. It is for education only and is not financial advice.
