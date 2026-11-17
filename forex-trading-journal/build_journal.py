"""Generate a Forex Trading Journal workbook (Google Sheets compatible).

Run:  python3 build_journal.py   ->  Forex_Trading_Journal.xlsx

Only functions supported by both Excel and Google Sheets are used
(SUMIFS, COUNTIFS, AVERAGEIFS, VLOOKUP, IFERROR, EDATE, TEXT, NA).
"""
from datetime import date

from openpyxl import Workbook
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

OUT = "Forex_Trading_Journal.xlsx"
FIRST, LAST = 5, 504  # Trade Log data rows (500 trades)

# ---------- palette (dark theme like the reference) ----------
BG, PANEL, HEAD, INPUT = "0B1220", "111A2E", "1E293B", "16233D"
BLUE, GREEN, RED, AMBER = "3B82F6", "22C55E", "EF4444", "F59E0B"
TEXT, MUTED = "E5E7EB", "94A3B8"

fill = lambda c: PatternFill("solid", start_color=c, end_color=c)
thin = Side(style="thin", color="26324A")
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
F_TXT = Font(name="Arial", size=10, color=TEXT)
F_MUT = Font(name="Arial", size=9, color=MUTED, italic=True)
F_HEAD = Font(name="Arial", size=10, bold=True, color=TEXT)
F_TITLE = Font(name="Arial", size=20, bold=True, color="FFFFFF")
F_SEC = Font(name="Arial", size=11, bold=True, color=BLUE)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True)

USD = '"$"#,##0.00;[Red]-"$"#,##0.00'
PCT = "0.00%"


def paint(ws, rows, cols):
    """Dark background over the working area (Sheets has no sheet bg colour)."""
    ws.sheet_view.showGridLines = False
    for r in range(1, rows + 1):
        for c in range(1, cols + 1):
            cell = ws.cell(r, c)
            cell.fill = fill(BG)
            cell.font = F_TXT


def title(ws, text, sub):
    ws["B2"] = text
    ws["B2"].font = F_TITLE
    ws["B3"] = sub
    ws["B3"].font = F_MUT
    ws.row_dimensions[2].height = 32


def cell(ws, ref, value=None, font=F_TXT, bg=PANEL, fmt=None, align=LEFT, border=True):
    c = ws[ref]
    if value is not None:
        c.value = value
    c.font, c.fill, c.alignment = font, fill(bg), align
    if border:
        c.border = BOX
    if fmt:
        c.number_format = fmt
    return c


wb = Workbook()

# =====================================================================
# 1. START HERE
# =====================================================================
ws0 = wb.active
ws0.title = "Start Here"
paint(ws0, 40, 12)
ws0.column_dimensions["A"].width = 3
ws0.column_dimensions["B"].width = 110
title(ws0, "FOREX TRADING JOURNAL", "Log trades. Track every detail. See results instantly.")
steps = [
    ("HOW TO USE", None),
    ("1.  Setup tab – enter your Starting Balance, Risk %, Commission per lot and Journal Start Date.", 1),
    ("2.  Setup tab – check the Pairs table. Pip Value (USD per 1.0 standard lot) is fixed at $10 for xxx/USD pairs;"
     " for JPY, CHF, CAD and cross pairs it depends on the exchange rate, so update it occasionally.", 1),
    ("3.  Setup tab – edit the Strategies, Sessions and Emotions lists to match how you trade. Dropdowns update automatically.", 1),
    ("4.  Trade Log tab – fill the BLUE-tinted columns only: Date, Pair, Session, Direction, Strategy, Entry, Stop,"
     " Target, Exit, Lots, Emotion, Confidence, Followed Plan, Notes.", 1),
    ("5.  Leave Exit empty while a trade is running – it shows as OPEN. Fill Exit when you close it.", 1),
    ("6.  Optional: type your broker's exact P/L (incl. swap/fees) in 'P/L Override' – it replaces the calculated value.", 1),
    ("7.  Dashboard and Reports tabs update automatically. Do not type over the dark (calculated) columns.", 1),
    ("", None),
    ("START FRESH", None),
    ("The Trade Log contains sample trades so you can see the dashboard working. Select the inputs in rows 5–17"
     " (columns B–K, S, Y–AB) and press Delete. Keep the formula columns.", 1),
    ("", None),
    ("OPEN IN GOOGLE SHEETS", None),
    ("Google Drive → New → File upload → choose this .xlsx → open it → File → Save as Google Sheets.", 1),
    ("Or in Google Sheets: File → Import → Upload → 'Replace spreadsheet'.", 1),
    ("", None),
    ("KEY FORMULAS", None),
    ("Pips = (Exit − Entry) ÷ Pip Size  (sign flipped for SHORT)        Risk $ = |Entry − Stop| ÷ Pip Size × Lots × Pip Value", 1),
    ("Net P/L = Pips × Lots × Pip Value − Lots × Commission        R Multiple = Net P/L ÷ Risk $", 1),
    ("Profit Factor = Gross Profit ÷ Gross Loss        Expectancy = Net P/L ÷ Closed Trades", 1),
    ("", None),
    ("Disclaimer: this journal is a record-keeping tool. Past results do not guarantee future performance.", 2),
]
for i, (txt, kind) in enumerate(steps, start=5):
    c = ws0.cell(i, 2, txt)
    c.alignment = LEFT
    c.font = F_SEC if kind is None else (F_MUT if kind == 2 else F_TXT)
    if kind == 1:
        ws0.row_dimensions[i].height = 30

