# Chadwick Core: time-management research and improvement backlog

Gathered 2026-12-22 at Keith's request, for review before any changes. **Nothing here is built yet.**
Keith's guiding rule for every improvement: **aesthetics and look matter as much as practicality and
functionality.** Each change has to fit the existing themes (Volcano default, Ember, Liquid, Console,
Light), the custom icon set and the motion style, and must stay simple to use.

## Evidence (strongest first)

| # | Finding | Source | Strength | Dashboard implication |
|---|---|---|---|---|
| 1 | Time management is moderately linked to job performance and well-being, lowers distress, and helps life satisfaction more than performance. | Aeon, Faber & Panaccio 2021, PLOS ONE meta-analysis (158 samples) | Strong | Calm and clarity are goals too; avoid guilt and overload. |
| 2 | If-then plans (when X, I'll do Y at Z) improve goal attainment, d ≈ 0.65 over 94 tests; strongest for people who struggle with follow-through. | Gollwitzer & Sheeran 2006 | Strong | Tasks should carry a when/where cue. |
| 3 | Monitoring progress improves goal attainment (d ≈ 0.40, 138 studies), more when recorded or made visible. People avoid monitoring when progress is poor (the "ostrich problem"). | Harkin et al. 2016, Psych Bull; Webb et al. | Strong | Keep progress views; make them encouraging, never shaming. |
| 4 | Planning fallacy: people underestimate their own completion times; linking predictions to past experience removes the bias. | Buehler, Griffin & Ross 1994 | Strong | Time estimates vs actuals, plus buffers. |
| 5 | A specific plan for an unfinished goal stops it intruding on thoughts; capture alone is not enough. | Masicampo & Baumeister 2011 | Moderate | Inbox items need a clarify-into-a-plan step. |
| 6 | Mere urgency effect: people pick urgent low-value tasks over important ones, even when reminded. | Zhu, Yang & Hsee 2018, J Consumer Research | Moderate–strong | Separate importance from urgency; protect important non-deadline work. |
| 7 | Interruptions cost about 23–25 minutes to fully resume; people work faster but with more stress, and self-interrupt often. | Gloria Mark (UC Irvine); Mark, Gudith & Klocke 2008 | Moderate | Fewer and batched alerts, quiet hours, a focus mode. |
| 8 | Habits take about 66 days to become automatic (18–254); one missed day barely matters. | Lally et al. 2010 | Strong | Forgiving habit tracking ("x of last 7 days"), no streak resets. |
| 9 | Fixed Pomodoro breaks were no better than self-chosen breaks, and fatigue rose faster. Breaks themselves help. | Behavioral Sciences 2025 (n = 94); rest-break research | Moderate | Flexible timer, with a "break when ready" mode. |
| 10 | The 5–7 most important items go top-left; rank them with size and color; keep the first screen light. | Dashboard design guidance | Practice | Today should answer "what matters now?" in about 3 seconds. |

Practice-based methods with little direct research: GTD (capture, clarify, organize, reflect, engage)
with a weekly review; time blocking; the Eisenhower matrix; Ivy Lee (1–3 daily priorities); a daily
shutdown; matching hard tasks to peak hours.

## Gap check against the dashboard (Dec 2026)

Legend: ✅ have · 🟡 partly · ❌ missing

- **Capture / clarify:** ✅ quick capture and chat capture · 🟡 no "turn inbox note into a planned task" step.
- **Prioritize:** ✅ Top 3 · 🟡 a single priority scale; no importance vs urgency or Eisenhower view.
- **Plan when/where:** ✅ time blocks, calendar, recurring tasks, reminders · ❌ if-then cues · ✅ time estimates with a planned-vs-free-hours total (Workload) · ❌ buffer · ❌ external calendar import (Google/Outlook).
- **Focus:** ✅ focus timer · 🟡 no flexible-break mode · ❌ quiet hours and batched reminders · ❌ Now/Next focus view.
- **Track:** ✅ Your week grid, sunrise meter · ❌ estimate vs actual · ❌ forgiving habit tracker · 🟡 check the tone of progress displays on low days.
- **Review:** ❌ guided weekly review · ❌ daily shutdown · 🟡 Projects lack a "next action" prompt.
- **Well-being:** ✅ mood and energy check-in (Journal) · ❌ energy tags on tasks · ✅ "day is over-planned" signal (status line on Today).
- **Platform:** ✅ sync, offline, themes, responsive, AI chat, works without the chat.

Highest-value candidates (evidence × gap): if-then planning on tasks, a weekly review flow,
importance/urgency split, time estimates with a free-time total, and forgiving habit tracking.

## Open questions for Keith (to settle before building)

1. Main aim: less stress and more control, or more output?
2. Where do real appointments live (Google, Outlook, work)? Should we import them?
3. A daily ritual (plan and shutdown), a weekly review, or both? How many minutes for each?
4. Which habits, if any, to track?
5. Are reminders currently too many, too few or about right?
6. Willing to enter time estimates on tasks?
   *Settled (Dec 2026):* yes, as an optional field on tasks and project steps; items without one are left out of the totals. A full day is 8 hours (changeable). Built: the Workload grid, an over-planned warning in the Today status line, and the project Timeline.
7. Should new tools replace Today cards, live behind a Plan/Review mode, or both?
   *Settled (Dec 2026):* new planning tools go at the top of Today, and the existing cards stay below. The first ones are the "Your day" timeline and the add bar's Auto mode, with slim shortcut tiles between them and the cards.
