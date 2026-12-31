# Chadwick Core: time-management research and improvement backlog

Gathered 2026-12-22 at Keith's request, for review before any changes. **Nothing here is built yet.**
Keith's guiding rule for every improvement: **aesthetics and look matter as much as practicality and
functionality.** Each change has to fit the existing themes (Noir default, Volcano, Ember, Nebula,
Blaze, Light), the custom icon set and the motion style, and must stay simple to use.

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

---

# Round 3 (Dec 30, 2026): workflow controls

Asked for by Keith: better interactive workflow controls (slicers and filters, blocker and dependency
flags, quick entry and automation), each placed where it is actually useful. **Assessment only: nothing
here is built yet.** The questions at the end need Keith's answers first.

## Evidence

| # | Finding | Source | Strength | Implication |
|---|---|---|---|---|
| 22 | A filter removes items that miss a criterion; faceted navigation combines several filters. Facets are more powerful but cost more attention, and "a simple filter can often be easier to understand and faster to use." | Nielsen Norman Group, "Filters vs. Facets" (Whitenton) | Practice, widely cited | Give each page two to four filters chosen for that page, not one giant filter panel everywhere. |
| 23 | Show the filters that are on, as removable chips, with a one-click "Clear all" and a result count. Keep the filters in place when someone leaves and comes back. Don't jump the page when a filter changes. | NN/g "Applying filters"; Carbon Design System; Baymard benchmark (20–28% of sites fail to show applied filters) | Practice, benchmarked | Every filter bar shows what's on and how to undo it; filters are remembered per device. |
| 24 | **Blocked** (something stops work that could otherwise happen) is different from **waiting** (in a queue, or handed to someone). Mark a block *in place*, with a reason, an owner and a start date; blocked items still count as work in progress and keep ageing. A separate "Blocked" column hides where things stalled. | Kanban University Guide (2025) and glossary; Nave; AgileFever | Practice (standard Kanban) | Blocked is a flag on a task or step, not a status column. Show its age ("blocked 3 days") and who can clear it. |
| 25 | **Blocker clustering:** keep the reason for each block after it clears, group them by cause and tally the days lost. The causes that cost most are the ones to fix. | Magennis & Leopold, InfoQ 2015; Kanban Maturity Model | Practice | A small "What held you up" tally in Insights, from blocker reasons. |
| 26 | Quick entry works best as one line read "the way you'd say it", with each understood piece highlighted before saving and easy to undo when the parser guesses wrong (e.g. "monthly" in "monthly report"). Common tokens: dates, times, `p1`–`p4` priority, `#project`/`@label`, "every …" repeats. | Todoist Quick Add help | Practice (widely copied) | Extend our add bar with priority, area, estimate, repeat and project tokens, and show chips of what it understood before Enter. |
| 27 | People misuse automation they over-trust and abandon automation that surprises them or raises false alarms. The fix is *calibrated* trust: show what the automation did and why, and let people turn it off. | Parasuraman & Riley 1997 (Human Factors); Lee & See 2004 | Strong | Automation stays visible, each rule has an on/off switch, every automatic change goes in an activity list with Undo, and nothing reshuffles silently. |

## What the dashboard has now

- **Filters:** ✅ Work/Personal/All switch everywhere · ✅ Today task chips (Today, Upcoming, All open, Done) · ✅ Projects: area, person and search · ✅ search on notes, journal, videos, songs, IT Lab · ✅ global search (Ctrl+K). ❌ no priority, blocked or "has time" filter on tasks · ❌ no status, priority or due-soon filter on Projects · ❌ no person or critical-path filter on the Timeline · ❌ no kind toggles on the Calendar · ❌ no date range on Insights · ❌ no "filters on" summary or Clear all anywhere.
- **Blockers and dependencies:** ✅ project status Waiting and Blocked, with a "stuck" count · ✅ step links on the Timeline with push-along, critical path and order-clash flags. ❌ tasks can't be waiting or blocked · ❌ steps can't be flagged blocked with a reason · ❌ no age on blocks · ❌ finishing something doesn't tell you what it unblocked.
- **Quick entry:** ✅ add bar Auto mode reads dates and times ("dentist Tue 4pm") · ✅ chat capture. ❌ no priority, area, estimate, repeat or project tokens · ❌ no preview of what was understood · ❌ no quick add straight into a project or a board column.
- **Automation:** ✅ repeats, two reminders, new-day rollover, Gantt push-along, class exams to tasks. ❌ no follow-up reminder for waiting items · ❌ nothing unblocks dependants · ❌ no "all steps done, close the project?" · ❌ no record of automatic changes.

## Proposal: what goes where