# =====================================================================
# 2. SETUP
# =====================================================================
ws1 = wb.create_sheet("Setup")
paint(ws1, 60, 14)
for col, w in {"A": 3, "B": 24, "C": 13, "D": 18, "E": 3, "F": 24, "G": 3, "H": 14,
               "I": 3, "J": 22, "K": 3, "L": 18, "M": 3, "N": 18}.items():
    ws1.column_dimensions[col].width = w
title(ws1, "⚙ SETUP", "Configure your trading journal settings. Blue cells are editable.")

cell(ws1, "B4", "ACCOUNT SETTINGS", F_SEC, HEAD)
for c in "CD":
    cell(ws1, f"{c}4", "", F_SEC, HEAD)
acct = [
    ("Starting Balance", 10000, USD),
    ("Account Currency", "USD", None),
    ("Risk Per Trade", 0.01, PCT),
    ("Broker", "Your Broker", None),
    ("Trading Style", "Day / Swing", None),
    ("Journal Start Date", date(2026, 10, 1), "mmm d, yyyy"),
]
for i, (lab, val, fmt) in enumerate(acct, start=5):
    cell(ws1, f"B{i}", lab)
    cell(ws1, f"C{i}", "")
    cell(ws1, f"D{i}", val, Font(name="Arial", size=10, bold=True, color=GREEN), INPUT, fmt, CENTER)

cell(ws1, "F4", "DEFAULT TRADE SETTINGS", F_SEC, HEAD)
cell(ws1, "G4", "", F_SEC, HEAD)
cell(ws1, "H4", "", F_SEC, HEAD)
defaults = [
    ("Default R:R", 2.0, "0.00"),
    ("Max Open Trades", 5, "0"),
    ("Commission per Lot (USD)", 7.0, USD),
    ("Max Daily Loss %", 0.03, PCT),
    ("Min R:R to Take", 1.5, "0.00"),
]
for i, (lab, val, fmt) in enumerate(defaults, start=5):
    cell(ws1, f"F{i}", lab)
    cell(ws1, f"G{i}", "")
    cell(ws1, f"H{i}", val, Font(name="Arial", size=10, bold=True, color=GREEN), INPUT, fmt, CENTER)

dv_cur = DataValidation(type="list", formula1='"USD,EUR,GBP,JPY,AUD,CAD,CHF,NZD,ZAR"', allow_blank=True)
dv_style = DataValidation(type="list", formula1='"Scalping,Day,Swing,Day / Swing,Position"', allow_blank=True)
ws1.add_data_validation(dv_cur); dv_cur.add("D6")
ws1.add_data_validation(dv_style); dv_style.add("D9")

