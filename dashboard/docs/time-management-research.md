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

---

# Round 2 (Dec 29, 2026): a multipurpose dashboard for personal and business use

Asked for by Keith: what else would make Chadwick Core more useful for time management, appointments,
work task tracking and Gantt-style planning, and what makes a dashboard work for both personal and
business use. **Research only: nothing here is built yet.** The questions at the end need Keith's
answers first.

## What makes a dashboard work (design evidence)

| # | Finding | Source | Strength | Implication |
|---|---|---|---|---|
| 11 | A dashboard is "the most important information needed to achieve one or more objectives, consolidated on a single screen so it can be monitored at a glance." Every extra item costs attention. | Stephen Few, *Information Dashboard Design* (perceptualedge.com) | Practice, widely cited | Each page needs one clear question it answers; the rest goes one click deeper. |
| 12 | Position and length are read "preattentively" (in under a second) and map best to amounts. Color and shape are good for flagging categories, poor for comparing amounts. | Nielsen Norman Group, "Dashboards: making charts and graphs easier to understand" | Strong (perception research) | Use bars and positions for hours, load and progress. Keep color for status (late, soon, done), as the Hub already does. |
| 13 | Boundary theory: people either **segment** work and personal life or **integrate** them. Tools that force the wrong style add stress. People also use their devices to draw that line on purpose. | Bulger et al. 2007 (855 citations); Kossek 2016, with a short style survey; Golden & Geisler 2007 | Strong | A single dashboard for both is fine, **if** it has a clear Work / Personal / All switch that hides the other side when wanted. |
| 14 | Visible work-in-progress limits (Personal Kanban: "visualize your work, limit WIP", starting at 1–3 items) reduce half-done work and switching. | Benson & Barry, *Personal Kanban*; Kanban University | Practice; weak direct trials | An optional "Doing" limit on the Projects board, with a gentle nudge rather than a hard block. |

## Appointments

| # | Finding | Source | Strength | Implication |
|---|---|---|---|---|
| 15 | Reminders improve attendance; text reminders beat no reminder (moderate-quality evidence). Effective but "not optimal": timing and content matter. | McLean et al. 2016 systematic review (PMC4831598); Al-Turbag 2026 meta-analysis | Strong | Appointments should get two default reminders (e.g. 1 day and 1 hour before) instead of one. |
| 16 | Scheduling systems with automatic reminders lead to more on-time cancellations and rescheduling. | Boone et al. 2022 (PubMed 35172242) | Moderate | Make "reschedule" a one-tap action on an appointment, not a delete and re-add. |
| 17 | Booking tools converge on the same basics: buffer time before and after, travel time, clear time zones, prep notes or checklists, and holds that block double booking. | Scheduling software guides (Amelia, Rework, 2026) | Practice | A distinct **appointment** type: location, buffer, travel, prep list and who it's with, plus a clash warning. |
| 18 | Calendars can be shared as a read-only ICS feed (Google's "secret address in iCal format", Outlook's published calendar). | Google Calendar help; ICS subscription guides | Fact | We can show work and personal calendars on the dashboard read-only, without giving it a password. Caveat: a browser page can't fetch most feeds directly (CORS), so it needs either a file import or a tiny relay. |

## Work tasks and Gantt charts

