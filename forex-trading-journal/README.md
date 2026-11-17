# Forex Trading Journal (Google Sheets / Excel)

**Download:** [`Forex_Trading_Journal.xlsx`](./Forex_Trading_Journal.xlsx)

A dark-theme trading journal built for Forex. It has five tabs:

| Tab | What it does |
|---|---|
| **Start Here** | Step-by-step instructions |
| **Setup** | Starting balance, risk %, commission per lot, start date, plus the pairs table (pip size and pip value) and editable dropdown lists (strategies, sessions, emotions) |
| **Trade Log** | 500 rows. You enter the blue columns; the journal calculates pips, risk $, risk %, planned R:R, gross and net P/L, P/L %, R multiple, WIN/LOSS/OPEN and running balance |
| **Dashboard** | 20 KPIs (win rate, profit factor, expectancy, max drawdown, plan adherence…) plus equity curve and P/L charts |
| **Reports** | Breakdowns by month, pair, strategy, session, direction, weekday and emotion |

## Open in Google Sheets
1. Download `Forex_Trading_Journal.xlsx`.
2. In Google Drive: **New → File upload**, then open the file and choose **File → Save as Google Sheets**.

## Start fresh
The log includes 13 sample trades. Clear the input cells in rows 5–17 (columns B–K, S, Y–AB) and leave the formula columns alone.

## Notes
- Pip value is fixed at $10 per lot for xxx/USD pairs. For JPY, CHF, CAD and cross pairs it depends on the exchange rate, so update it now and then in **Setup**, or type your broker's exact figure in **P/L Override**.
- To regenerate the file: `pip install openpyxl && python3 build_journal.py`