# Pairs table
PAIR_ROW = 14
pairs = [  # pair, pip size, pip value per 1.0 lot in USD (approx for non-USD quote)
    ("EURUSD", 0.0001, 10), ("GBPUSD", 0.0001, 10), ("AUDUSD", 0.0001, 10),
    ("NZDUSD", 0.0001, 10), ("USDJPY", 0.01, 6.67), ("USDCHF", 0.0001, 12.5),
    ("USDCAD", 0.0001, 7.25), ("EURJPY", 0.01, 6.67), ("GBPJPY", 0.01, 6.67),
    ("AUDJPY", 0.01, 6.67), ("CADJPY", 0.01, 6.67), ("CHFJPY", 0.01, 6.67),
    ("EURGBP", 0.0001, 13.0), ("EURCHF", 0.0001, 12.5), ("EURAUD", 0.0001, 6.5),
    ("EURCAD", 0.0001, 7.25), ("GBPAUD", 0.0001, 6.5), ("GBPCAD", 0.0001, 7.25),
    ("GBPCHF", 0.0001, 12.5), ("AUDNZD", 0.0001, 5.9), ("AUDCAD", 0.0001, 7.25),
    ("NZDJPY", 0.01, 6.67), ("USDZAR", 0.0001, 0.55), ("XAUUSD", 0.1, 10),
]
PAIR_SLOTS = 35  # room to add your own pairs
PAIR_END = PAIR_ROW + PAIR_SLOTS - 1
cell(ws1, f"B{PAIR_ROW - 2}", "PAIRS  (add your own in the empty rows)", F_SEC, HEAD)
cell(ws1, f"C{PAIR_ROW - 2}", "", bg=HEAD); cell(ws1, f"D{PAIR_ROW - 2}", "", bg=HEAD)
for c, h in zip("BCD", ["Pair", "Pip Size", "Pip Value / Lot (USD)"]):
    cell(ws1, f"{c}{PAIR_ROW - 1}", h, F_HEAD, HEAD, align=CENTER)
for i in range(PAIR_SLOTS):
    r = PAIR_ROW + i
    p = pairs[i] if i < len(pairs) else ("", None, None)
    cell(ws1, f"B{r}", p[0] or None, bg=INPUT, align=CENTER)
    cell(ws1, f"C{r}", p[1], bg=INPUT, fmt="0.0000", align=CENTER)
    cell(ws1, f"D{r}", p[2], bg=INPUT, fmt=USD, align=CENTER)


def list_block(col, header, items, slots=20):
    cell(ws1, f"{col}{PAIR_ROW - 1}", header, F_HEAD, HEAD, align=CENTER)
    for i in range(slots):
        cell(ws1, f"{col}{PAIR_ROW + i}", items[i] if i < len(items) else None, bg=INPUT, align=CENTER)
    return f"Setup!${col}${PAIR_ROW}:${col}${PAIR_ROW + slots - 1}"


cell(ws1, f"F{PAIR_ROW - 2}", "DROPDOWN LISTS", F_SEC, HEAD)
STRAT = list_block("F", "Strategies", ["Trend Following", "Breakout", "Pullback", "Reversal",
                                        "Range", "News", "Scalping", "Supply & Demand"])
SESS = list_block("H", "Sessions", ["Asian", "London", "New York", "London/NY Overlap"])
EMO = list_block("J", "Emotions", ["Calm", "Confident", "Focused", "Patient", "Anxious",
                                   "Impatient", "FOMO", "Greedy", "Fearful", "Revenge", "Frustrated"])
PAIRS = f"Setup!$B${PAIR_ROW}:$B${PAIR_END}"
PAIR_TBL = f"Setup!$B${PAIR_ROW}:$D${PAIR_END}"

cell(ws1, "L12", "ⓘ HOW IT WORKS", F_SEC, HEAD)
cell(ws1, "L13", "Update the settings to match your account. Every calculation in the Trade Log, "
     "Dashboard and Reports adjusts automatically.\n\nPip Value for JPY/CHF/CAD and cross pairs "
     "changes with exchange rates – refresh it monthly, or use the P/L Override column for exact broker figures.",
     Font(name="Arial", size=9, color=MUTED), PANEL, align=Alignment(wrap_text=True, vertical="top"))
ws1.merge_cells("L13:N22")

START_BAL, COMM = "Setup!$D$5", "Setup!$H$7"