| # | Finding | Source | Strength | Implication |
|---|---|---|---|---|
| 19 | Core Gantt features that make it useful rather than decorative: **dependencies** (B can't start until A ends), **milestones** (zero-length markers), the **critical path** (the chain that sets the end date), and a **baseline** (original plan vs current). | Virginia Tech *Principles of Project Management*, ch. 8; TeamGantt, Instagantt guides | Strong (standard PM practice) | The Timeline has bars, drag, resize, owners and estimates. Missing: dependency arrows, milestones, critical path highlight, baseline ghost bars, skipping weekends. |
| 20 | Off-the-shelf option: **Frappe Gantt** is MIT-licensed, SVG, has no dependencies, and supports drag, resize, progress, dependency arrows and "ignore periods" (weekends and holidays). | github.com/frappe/gantt | Fact | Two paths: extend our own Timeline (keeps the themes and motion exactly as they are), or adopt Frappe Gantt (faster, but its look would need heavy restyling for 9 themes). Recommendation: **extend our own**, borrowing Frappe's feature list. |
| 21 | Planning fallacy fix: compare estimates with actual time, then apply your own personal multiplier (reference-class forecasting). | Buehler et al. 1994; Kahneman & Tversky | Strong | Log actual time from the focus timer against a task, then show "you usually take 1.4× your estimate". |

## How the popular tools split the problem

| Style | Examples | What it does | Fit for Chadwick Core |
|---|---|---|---|
| Auto-scheduler | Motion, Reclaim | Places tasks into free calendar gaps automatically and reshuffles them when things move. | Partial: an "Auto-place this task in my next free slot" button, never silent reshuffling. |
| Guided daily planner | Sunsama, Akiflow | A 10-minute ritual: pull tasks into today, time-block them, then shut down at the end of the day. | Strong fit: the "Your day" strip and Top 3 already lean this way; add plan and shutdown steps. |
| Goals and OKRs | Notion and Airtable OKR templates, Geckoboard | Objective → 2–4 measurable key results → weekly check-in. | Useful for the business side: link projects to a quarterly goal and show progress. |

## Gap check (round 2)

- **Appointments:** 🟡 the calendar has events and reminders · ❌ appointment type (place, buffer, travel, prep) · ❌ clash warning · ❌ second reminder · ❌ one-tap reschedule · ❌ external calendar import (ICS).
- **Work tasks:** ✅ Projects board, people, Workload, Timeline · ❌ dependencies · ❌ milestones · ❌ critical path · ❌ baseline · ❌ WIP limit · ❌ estimate vs actual.
- **Personal + business:** 🟡 areas exist · ❌ one Work / Personal / All switch across every page · ❌ goals or OKRs linked to projects.
- **Daily rhythm:** ❌ guided plan-my-day and shutdown (carried over from round 1).

## Highest-value candidates (evidence × gap × effort)

1. **Work / Personal / All switch.** Evidence 13; small to build; makes every other page cleaner.
2. **Gantt upgrade on our own Timeline:** dependency arrows, milestones, critical path highlight and skipping weekends. Evidence 19 and 20; medium effort.
3. **Appointment type** with buffer, travel time, prep checklist, two reminders, clash warning and one-tap reschedule. Evidence 15–17; medium effort.
4. **Calendar import (ICS file now, live feed later).** Evidence 18; a file import is small, a live feed needs a relay.
5. **Estimate vs actual** using the focus timer, with a personal multiplier. Evidence 21; small to medium.
6. **Guided plan-my-day and shutdown.** Round 1 plus the Sunsama pattern; small to medium.
7. **Goals (OKR-lite)** linked to projects. Practice-based; medium effort.

## Open questions for Keith (round 2)

8. Which matters most first: appointments, work projects (Gantt), or the personal/work split?
   *Settled (Dec 29, 2026):* the Work / Personal switch first (built), then appointments and the Gantt upgrade together (built).
9. Is the work side just you, or will others' tasks be tracked too (a team)? This decides how far the Gantt and people features need to go.
10. Where do work and personal calendars live (Google, Outlook, a work system)? Is a manual .ics file import OK to start, or does it need to stay live?
11. Do appointments need travel time and a location (in-person visits), or are they mostly calls and virtual?
   *Settled:* mostly routine or medical visits. Built: Medical and Routine kinds, place, travel time, two reminders, prep list, clash warning, reschedule, and 3-month and 6-month repeats.
12. Gantt depth: just dependencies and milestones, or also the critical path and baselines (plan vs actual)?
   *Settled:* all of it ("all together"). Built: links with push-along, milestones, critical path, saved plan with drift, order-clash flags and weekend shading.
13. Should the work side stay hidden outside work hours (a segmenter), or is everything always visible (an integrator)?

### Decisions after Round 2 (Dec 29, 2026)

- **Class schedule** (new request): Keith's school calendars are *dated* (sessions, exams, holidays, due dates) rather than a weekly timetable. Built: import from CSV, .ics or PDF with a review step, exams and due dates as tasks reminded a day before, and Remove all per import. Files are read in the browser only.
- **Entertainment tab** (new request, next): merge YouTube, Music and Watch & Play into one tab with the music player, a built-in video player for downloaded clips kept on the device, and YouTube via **Google sign-in** (Keith's choice). Open point: Google's API lists YouTube playlists and channels but not YouTube Music likes or uploads, and sign-in needs a Google Cloud client ID that Keith creates.