**1. Filters and slicers (only where lists get long)**
- *Today task list:* a slim row beside the existing chips with Priority, Blocked/Waiting and "Has time" toggles, plus counts. Applied filters as chips with Clear all.
- *Projects (Board, People, Timeline, Workload):* add Status, Priority and Due (this week, this month, overdue) to the area, person and search controls that are already there. Timeline adds "Critical path only" and "Blocked only".
- *Calendar:* the legend becomes the slicer: tap Tasks, Events, Appointments or Classes to show or hide them.
- *Insights:* one date-range slicer (7, 30 or 90 days).
- *Not added:* Journal, Mind Map, Entertainment and IT Lab already have search; more controls there would be clutter (evidence 11, 22).

**2. Blocker and dependency flags**
- *Tasks and project steps:* a **Waiting on** flag (who, and a follow-up date) and a **Blocked** flag (a reason, or "blocked by" another task or step). Flagged items get a small badge with their age, dim slightly and drop out of the "Next" suggestion on Today.
- *Projects board:* cards show "2 blocked · 1 waiting". The Timeline outlines blocked bars and draws a dashed line from the blocker.
- *Today:* a one-line "Stuck" strip (count and oldest age), shown only when something is stuck.
- *Insights:* "What held you up": blocker reasons tallied by days lost (evidence 25).

**3. Quick entry**
- *Add bar:* new tokens, all optional: `!` or `!high` for priority, `#work` or `#personal` for area, `30m` or `2h` for an estimate, `every Monday` or `every month` to repeat, `+Garage` to add a step to that project, `waiting Sam` to set the flag. Chips show what was understood before Enter; tap one to undo it.
- *Board columns and Timeline rows:* a small "+ add" line that creates a step right there.

**4. Automation (built-in rules with switches, not silent)**
- When a waiting item reaches its follow-up date, remind me.
- When I finish a task or step, unblock what was waiting on it and tell me.
- When every step of a project is done, offer to mark the project done.
- Each morning, offer to move overdue tasks to today in one tap (an offer, never automatic).
- Every automatic change goes in an "Automation activity" list with Undo. Each rule has an on/off switch in Settings.
- *Not built:* silent auto-scheduling or reshuffling (evidence 27; the round 2 decision against the Motion style).

*Built (Dec 30, 2026):* flags with age badges, the Stuck strip and the held-up tally; filters on Today, Projects, Timeline and Calendar; quick-entry extras with chips; the four automation rules with switches and an Undo list (`flow.js`).

## Open questions for Keith (round 3)

14. Blocked and Waiting flags: on everyday tasks and project steps, or project steps only?
   *Settled (Dec 30, 2026):* both tasks and project steps.
15. Which areas first: filters, blocker flags, quick entry or automation? Or all together, as with the Gantt?
   *Settled (Dec 30, 2026):* all four together.
16. Automation: the fixed set of switchable rules above, or a build-your-own "when X, do Y" rule maker?
   *Settled (Dec 30, 2026):* the fixed set of rules, each with an on/off switch and Undo.
17. Quick-entry style: short symbols (`!high #work 30m`), plain words ("high priority, work, 30 minutes"), or both?
   *Settled (Dec 30, 2026):* both symbols and words, with chips showing what was understood.
9. *(Still open from round 2)* Is the work side just you, or will other people's tasks be tracked too?


---

# Research round 4: family appointments and homeschool lesson plans (Dec 30, 2026)

Keith's request: track appointments for family members, and track his daughter's homeschool lesson plans.

## Evidence