# =====================================================================
# 3. TRADE LOG
# =====================================================================
ws2 = wb.create_sheet("Trade Log")
paint(ws2, LAST + 1, 34)
title(ws2, "◆ TRADE LOG", "Enter trades in the blue-tinted columns. Everything else calculates automatically.")
cols = [  # letter, header, width, kind(in/calc/help), number format
    ("A", "#", 5, "calc", "0"), ("B", "Date", 12, "in", "mmm d, yyyy"),
    ("C", "Pair", 10, "in", None), ("D", "Session", 13, "in", None),
    ("E", "Direction", 10, "in", None), ("F", "Strategy", 16, "in", None),
    ("G", "Entry", 10, "in", "0.00000"), ("H", "Stop Loss", 10, "in", "0.00000"),
    ("I", "Target", 10, "in", "0.00000"), ("J", "Exit", 10, "in", "0.00000"),
    ("K", "Lots", 7, "in", "0.00"), ("L", "Risk Pips", 9, "calc", "0.0"),
    ("M", "Risk $", 10, "calc", USD), ("N", "Risk %", 8, "calc", PCT),
    ("O", "Planned R:R", 9, "calc", "0.00"), ("P", "Pips", 9, "calc", "0.0;[Red]-0.0"),
    ("Q", "Gross P/L", 11, "calc", USD), ("R", "Commission", 10, "calc", USD),
    ("S", "P/L Override", 11, "in", USD), ("T", "Net P/L", 11, "calc", USD),
    ("U", "P/L %", 8, "calc", PCT), ("V", "R Multiple", 9, "calc", "0.00;[Red]-0.00"),
    ("W", "Result", 8, "calc", None), ("X", "Balance", 12, "calc", USD),
    ("Y", "Emotion", 12, "in", None), ("Z", "Confidence (1-10)", 10, "in", "0"),
    ("AA", "Followed Plan?", 9, "in", None), ("AB", "Notes", 32, "in", None),
    ("AC", "Peak Bal", 11, "help", USD), ("AD", "Drawdown %", 10, "help", PCT),
    ("AE", "Month", 10, "help", "mmm yyyy"), ("AF", "Weekday", 8, "help", None),
    ("AG", "Equity (chart)", 11, "help", USD),
]
H = FIRST - 1
for letter, head, w, kind, fmt in cols:
    ws2.column_dimensions[letter].width = w
    c = cell(ws2, f"{letter}{H}", head, F_HEAD, BLUE if kind == "in" else HEAD, align=CENTER)
    if kind == "help":
        c.fill = fill("334155")
ws2.row_dimensions[H].height = 30
ws2["AC3"] = "Helper columns (AC–AG) feed the Dashboard and Reports – do not edit."
ws2["AC3"].font = F_MUT


def pip_size(r):
    return f"IFERROR(VLOOKUP($C{r},{PAIR_TBL},2,FALSE),0.0001)"


def pip_val(r):
    return f"IFERROR(VLOOKUP($C{r},{PAIR_TBL},3,FALSE),10)"


def bal_before(r):
    return f"({START_BAL}+SUM(T${H}:T{r - 1}))"


for r in range(FIRST, LAST + 1):
    f = {
        "A": f'=IF(C{r}="","",ROW()-{H})',
        "L": f'=IF(OR(C{r}="",G{r}="",H{r}=""),"",ABS(G{r}-H{r})/{pip_size(r)})',
        "M": f'=IF(OR(L{r}="",K{r}=""),"",L{r}*K{r}*{pip_val(r)})',
        "N": f'=IF(M{r}="","",M{r}/{bal_before(r)})',
        "O": f'=IF(OR(G{r}="",H{r}="",I{r}="",G{r}=H{r}),"",ABS(I{r}-G{r})/ABS(G{r}-H{r}))',
        "P": f'=IF(OR(C{r}="",G{r}="",J{r}=""),"",(J{r}-G{r})/{pip_size(r)}*IF(E{r}="SHORT",-1,1))',
        "Q": f'=IF(OR(P{r}="",K{r}=""),"",P{r}*K{r}*{pip_val(r)})',
        "R": f'=IF(OR(J{r}="",K{r}=""),"",K{r}*{COMM})',
        "T": f'=IF(S{r}<>"",S{r},IF(OR(Q{r}="",R{r}=""),"",Q{r}-R{r}))',
        "U": f'=IF(T{r}="","",T{r}/{bal_before(r)})',
        "V": f'=IF(OR(T{r}="",M{r}="",M{r}=0),"",T{r}/M{r})',
        "W": f'=IF(C{r}="","",IF(T{r}="","OPEN",IF(T{r}>0,"WIN",IF(T{r}<0,"LOSS","BE"))))',
        "X": f'=IF(T{r}="","",{START_BAL}+SUM(T${FIRST}:T{r}))',
        "AC": f'=IF(X{r}="","",MAX({START_BAL},MAX(X${FIRST}:X{r})))',
        "AD": f'=IF(X{r}="","",(X{r}-AC{r})/AC{r})',
        "AE": f'=IF(B{r}="","",DATE(YEAR(B{r}),MONTH(B{r}),1))',
        "AF": f'=IF(B{r}="","",TEXT(B{r},"ddd"))',
        "AG": f'=IF(X{r}="",NA(),X{r})',
    }
    for letter, head, w, kind, fmt in cols:
        c = ws2[f"{letter}{r}"]
        if letter in f:
            c.value = f[letter]
        c.fill = fill(INPUT if kind == "in" else PANEL)
        c.border = BOX
        c.alignment = Alignment(horizontal="left" if letter == "AB" else "center", vertical="center")
        if fmt:
            c.number_format = fmt
ws2.freeze_panes = f"D{FIRST}"

rng = lambda L: f"{L}{FIRST}:{L}{LAST}"
for dv, target in [
    (DataValidation(type="list", formula1=PAIRS, allow_blank=True), "C"),
    (DataValidation(type="list", formula1=SESS, allow_blank=True), "D"),
    (DataValidation(type="list", formula1='"LONG,SHORT"', allow_blank=True), "E"),
    (DataValidation(type="list", formula1=STRAT, allow_blank=True), "F"),
    (DataValidation(type="list", formula1=EMO, allow_blank=True), "Y"),
    (DataValidation(type="whole", operator="between", formula1="1", formula2="10", allow_blank=True), "Z"),
    (DataValidation(type="list", formula1='"Yes,No"', allow_blank=True), "AA"),
    (DataValidation(type="decimal", operator="greaterThan", formula1="0", allow_blank=True), "K"),
]:
    ws2.add_data_validation(dv)
    dv.add(rng(target))

green_f, red_f = fill("14532D"), fill("7F1D1D")
gfont, rfont = Font(name="Arial", bold=True, color="4ADE80"), Font(name="Arial", bold=True, color="F87171")
cf = ws2.conditional_formatting
cf.add(rng("E"), CellIsRule(operator="equal", formula=['"LONG"'], fill=green_f, font=gfont))
cf.add(rng("E"), CellIsRule(operator="equal", formula=['"SHORT"'], fill=red_f, font=rfont))
cf.add(rng("W"), CellIsRule(operator="equal", formula=['"WIN"'], fill=green_f, font=gfont))
cf.add(rng("W"), CellIsRule(operator="equal", formula=['"LOSS"'], fill=red_f, font=rfont))
cf.add(rng("W"), CellIsRule(operator="equal", formula=['"OPEN"'], fill=fill("78350F"), font=Font(bold=True, color="FCD34D")))
for L in ("P", "T", "U", "V"):
    cf.add(rng(L), FormulaRule(formula=[f'AND(ISNUMBER({L}{FIRST}),{L}{FIRST}>0)'], font=gfont))
    cf.add(rng(L), FormulaRule(formula=[f'AND(ISNUMBER({L}{FIRST}),{L}{FIRST}<0)'], font=rfont))
cf.add(rng("O"), FormulaRule(formula=[f'AND(ISNUMBER(O{FIRST}),O{FIRST}<Setup!$H$9)'], font=Font(color=AMBER, bold=True)))
cf.add(rng("N"), FormulaRule(formula=[f'AND(ISNUMBER(N{FIRST}),N{FIRST}>Setup!$D$7*1.1)'], font=Font(color=AMBER, bold=True)))
cf.add(rng("AA"), CellIsRule(operator="equal", formula=['"No"'], font=rfont))