28. **One colour per person beats one colour per category** on a family calendar. The question people ask of a family calendar is "whose is this?", and a person colour answers it at a glance. Keep a neutral colour for whole-family events, and add initials past about five people. ([Callie, "How to color-code a family calendar"](https://callie.so/blog/color-code-family-calendar))
29. **Family calendars filter by person and allow several people on one event** (the parent driving plus the child going), with reminders for the people on it. ([Cozi Calendar](https://cozi.com/calendar); [Mazí family calendar](https://meetmazi.com/family-calendar); [Agendas family calendar](https://agendasapp.com/tools/family-calendar))
30. **Homeschool planners share one core loop:** children → subjects (days taught, minutes) → a list of lessons spread over school days → check off. Several planners let you paste a curriculum's table of contents as the lesson list. ([Homeschool Planner, Microsoft Store](https://apps.microsoft.com/detail/9nkn7prml590); [Eduscena](https://eduscena.com/blog/eduscena-for-the-traditional); [Rigamaroo](https://rigamaroohq.com))
31. **Missed days shift lessons forward instead of losing them.** "Missed a day?" moves every unfinished lesson to that subject's next school day, in order. Some planners also offer per-lesson *Extend* (another day) and *Skip*. ([Homeschul](https://homeschul.com/homeschool-lesson-planner-with-attendance-tracking); [Eduscena](https://eduscena.com/blog/eduscena-for-the-traditional); [HomeEd Planner Pro "Panic Button"](https://play.google.com/store/apps/details?id=com.nimscraze.homeed_planner_pro))
32. **Records build themselves from checked lessons:** a checked lesson marks a school day and adds its minutes, with present / half day / absent marks. ([Homeschool Planner](https://apps.microsoft.com/detail/9nkn7prml590); [Homeschul](https://homeschul.com/homeschool-lesson-planner-with-attendance-tracking))
33. **What the law asks varies widely by US state.** Some states ask for nothing. Indiana asks for a daily attendance record (180 days recommended). New York asks for 900 hours (grades 1–6) or 990 hours (7–12), an IHIP and quarterly reports. Pennsylvania asks for a portfolio with a reading log by title and work samples. A sensible default anywhere is days or hours taught, subjects covered, a reading list and a few dated work samples. ([EveryHomeschool record-keeping guide](https://everyhomeschool.com/guides/homeschool-record-keeping-2026), citing 8 NYCRR §100.10, 24 P.S. §13-1327.1 and the IDOE help sheet; [PencilGo by-state table](https://pencilgo.com/homeschool-records/by-state); [Porchlight attendance table](https://porchlight.school/homeschool-attendance-requirements)) The dashboard must not claim to give legal advice. It should only count against targets Keith types in.
34. **Child view:** some planners have a simple "kid mode" showing one child's day as big cards to check off, with a held button for the adult to leave. ([Homeschool Planner](https://apps.microsoft.com/detail/9nkn7prml590))

## What the dashboard has now (gap check)

- **Appointments** are tasks with an `appt` block: type (routine or medical), with whom (the provider), place, duration, travel, prep list and two reminders. **There is no "for whom" field.** The Family *area* exists, but it is an area, not a person: "Mom's dentist" and "daughter's check-up" look the same.
- **People** exist only inside Projects (project people and step "who"). There is no shared family member list and no per-person colour.
- **School** (school.js) imports a *dated* class calendar (classes, exams, due dates, breaks). That fits a school that publishes dates. Homeschool lessons are a *sequence* (Math lesson 1, 2, 3…) that the parent spreads over days and that slides when a day is missed, so the importer doesn't fit.
- **Insights, the calendar, flags and quick entry** (round 3) could all be reused for both features.

## Proposal

**A. Family members (shared by everything).** A small list of people, each with a name, a colour from a theme-safe palette and an emoji or initial, edited once. "Me" is always first.
- Appointments and tasks get a **For** field (one or more people). The calendar, the "Your day" strip and appointment chips show a person dot in that colour.
- A **person filter** on the calendar and Today, beside the round 3 slicers.
- Quick entry: "@Mia dentist Tue 3pm" sets For.
- Reminders still come to this dashboard (one user). Nothing is sent to other people.

**B. Homeschool page** (new page in the menu, own icon).
- **Students** (your daughter; more can be added later) → **subjects** (name, colour, days taught, minutes per lesson) → **lessons** (a list; paste a table of contents, one per line).
- **Plan:** lessons are spread over each subject's school days from a start date, skipping days off and breaks you mark.
- **Today:** a "School today" card on the Today page and her lessons on the "Your day" strip. Check off with optional notes and score.
- **Missed a day?** moves unfinished lessons to the next school day in order, with Undo. Per-lesson Extend and Skip.
- **Records:** attendance (present / half / absent, set automatically when a lesson is checked), hours by subject, reading list by title, and a progress meter against days or hours targets you type. Printable, or save as PDF, by date range.
- Uses the existing calendar, Insights (lessons done per week), flags (a lesson can wait on supplies) and sync.

**Not proposed:** grades, GPA or transcripts unless asked; AI-written lesson plans; anything that claims to know a state's rules.

## Open questions for Keith (round 4)

18. Family members on appointments: a person colour dot plus a person filter (evidence 28–29), or only a "For" name with no colours?
   *Settled (Dec 30, 2026):* a colour per person, a person filter and @Name in quick entry.
19. Lesson plans: subject lesson lists spread over school days that slide when a day is missed (evidence 30–31), or simple dated lesson entries typed one by one?
   *Settled (Dec 30, 2026):* subject lesson lists spread over school days, with Missed a day, Extend and Skip.
20. Records: attendance and hours only, also a reading list and work samples, or no records? Which state, so the targets can be pre-filled for you to confirm?
   *Settled (Dec 30, 2026):* attendance, hours and a reading list, with a printable record. No state named, so the day and hour targets are typed in by Keith.
21. Where should homeschool live: its own page plus a "School today" card on Today, or only inside Calendar/Projects? Should there be a simple view your daughter can use on the tablet?
   *Settled (Dec 30, 2026):* its own page, a School today card on Today, lessons on the calendar, and a kid view for the tablet.

*Added during the build (Dec 30, 2026):* Keith can download his daughter's schedule, so the Homeschool page also **imports a schedule** (CSV, calendar .ics, PDF or pasted text). Every row is checked in a review step before it's added: dated rows keep their day and undated rows join the subject's lesson list.

## Round 5: outside calendars (Google Calendar and iCalendar)

Keith asked: "Is there a way to pull in Google calendar events and Icalendar file to pull in calendar feeds".

### Evidence and constraints

35. **Google Calendar API** offers read-only scopes (`calendar.readonly`, `calendar.events.readonly`), so the dashboard can list events without being able to change anything. Source: https://developers.google.com/workspace/calendar/api/auth
36. **The dashboard already has Google sign-in** (the Entertainment tab's YouTube connection, an access token kept in memory only). The same client ID can ask for a calendar scope separately, so YouTube users aren't asked for calendar access unless they choose it.
37. **iCalendar (RFC 5545)** is the common file format for calendar exports, and the dashboard already reads it for the class calendar and the homeschool importer (`scICS` in school.js). Source: https://www.rfc-editor.org/rfc/rfc5545
38. **Feed links (webcal:// or https://…ics) can't be read directly from a web page**: most calendar servers don't allow cross-site reads, so a browser-only app would need a relay server. Adding a feed to Google Calendar ("From URL") and reading it through the API avoids that. Google refreshes those feeds on its own schedule, not instantly. Source: https://support.google.com/calendar/answer/37100

### Open questions for Keith (round 5)

22. Google Calendar: read-only sync, two-way sync, or a one-time import?
   *Settled (Dec 30, 2026):* read-only sync. Sign in, choose calendars, events refresh on their own, and nothing is changed in Google.
23. iCalendar: upload a .ics file, subscribe through Google, or subscribe to a feed link directly (Docker relay)?
   *Settled (Dec 30, 2026):* upload a .ics file, with a review step.
24. Outside events: show them as read-only items, or copy them into tasks?
   *Settled (Dec 30, 2026):* show them as read-only items with a source badge, not copied. "Make a task" turns one into a task when wanted.

*Built (Dec 30, 2026):* Google Calendar read-only sync (`gcal.js`): calendar choices, whose calendar and Work/Personal side per calendar, events on the calendar, the day panel and the Your day strip, event details with Make a task. A .ics file upload was already available through Calendar → Import class calendar.

## Round 6: a Library for PDF books and Google Books

Keith asked: "Is it possible to create a page to view my pdf books collection or Google books".

### Evidence and constraints

39. **File System Access API**: `showDirectoryPicker()` lets a page read a folder the person picks (Chromium browsers, secure contexts such as localhost). The folder handle can be kept in IndexedDB; on a later visit the page asks again with `requestPermission()`, and Chrome 122+ can offer "Allow on every visit". It isn't available in cross-origin frames, so the Claude link falls back to `<input type="file" webkitdirectory>` for one visit. Source: https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api
40. **Google Books API**: `mylibrary/bookshelves` and `mylibrary/bookshelves/{id}/volumes` list a person's shelves and books. It needs the `https://www.googleapis.com/auth/books` scope; there is no read-only scope. Purchased books can't be downloaded as files, only opened in Google Play Books. Source: https://developers.google.com/books/docs/v1/reference/mylibrary/bookshelves/volumes/list
41. **pdf.js** is already bundled (for the PDF class-schedule import), so the reader and covers need no new library.

### Open questions for Keith (round 6)

25. Sources: a PDF folder, Google Books, or both?
   *Settled (Dec 31, 2026):* both.
26. Reading: a reader inside the dashboard, or open books in another app?
   *Settled (Dec 31, 2026):* a reader inside the dashboard that remembers the page.
27. Extras: progress and status; search, sort and collections?
   *Settled (Dec 31, 2026):* both.
28. Placement: its own page, a Today card, or both?
   *Settled (Dec 31, 2026):* its own Library page, plus a Continue reading card on Today.

*Built (Dec 31, 2026):* the Library (`library.js`): PDF folder with covers, an in-page reader that saves the page, Google Books shelves, status, search, sort, collections and Continue reading on Today.