samples = [  # date, pair, session, dir, strategy, entry, stop, target, exit, lots, emotion, conf, plan, notes
    (date(2026, 10, 1), "EURUSD", "London", "LONG", "Breakout", 1.0835, 1.0805, 1.0895, 1.0893, 0.5, "Confident", 8, "Yes", "Clean breakout of Asian range"),
    (date(2026, 10, 2), "GBPUSD", "New York", "SHORT", "Reversal", 1.2710, 1.2740, 1.2650, 1.2741, 0.5, "Impatient", 5, "No", "Entered before confirmation"),
    (date(2026, 10, 6), "USDJPY", "Asian", "LONG", "Trend Following", 149.20, 148.80, 150.00, 149.98, 0.4, "Calm", 7, "Yes", "Held to target"),
    (date(2026, 10, 8), "XAUUSD", "New York", "LONG", "Breakout", 4010.0, 4000.0, 4035.0, 3999.5, 0.1, "FOMO", 4, "No", "Chased candle after CPI"),
    (date(2026, 10, 13), "EURJPY", "London", "SHORT", "Range", 162.50, 162.90, 161.70, 161.75, 0.3, "Patient", 8, "Yes", "Range high rejection"),
    (date(2026, 10, 15), "AUDUSD", "Asian", "LONG", "Pullback", 0.6550, 0.6530, 0.6590, 0.6589, 0.5, "Focused", 9, "Yes", "50% pullback into demand"),
    (date(2026, 10, 20), "GBPJPY", "London", "LONG", "Trend Following", 193.00, 192.50, 194.00, 192.49, 0.2, "Greedy", 6, "Yes", "Stopped by news spike"),
    (date(2026, 10, 22), "USDCAD", "New York", "SHORT", "Trend Following", 1.3850, 1.3880, 1.3790, 1.3792, 0.5, "Calm", 8, "Yes", "Oil rally helped"),
    (date(2026, 10, 27), "EURUSD", "London", "SHORT", "News", 1.0790, 1.0815, 1.0740, 1.0741, 0.4, "Confident", 7, "Yes", "ECB tone dovish"),
    (date(2026, 11, 3), "NZDUSD", "Asian", "LONG", "Range", 0.5950, 0.5930, 0.5990, 0.5970, 0.5, "Anxious", 6, "Yes", "Closed half-way early"),
    (date(2026, 11, 5), "GBPUSD", "London/NY Overlap", "LONG", "Breakout", 1.2800, 1.2775, 1.2850, 1.2849, 0.4, "Focused", 9, "Yes", "Strong momentum"),
    (date(2026, 11, 10), "USDCHF", "New York", "SHORT", "Reversal", 0.8000, 0.8025, 0.7950, 0.8026, 0.4, "Frustrated", 5, "No", "Revenge after missed move"),
    (date(2026, 11, 14), "EURUSD", "London", "LONG", "Pullback", 1.0860, 1.0840, 1.0900, None, 0.5, "Calm", 8, "Yes", "Still running"),
]
in_cols = ["B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "Y", "Z", "AA", "AB"]
for i, row in enumerate(samples):
    for L, v in zip(in_cols, row):
        if v is not None:
            ws2[f"{L}{FIRST + i}"] = v

TL = "'Trade Log'!"
T = lambda L: f"{TL}${L}${FIRST}:${L}${LAST}"

# =====================================================================
# 4. DASHBOARD
# =====================================================================
ws3 = wb.create_sheet("Dashboard")
paint(ws3, 70, 16)
title(ws3, "▣ DASHBOARD", "Performance overview – updates automatically from the Trade Log.")
for c in "ABCDEFGHIJKLMNOP":
    ws3.column_dimensions[c].width = 14
ws3.column_dimensions["A"].width = 3

kpis = [  # label, formula, format
    ("Starting Balance", f"={START_BAL}", USD),
    ("Current Balance", f"={START_BAL}+SUM({T('T')})", USD),
    ("Net P/L", f"=SUM({T('T')})", USD),
    ("Return %", f"=IFERROR(SUM({T('T')})/{START_BAL},0)", PCT),
    ("Closed Trades", f'=COUNTIF({T("W")},"WIN")+COUNTIF({T("W")},"LOSS")+COUNTIF({T("W")},"BE")', "0"),
    ("Open Trades", f'=COUNTIF({T("W")},"OPEN")', "0"),
    ("Wins", f'=COUNTIF({T("W")},"WIN")', "0"),
    ("Losses", f'=COUNTIF({T("W")},"LOSS")', "0"),
    ("Win Rate", f'=IFERROR(COUNTIF({T("W")},"WIN")/(COUNTIF({T("W")},"WIN")+COUNTIF({T("W")},"LOSS")),0)', PCT),
    ("Profit Factor", f'=IFERROR(SUMIF({T("T")},">0")/-SUMIF({T("T")},"<0"),0)', "0.00"),
    ("Total Pips", f"=SUM({T('P')})", "0.0;[Red]-0.0"),
    ("Expectancy / Trade", f"=IFERROR(SUM({T('T')})/COUNT({T('T')}),0)", USD),
    ("Average Win", f'=IFERROR(AVERAGEIF({T("T")},">0"),0)', USD),
    ("Average Loss", f'=IFERROR(AVERAGEIF({T("T")},"<0"),0)', USD),
    ("Average R", f"=IFERROR(AVERAGE({T('V')}),0)", "0.00"),
    ("Avg Risk %", f"=IFERROR(AVERAGE({T('N')}),0)", PCT),
    ("Largest Win", f"=IFERROR(MAX(0,MAX({T('T')})),0)", USD),
    ("Largest Loss", f"=IFERROR(MIN(0,MIN({T('T')})),0)", USD),
    ("Max Drawdown", f"=IFERROR(MIN(0,MIN({T('AD')})),0)", PCT),
    ("Plan Adherence", f'=IFERROR(COUNTIF({T("AA")},"Yes")/(COUNTIF({T("AA")},"Yes")+COUNTIF({T("AA")},"No")),0)', PCT),
]
# KPI cards: 5 per row, each card = 2 merged columns x 2 rows (label + value)
for i, (lab, frm, fmt) in enumerate(kpis):
    rr = 5 + (i // 5) * 3
    cc = 2 + (i % 5) * 3
    a, b = get_column_letter(cc), get_column_letter(cc + 1)
    ws3.merge_cells(f"{a}{rr}:{b}{rr}")
    ws3.merge_cells(f"{a}{rr + 1}:{b}{rr + 1}")
    cell(ws3, f"{a}{rr}", lab.upper(), Font(name="Arial", size=8, bold=True, color=MUTED), PANEL, align=CENTER, border=False)
    cell(ws3, f"{a}{rr + 1}", frm, Font(name="Arial", size=16, bold=True, color="FFFFFF"), PANEL, fmt, CENTER, border=False)
    ws3.row_dimensions[rr + 1].height = 30
for i in range(len(kpis)):
    rr = 5 + (i // 5) * 3
    a = get_column_letter(2 + (i % 5) * 3)
    ws3.conditional_formatting.add(
        f"{a}{rr + 1}", FormulaRule(formula=[f"AND(ISNUMBER({a}{rr + 1}),{a}{rr + 1}<0)"], font=Font(color=RED, bold=True, size=16)))

# =====================================================================
# 5. REPORTS
# =====================================================================
ws4 = wb.create_sheet("Reports")
paint(ws4, 160, 10)
title(ws4, "▤ REPORTS", "Break down your results by pair, strategy, session, direction, emotion, weekday and month.")
widths = {"A": 3, "B": 20, "C": 9, "D": 9, "E": 9, "F": 9, "G": 10, "H": 13, "I": 10, "J": 10}
for k, v in widths.items():
    ws4.column_dimensions[k].width = v
heads = ["Trades", "Wins", "Losses", "Win Rate", "Net P/L", "Pips", "Avg R", "Avg P/L"]
anchors = {}


def breakdown(top, name, key_col, keys, n):
    """keys: list of formulas/values for column B. key_col: Trade Log column to match on."""
    cell(ws4, f"B{top}", name, F_SEC, HEAD)
    for j, h in enumerate(heads):
        cell(ws4, f"{get_column_letter(3 + j)}{top}", h, F_HEAD, HEAD, align=CENTER)
    k = T(key_col)
    for i in range(n):
        r = top + 1 + i
        cell(ws4, f"B{r}", keys[i] if i < len(keys) else None, align=CENTER,
             fmt="mmm yyyy" if key_col == "AE" else None)
        crit = f"$B{r}"
        vals = [
            f'=IF($B{r}="","",COUNTIFS({k},{crit},{T("W")},"WIN")+COUNTIFS({k},{crit},{T("W")},"LOSS")+COUNTIFS({k},{crit},{T("W")},"BE"))',
            f'=IF($B{r}="","",COUNTIFS({k},{crit},{T("W")},"WIN"))',
            f'=IF($B{r}="","",COUNTIFS({k},{crit},{T("W")},"LOSS"))',
            f'=IF($B{r}="","",IF(D{r}+E{r}=0,"",D{r}/(D{r}+E{r})))',
            f'=IF($B{r}="","",SUMIFS({T("T")},{k},{crit}))',
            f'=IF($B{r}="","",SUMIFS({T("P")},{k},{crit}))',
            f'=IF($B{r}="","",IFERROR(AVERAGEIFS({T("V")},{k},{crit}),""))',
            f'=IF($B{r}="","",IF(C{r}=0,"",G{r}/C{r}))',
        ]
        fmts = ["0", "0", "0", PCT, USD, "0.0;[Red]-0.0", "0.00;[Red]-0.00", USD]
        for j, (v, fm) in enumerate(zip(vals, fmts)):
            cell(ws4, f"{get_column_letter(3 + j)}{r}", v, fmt=fm, align=CENTER)
    for L in "GHIJ":
        a = f"{L}{top + 1}:{L}{top + n}"
        ws4.conditional_formatting.add(a, FormulaRule(formula=[f"AND(ISNUMBER({L}{top + 1}),{L}{top + 1}>0)"], font=gfont))
        ws4.conditional_formatting.add(a, FormulaRule(formula=[f"AND(ISNUMBER({L}{top + 1}),{L}{top + 1}<0)"], font=rfont))
    anchors[name] = (top, n)
    return top + n + 3


row = 5
row = breakdown(row, "BY MONTH", "AE", [f"=DATE(YEAR(Setup!$D$10),MONTH(Setup!$D$10)+{i},1)" for i in range(12)], 12)
row = breakdown(row, "BY PAIR", "C", [f'=IF(Setup!$B${PAIR_ROW + i}="","",Setup!$B${PAIR_ROW + i})' for i in range(PAIR_SLOTS)], PAIR_SLOTS)
row = breakdown(row, "BY STRATEGY", "F", [f'=IF(Setup!$F${PAIR_ROW + i}="","",Setup!$F${PAIR_ROW + i})' for i in range(20)], 20)
row = breakdown(row, "BY SESSION", "D", [f'=IF(Setup!$H${PAIR_ROW + i}="","",Setup!$H${PAIR_ROW + i})' for i in range(8)], 8)
row = breakdown(row, "BY DIRECTION", "E", ["LONG", "SHORT"], 2)
row = breakdown(row, "BY WEEKDAY", "AF", ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], 7)
row = breakdown(row, "BY EMOTION", "Y", [f'=IF(Setup!$J${PAIR_ROW + i}="","",Setup!$J${PAIR_ROW + i})' for i in range(20)], 20)
ws4.freeze_panes = "C5"

# =====================================================================
# Charts on Dashboard
# =====================================================================
def style(ch, t):
    ch.title = t
    ch.height, ch.width = 7.5, 15
    ch.legend = None
    ch.visible_cells_only = False
    return ch


eq = style(LineChart(), "Equity Curve")
eq.add_data(Reference(ws2, min_col=33, min_row=H, max_row=LAST), titles_from_data=True)
eq.series[0].graphicalProperties.line.solidFill = BLUE
eq.series[0].graphicalProperties.line.width = 28000
eq.y_axis.title = "Balance (USD)"
eq.x_axis.title = "Trade #"
eq.display_blanks = "gap"
ws3.add_chart(eq, "B21")


def bar_from(name, t, anchor):
    top, n = anchors[name]
    ch = style(BarChart(), t)
    ch.add_data(Reference(ws4, min_col=7, min_row=top, max_row=top + n), titles_from_data=True)
    ch.set_categories(Reference(ws4, min_col=2, min_row=top + 1, max_row=top + n))
    ch.series[0].graphicalProperties.solidFill = BLUE
    ws3.add_chart(ch, anchor)


bar_from("BY MONTH", "Net P/L by Month", "I21")
bar_from("BY PAIR", "Net P/L by Pair", "B37")
bar_from("BY STRATEGY", "Net P/L by Strategy", "I37")

for w in wb.worksheets:
    w.sheet_properties.tabColor = BLUE
wb.active = 0
wb.save(OUT)
print("saved", OUT)
