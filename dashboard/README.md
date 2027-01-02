# Chadwick Core 2 OS: personal dashboard

A dark, game-console-style dashboard for time management and a personal knowledge base ("second brain"), plus
entertainment, music, favorite YouTube channels and research tools. Plain HTML, CSS and
JavaScript: no build step, no accounts, no server.

## Open it

Quickest: double-click `index.html`.

Best: serve the folder over http(s). That makes it **installable** (its own window on PC,
an icon on a tablet's home screen), **work offline**, and send **desktop/tablet notifications**:

```bash
cd dashboard && python3 -m http.server 8000   # then open http://localhost:8000
```

## Use it on a PC and a tablet

The layout adapts to phones, tablets (portrait and landscape) and desktops, with larger touch
targets on touch screens.

- **PC (Chrome / Edge):** open the page, then use the install icon in the address bar
  (or ⋮ → *Install app*). It opens in its own window and can be pinned to the taskbar.
- **iPad (Safari):** Share → *Add to Home Screen*. Reminder notifications on iPad only work
  from the home-screen app (iPadOS 16.4+).
- **Android tablet (Chrome):** ⋮ → *Install app* / *Add to Home screen*.

Installing needs the page to be served from `http://localhost` or an `https://` address. To reach it
from a tablet, host the `dashboard/` folder on any static host (GitHub Pages, Netlify, Cloudflare
Pages), or serve it on your home network.

### Tablet + PC with sync (GitHub Pages)

The repo is ready to serve on GitHub Pages (root `index.html` redirects to `dashboard/`, and `.nojekyll` is in place). Only the app's code goes on the site; your data stays in each browser and syncs encrypted.

1. On github.com open **relm1200/web → Settings → Pages**. Under *Build and deployment* choose **Deploy from a branch**, pick the branch that has the latest dashboard and **/ (root)**, then **Save**. After a minute or two the site is at **https://relm1200.github.io/web/**.
2. On the tablet open that address in Chrome, then ⋮ → **Add to Home screen / Install app**.
3. Press **⇅ Sync** on the PC (Docker, `localhost:8080`) and on the tablet, with the same token (or a second one) and the **same passphrase**.

Every push to that branch updates the site; the tablet shows the **Reload** bar like Docker does.

## Run it in Docker (optional)

The dashboard folder includes `Dockerfile` and `compose.yaml`, which run Chadwick Core 2 OS in a small web-server container at the same address every time. `.dockerignore` leaves the tests, build tools and notes out of the container.

1. Install **Docker Desktop** (free for personal use) and wait until it says *Engine running*.
2. Open PowerShell in the `dashboard` folder. In Windows 11, right-click an empty area of the folder and choose **Open in Terminal**.
3. Run `docker compose up -d --build`, then open **http://localhost:8080**.

- **Bring your data:** browsers keep data separately for each address, so the new address starts empty. Use **⤓ Export** on your old copy and **⤒ Import** at localhost:8080, or connect **⇅ Sync**. The theme, Gemini key, music files and Armored Core build don't come across; set them again.
- **Start with your PC:** in Docker Desktop, tick **Settings › General › Start Docker Desktop when you sign in**. The container restarts by itself after that.
- **Update:** copy in the new files, then run `docker compose up -d --build` again. Your data stays in the browser, so updates don't touch it. An open dashboard notices the new version (when you return to the tab, or within the hour) and shows **A new version of Chadwick Core 2 OS is ready · Reload**; click **Reload** to switch.
- **Keep it patched:** the image uses `nginx:alpine-slim` and applies the latest Alpine security fixes when it's built. About once a month, or whenever a scan such as `docker scout cves dashboard-chadwick-core:latest` flags something, run `docker compose build --pull --no-cache` and then `docker compose up -d`.
- **Stop:** `docker compose down`.
- **Phone or tablet:** they can open `http://<this PC's IP>:8080` on home Wi-Fi while the PC is on. Offline mode only works on `localhost` or https addresses.

## Use it inside Claude (no GitHub setup)

The same dashboard also runs as a private page in your Claude account:
**https://claude.ai/artifact/RcsiC5y8JjEv5d9t1b7ex3**. Open that link on your PC and your tablet, in a
browser or the Claude app, signed in to the same Claude account.

- **Saving and sync are automatic.** Everything is saved to a private area of your Claude account that only
  you can read, and every device that opens the page stays in step. No token or passphrase is needed.
- **What's different there:** Claude pages can't embed players or call other websites, so YouTube and Spotify
  open in a new tab instead of playing in the page, and Wikipedia search gives you a link rather than an
  in-page summary. Reminders show as in-page alerts with a chime while the page is open (no system
  notifications), and Export saves through Claude's download prompt.
- To rebuild it after changing the code: `node dashboard/tools/build-claude.mjs` writes `dashboard/dist/claude/`,
  which is what gets uploaded to Claude.

## Sync between PC and tablet

Press **⇅ Sync** in the top bar (on phones: *Sync* under the greeting) and follow the steps:

1. Create a GitHub **fine-grained token** at github.com → Settings → Developer settings →
   Personal access tokens → Fine-grained tokens. Give it **Account permissions → Gists: Read and write**
   and nothing else.
2. Paste the token and choose a **passphrase** (it can't be recovered, so keep it safe).
3. On the other device, do the same with the **same passphrase**.

How it works:
- Your data is **encrypted on the device** (AES-256-GCM, key from your passphrase via PBKDF2-SHA256,
  310,000 rounds) and stored as one file in a **secret Gist** on your GitHub account. GitHub only
  stores the encrypted file and can't read your data.
- It syncs a few seconds after each change, every minute while open, when you return to the app,
  and when you come back online. The dot on the Sync button shows status (green synced, blue syncing,
  grey offline, red needs attention).
- Changes **merge item by item**: edits to different tasks or notes on both devices are all kept,
  and deletions carry over. If the same item is edited on both devices, the newest edit wins. If two
  devices upload at the same moment, the one that lost re-uploads a few seconds later.
- The theme stays per device. The token and passphrase are stored only on that device.
  Exported backups never include them.
- To stop syncing on one device: Sync → *Turn off on this device*. To stop everywhere, also delete the
  token (and, if you like, the "Chadwick Core sync (encrypted)" Gist) on GitHub.

Without sync, use **Export** (⤓) on one device and **Import** (⤒) on the other.

## Appointments

An appointment is a task with a few extra details. Type "dentist Tue 3:30pm" in the add bar (or pick **Appointment** in its menu), or open any task and tick **This is an appointment**.

- **Medical** (🩺) or **Routine** (📅). Words like dentist, doctor, checkup, physio or lab work make it Medical. Haircut, oil change, vet or "appointment" make it Routine.
- **With** and **Place**, a **Length**, and **Travel time**. Travel shows as a striped lead-in on the "Your day" strip, and the strip says "Leave by …" when it's coming up.
- **Two reminders** by default: a day before and an hour before.
- **Bring or prepare** list. Medical appointments start with insurance card and ID, current medicines and questions to ask. It shows as "prep 1/3" on the task.
- **Clash warning** when it overlaps something else that day, counting travel time.
- **Reschedule** button on the reminder, which opens it with the date ready to change.
- **Repeats** every 3 or 6 months (or any other repeat) for routine checkups. Each new one keeps the details with a fresh prep list.

Medical details stay in your browser and in your encrypted sync, like everything else.

## Entertainment

One menu item (**Media** on phones) with four tabs: **Watch & Play**, **Music**, **Videos** and **YouTube**.

**Videos:** clips and videos you downloaded.
- **Add videos** keeps them in this browser on this device only (never uploaded or synced). **Play once** plays a file without keeping it.
- Each video gets a still and its length, and remembers where you stopped.
- Speed (0.5× to 2×), Loop, Picture in picture and full screen. Keys: space or K, J and L for 10 seconds back and forward, F for full screen.
- Starting a video pauses the music player. MP4 and WebM play everywhere; MOV and MKV depend on the browser.

**YouTube account:** sign in with Google to list your playlists (with Liked videos) and subscriptions.
- One-time setup: make a free Google Cloud client ID (YouTube Data API v3, a Web client), paste it under **Setup**, and add the address shown there under *Authorized JavaScript origins*.
- Read-only: the dashboard can't change or post anything. The sign-in lasts about an hour and is never saved or synced; the client ID and the list of playlist names stay on this device.
- Play a playlist here, or open it in YouTube Music or YouTube. Private playlists and Liked videos open on YouTube.
- Sign-in works from Docker at `http://localhost:8080`, or another `https://` address you add in Google Cloud. It doesn't work when `index.html` is opened from a folder.

## Google Calendar (read only)

Your Google calendars show on the dashboard's calendar, the day panel and Today's "Your day" strip. Nothing in Google is ever changed.

**One-time setup** (uses the same Google Cloud project and client ID as the YouTube connection):
1. In console.cloud.google.com, pick that project. Go to **APIs & Services → Library**, search **Google Calendar API** and click **Enable**.
2. Go to **Google Auth Platform → Data access → Add or remove scopes**, tick `.../auth/calendar.readonly`, then **Update → Save**. While the app is in Testing mode, your account must be listed under **Audience → Test users**, the same as for YouTube.
3. In the dashboard, go to **Calendar → Google Calendar → Connect Google Calendar** and allow *See your calendars*.

**Using it**
- Tick the calendars to show. Holiday calendars start switched off.
- **Whose** links a calendar to a family member, so the person filter covers it, e.g. a school calendar to your daughter. The **side** links it to the Work / Personal switch.
- Events show as read-only items with the calendar's colour and name. Click one for details, **Open in Google Calendar** or **Make a task**. Once you've made a task from an event, it shows only once, as the task.
- **Keeping it current:** while you're signed in, events refresh every 15 minutes. Google sign-in lasts about an hour. After that the last copy keeps showing until you click **↻ Refresh now**.
- **School or sports feeds:** add the feed link in Google Calendar (**Other calendars → + → From URL**). It then comes through here. Google refreshes those feeds on its own schedule.
- **Privacy:** the sign-in token stays in memory only. Event names and times are kept on this device (not synced). **Remove from this device** deletes them.

## Class calendar import

On **Calendar**, press **Import class calendar** and pick your school's calendar as a **CSV**, an **.ics** file (the "export" or "subscribe" file most school systems offer), or a **PDF**.

- It finds each dated item and guesses what it is: 🎓 class, 📝 exam, 📌 due date, 🌴 no class (holidays, breaks), or 🏫 school event. A range like "Mar 8–12 Spring break" becomes one item per day.
- A review list opens first. Fix a date, time, name or kind, or untick a row, before anything is added.
- By default, exams and due dates become tasks with a reminder a day before. Classes and breaks go on the calendar and, with a time, on the "Your day" strip.
- Each import is listed under **Classes & school** with **Remove all** (and Undo).
- The file is read in your browser and never uploaded. A scanned PDF (a photo of a page) has no text to read. For those, use the CSV or .ics export instead.

PDFs are read with Mozilla's pdf.js (Apache 2.0, in `vendor/pdfjs`), which loads only when you pick a PDF.

## Project timeline (Gantt chart)

On **Projects → Timeline**:

- **Links**: in a project, set a step's **After** to the step it waits for. An arrow joins them. Moving or stretching a step pushes the steps that wait on it to the next workday. A step that starts before the one it waits for has finished gets a red dashed arrow and an "Order clash" flag.
- **Milestones**: the ◆ button on a step makes it a key date, drawn as a diamond.
- **Critical path**: highlights the chain of steps that sets each project's finish date.
- **Save plan / Show plan**: Save plan remembers today's dates. Later moves show a faint dashed bar where it was planned, a "+2d" tag on the bar, and "2d behind plan" by the project.
- Weekends are shaded.

## Work / Personal switch

Under the date at the top of every page is a three-way switch: **All · Work · Personal**.

- **Work** shows only items in the Work area. **Personal** shows Home, Personal and Family. **All** shows everything.
- It filters Today (tasks, the "Your day" timeline, schedule, reminders list and badges), the Calendar, Projects (board, people, timeline, workload), the Mind Map and its Hub.
- Anything with no area, such as a loose task or a time block, shows on both sides, so nothing is ever lost.
- Things you add while on Work or Personal are filed under that side automatically.
- The choice is saved on each device, like the theme, so your work PC can stay on Work while your tablet stays on Personal.
- Reminders still pop up for everything, whichever side you're on. Search, Brain, Journal, Insights and media always show everything.
- Keyboard: Tab to the switch, then use the arrow keys.

## Waiting, blocked, filters and automation

**Waiting and Blocked flags.** Any task or project step can be marked *Waiting on someone* (who, and a follow-up date) or *Blocked* (by another task or step). Use **Waiting on someone or blocked?** in the task editor, or the flag button on a step in the project editor.
- A small badge shows on the item with how long it has been stuck (⏳ Sam 4d, ⛔ 2d). Click it to change or clear the flag.
- Today shows a **Stuck** strip: how many are blocked or waiting, the oldest, and which need a follow-up today.
- Flagged tasks are never suggested as "Next". Board cards count flagged steps. On the Timeline, flagged bars get a dashed outline, a dashed line runs from the blocking step, and **⚑ Only flagged** narrows the view.
- Insights has **What held you up**: days lost to each reason in the chosen period.

**Filters.**
- Today's Tasks card: **! High**, **⚑ Waiting or blocked** and **⏱ Has estimate**, each with a count. **Clear filters** turns them off.
- Projects: **Status** (including *Stuck*), **Priority** and **Due** (overdue, within a week, within a month, no date). What's on shows as chips with **Clear all**.
- Calendar: the legend (Tasks, Appointments, Events, Classes) works as a show/hide filter.
- Filters are remembered on each device.

**Quick entry.** The add bar at the top understands extras, as symbols or words:

| Type | Means |
|---|---|
| `!`, `!high`, `p1`, "urgent", "high priority" / `!low`, "low priority" | priority |
| `#work`, `#home`, `#personal`, `#family`, "for work" | area |
| `30m`, `2h`, "45 minutes", "an hour" | estimate (rounded to the nearest choice) |
| "every Monday", "daily", "weekly", "every 2 weeks", "monthly", "yearly" | repeat |
| `+Garage`, `+"Kitchen remodel"`, "to project Garage" | adds a step to that open project |
| "waiting on Sam", "waiting for Dr Lee" | marks it waiting, with a follow-up in 3 days |

Chips under the bar show what was understood. Tap a chip to keep those words as plain text.

**Automation** (the cog-and-spark button in the sidebar, or More → Automation on a phone): four rules, each with an on/off switch.
- Follow-up reminders on the follow-up date.
- Unblock: finishing a task or step clears the flags of anything it was blocking.
- An offer to mark a project done when its last step is finished.
- A daily offer to move overdue tasks to today.

Nothing is moved or rescheduled silently. Everything a rule changes is listed in **What they did**, with **Undo**. The switches sync between devices; the activity list stays on each device.

## Family members

Keep track of everyone's appointments, not just yours.

- **Add people** with the *Family members…* link (on the Homeschool page, or *Edit family…* in any task). Each gets a name, an emoji and a colour.
- **Whose is it:** in a task or appointment, the **For** row picks one or more people. In the add bar, type **@name**: `@Mia dentist Tue 3pm`. Their coloured dot shows on Today, the calendar and the "Your day" strip.
- **Filter by person:** the *Who* chips beside the Today filters and the calendar's Tasks / Appointments / Lessons switches show only one person's items. Click the chip again to see everyone.
- Reminders still come to this dashboard only. Nothing is sent to anyone else.

## Homeschool

Lesson plans and records for your daughter (or several students) on their own page.

1. **Add the student**, and link her to the family list so the person filter covers her lessons too.
2. **Add subjects:** the days each is taught, the minutes per lesson, and the lesson list. Paste a table of contents, one lesson per line. Lessons spread over the school days on their own.
3. **Or import her schedule:** *Import schedule* takes a downloaded **CSV** (Excel → Save As → CSV), a calendar **.ics** file, a **PDF** with text in it, or pasted text. You check every row (date, subject, lesson) before anything is added. Missing subjects are created for you.
4. **Each day:** tick lessons on the week grid, the **School today** card on Today, or the calendar. A lesson finished early counts today.
5. **Plans change:** *Missed a day?* marks the day absent and slides every unfinished lesson to that subject's next school day. In a lesson, **Extend +1 day** repeats it and **Skip** pulls the rest forward. A banner offers to move lessons left behind. Everything has Undo.
6. **Records keep themselves:** a day with a finished lesson counts as present, and its minutes count as hours. Click a day's mark to set ✓ present, ½ half day, ✕ absent or 🌴 day off (lessons skip days off). Add books to the **reading list**. Set **targets** (days and hours) and the school-year dates under the student's ⚙ settings. Choose **Print record** (or save as PDF) for a date range, or **CSV**.
7. **Kid view:** big, colourful lesson cards for the tablet. She taps a card when she's done. It stays on after a reload. A grown-up **holds** *Hold to exit* for a second to leave.

The dashboard only counts against the targets you enter. Check your own state's homeschool rules for what to keep.

## Projects: work, home, personal and family

**Projects** is for things bigger than a quick to-do. Each project has:

- an **area** (💼 Work, 🏠 Home, 🙂 Personal, 👪 Family), a **status** (Not started, In progress, Waiting on someone, Blocked, Done), a priority and a due date;
- **people involved**, each with their part (names only: nobody else needs an account);
- **what needs to be done**: a checklist of steps, each with who does it and by when, and a progress bar;
- **notes & updates**: a dated log of what happened and what's next.

Show it as a **Board** (drag cards between status columns) or by **People** (everyone's open steps, overdue first), and filter by area, person or search. **Today** lists steps that are due and projects that are waiting or blocked. Quick tasks can also be given an area, and the Tasks list can show a single area.

## Look

The menu, the Today tiles, the card titles and the logo use Chadwick Core 2 OS's own drawn icon set (line icons in `index.html`, not emoji), so they look the same on every device and take each theme's colors: an orange gradient in Ember, white and pink-violet in Liquid.

Click the theme button (◆) at the bottom of the sidebar, or **Theme** on a phone, to open the theme picker. Each theme has a small preview. Your choice applies right away and is saved on that device only, so your PC and tablet can each use a different theme.

- **Volcano**: midnight-navy panels with thin gold outlines, gold and cream highlights with dark text on them, a bold page title, Today tiles in gold, cream and navy, and layered ridges with gold edges along the bottom of the page. Its base rules are made from Ember's by `tools/volcano-theme.py` (run it after changing Ember); the hand-written extras sit after the generated block in `styles.css`.
- **Ember:** near-black armor-plate panels with burnt-orange accents and glowing orange edges (the Today tiles have a lit rim, panels an orange top seam), plus green and red numbers. Started from the TP2OS dashboard look; the colors are now taken from an orange-and-black mech design. The menu is a side rail on wide screens. The Mind Map matches in all three views: a black display with an orange seam and lit rim, an armor-orange core, and branches in the mech's colors (Research burnt orange, Tasks steel white, Projects lit amber). The Projects board's columns and cards are armor plates with a status-colored rim under each column heading, and the calendar's days are armor plates too (today has a lit orange rim, weekends a deeper plate), and the music player, the now-playing bar and the YouTube page use Ember's charcoal and orange.
- **Nebula:** black-navy with a large glowing blue swirl drifting slowly behind the page (original artwork in `img/nebula.svg`), frosted glass cards it glows through, multi-color Today tiles (blue Calendar, violet Brain, pink-purple Watch & Play, teal Music, red YouTube, amber Research, aqua IT Lab) that glow in their own color with a slow sheen of light sweeping across them, electric-blue accents and buttons, and warm orange highlights (the "now" line, badges, the busiest hour on Insights). The menu is a side rail on wide screens; phones use a lighter blur so scrolling stays smooth.
- **Light:** bright and clean, for daytime.

**Today tiles** are compact and share the full width of the page in every theme. On a PC or tablet they sit in one row as long as each tile can stay at least about 130 px wide (about 105 px on a tablet). Once more tiles are added than fit, they wrap into balanced rows, for example 6 + 5 rather than 10 + 1, with a shorter last row centered. `balanceHub` in `app.js` works out the column count. On a phone the tiles keep their own four-across grid.

Noir is the default. A device still on an earlier default (Volcano or Ember) moves to Noir once, and a device that was on a removed theme (Liquid, Cherry or Console) opens in Noir. Anything you pick after that is kept. Moving parts stop if your device is set to reduce motion.

## On your phone

On screens up to 760px wide (tuned for Samsung Galaxy phones) the dashboard switches to a phone layout (`mobile.js` + the "Phone layout" CSS block):

- A slim app bar with **Ask**, which opens the chat.
- A five-button bottom bar: **Today, Calendar, Brain, YouTube** and **More**. More opens a sheet with every other page plus Sync, Theme, Export and Import; a dot on More means a page inside it has something waiting.
- The greeting and capture box show on Today (capture also on Brain); other pages start straight with their content.
- Add it to your home screen from Samsung Internet (menu → Add page to → Home screen) or Chrome (⋮ → Add to home screen / Install app) to open it full screen like an app. Sync keeps it in step with your PC.

## IT Lab

A page just for IT (menu → **IT Lab**):

- **Link library** of about 120 trusted sites in eight groups (each shows 8, with **Show all** for the rest): Windows, Linux, PC parts & hardware, Command line & tools, Computer fixes, Networking & security, IT courses & certs (Udemy, Microsoft Learn, Professor Messer, CompTIA, Cisco, Google, AWS) and AI learning & research. The built-in links live in `itlab.js` (`IT_LIBRARY`) and are easy to edit.
- **Pin** (☆) any link to the row at the top. **+ Add link** saves your own link into a group; your links sync and also show under Research → IT & tech.
- **Filter** searches every link and command at once (try "dns", "drivers" or "Python").
- **Fix-it commands** (about 95) for Windows, PowerShell, networking, drives & hardware and Linux, each with a **Copy** button and a note on what it does. Those that need an administrator prompt are marked *Admin*.

## All about Armored Core VI

On **Watch & Play**, below your watch list, is a gamer's guide to *Armored Core VI: Fires of Rubicon*. The YouTube page's AC6 card links to it.

- **Overview**: what the game is, its modes, and tips for new pilots.
- **Controls**: default layouts for PC (keyboard and mouse), PlayStation and Xbox, with a keyboard or controller diagram. On a phone the table shows only the platform you pick.
- **Moves**: boosting, Quick Boost, Assault Boost, stagger, charge shots, melee, repair kits, scan, Core Expansions and weapon bays. Inputs follow your platform. Also shows the four leg types.
- **Build planner**: pick frame parts, inner parts, arm weapons (melee in the left arm) and both back units (shields in the left back only) to see total load, EN load and arms load against their limits, the same checks the Garage makes before a sortie. Your build is saved on this device only, as `secondbrain.ac6Build`. Arm weapons moved to a back slot with the Weapon Bay upgrade aren't covered.
- **Parts & weapons**: every weapon type, plus sortable, filterable stat tables for arm weapons, melee weapons (13), back weapons (40), shields (7), heads, cores, arms, legs, boosters, FCS and generators.

All text is original and every diagram was drawn for this page; there is no game art or logos. Frame parts and arm weapons come from the community tables at armoredcore6.wikidot.com. Melee weapons, back weapons and shields come from the Armored Core Wiki on Fandom at patch 1.09. Both are CC BY-SA 3.0. Default controls come from the Fextralife AC6 wiki. Patches up to 1.09 may have changed some numbers, so the in-game Assembly screen is the final word.

## Chat

Press **Ask** (bottom right, or Ctrl+J) to chat with an assistant that sees your tasks, Top 3, schedule, projects and note titles, and can make changes for you: add a task, tick one off, add a time block, set a Top 3 slot, save a note to the Inbox, or search your notes. Each change shows as a ✓ line in the chat.

- **Inside Claude** the assistant is Claude. Claude asks you once to allow it; nothing to set up.
- **Anywhere else** (the downloaded copy, GitHub Pages) it is **Google Gemini**: press ⚙ in the chat and paste a free API key from Google AI Studio (aistudio.google.com → Get API key). The key stays in that browser only (`secondbrain.geminiKey`): it is never synced or exported, and is sent only to Google. You can change the model name there too.
- **Notebooks** tab: keep links to your Gemini notebooks (NotebookLM) and open them in one tap. Google offers no way for other pages to show or chat with a NotebookLM notebook, so they open in their own tab. **Copy my dashboard** copies a text summary of your tasks, schedule, projects and notes that you can paste into a notebook as a source. Saved notebooks are Research links in the *Notebooks* category, so they sync.

## Living details

The Today page moves with your day (`motion.js`):

- **Sky** in Today's schedule: it follows the clock (sunrise, daytime, golden hour, night). The sun or moon travels an arc, stars come out at night, and your blocks sit as pins along the day, with the current and next ones labelled and a line for now.
- **Your day** (top of Today): a full-width hour strip with today's time blocks and timed tasks as pills (dashed pills are tasks), a glowing "now" line and a "Now / Next … in 25 min" line. Click any time on the strip, or **+ Add block**, to add a block there. Pills that would touch stack in a second row. Under the strip, three **rings** fill as the day goes on: tasks done (goal 5), focus minutes (goal 2 h) and Top 3 (out of the priorities you set), the same goals as **Your week**.
- **Add bar, Auto mode** (the default): type naturally and it shows how the line will be added before you press Enter. A time makes an event on that day ("dentist Tue 4pm", "lunch 12:30", "call mom at 4"; a time already past today means tomorrow). A date alone makes a task due then ("pay rent dec 28", "groceries tomorrow"). Anything else goes to the Inbox. Start with "todo" to force a task, or "note:" to force a note; pick Note or Task in the menu to skip the reading.
- **Sunrise meter** on Top 3: a sun rises over a horizon as you finish your priorities (with "2 of 3 done"), and its rays turn when all are done.
- **Your week**: a Monday-to-Sunday grid of tasks done, focus minutes and Top 3, with bars that fill toward each day's goal (5 tasks, 120 focus minutes, all of your Top 3) and totals that count up. Tasks come from your synced data; focus and Top 3 history is kept on each device (`secondbrain.weeklog`, 60 days).
- **Motion**: ticking something off sets off a small spark burst, cards rise in when a page opens, Today tiles tilt toward the pointer, the focus timer glows while it runs, and gold or ember motes drift behind Volcano and Ember.
- **Animated components** (chosen in the Motion playground, `docs/motion-playground.html`): numbers **roll** like an odometer when they change (Insights stat cards, Your week, focus count, Today's rings); Insights charts **draw themselves** when the page opens or the range changes; a ring that reaches its goal **pops and throws sparks**; with a mouse, a soft **spotlight** follows the pointer across cards; a **light travels around the focus timer** card while it runs (green on a break); a finished task **slides away** and the list glides up, and new tasks drop in; on the first visit of the day the greeting **types itself out** (per device, `secondbrain.greetTyped`); Research and Chat show a **loading shimmer** until results arrive, then results fade up in turn. All of it stays still when the device asks for reduced motion.
- **Journal** (`journal.js`): jot down thoughts as a private stream, newest first and grouped by day. Each entry can have a mood (1–5) and an energy level (1–5), and #tags turn into filters. An optional writing prompt (shuffle or hide it) helps when the page is blank. Alongside: a 30-day **mood and energy** trend, **On this day** (a week, months or years ago today), and a tag list. Search the journal, edit or delete entries (with Undo), and Ctrl+Enter saves. Entries sync and are encrypted like everything else; the unsaved draft stays on this device (`secondbrain.journalDraft`). Search everything (Ctrl+/) finds journal entries too.
- **Mind Map → Hub** (`hub.js`, a fourth view next to Orbit, Tree and Outline):
  - **Hub network:** a glowing core with your open tasks and project steps in clusters around it, grouped by area, by project or by due date. Each dot is colored by status (late, due soon, on track, no date, done this week); late clusters get a flowing wire.
  - **Focus panel:** pick a cluster or a dot to see what it connects to (people, due date, estimate, project, next step, notes that mention it) as a small diagram, and a "What's at risk" list: late, due soon, steps nobody has, people over-planned, dated items with no estimate.
  - **People × projects:** a grid of who holds how many open steps in each active project, with late ones in red and "On team" for people with nothing open.
  - Built from your data every time; only the grouping is remembered on this device (`secondbrain.hubgroup`).
- **Planning tools** (`plan.js`):
  - **Time estimates:** tasks and project steps take an optional estimate (15 m to 40 h).
  - **Timeline** (Projects → Timeline): every project is a row and its dated steps are bars across 2, 4 or 12 weeks, with a today line, the project's due date, and Late / At risk flags. Drag a bar to move it, or drag an end to change its length; the arrow keys do the same (Shift changes the length). When a step ends later, the steps after it that would overlap move along. Hours booked per day are stacked by area underneath.
  - **Workload** (Projects → Workload): the next 10 working days for you and the people in your projects. Days over a full day (8 h, changeable) turn red. Pick a day to see what fills it, who has room, and hand a step over to them. Steps spread their estimate over their working days; tasks count on their due day.
  - **Undo:** finishing or deleting a task, deleting a note, step or project, moving a step and handing one over all show an Undo bar for 7 seconds.
  - **Status line on Today:** one calm line under the date, such as "Logo routes 1 day late · You're over on Thursday". Each part opens the right place. It stays hidden when nothing needs attention.
  - **Search everything:** Ctrl+/ (or /, or the magnifier) finds tasks, notes, projects, steps, links and pages.
  - **Accent colors:** Sun, Sky, Mint, Lilac or Rose on top of any theme, in the theme picker (per device, `secondbrain.accent`).

All of it stops if your device is set to reduce motion.

## Mind Map

**Mind Map** in the menu shows everything in Chadwick Core 2 OS as a map. Choose which map to see:

- **Everything:** one map with three branches from the Chadwick Core 2 OS center: Research, Tasks & schedule, and Projects.
- **Research:** your saved links, grouped by category, plus the resource notes from Brain.
- **Tasks & schedule:** today's Top 3, open tasks by area (Work, Home, Personal, Family), and the next 7 days of your schedule.
- **Projects:** each project by area, with its open steps and the people involved.

These maps build themselves from your data and update as it changes.

Three ways to see a map, using the buttons at the top right:

- **Orbit** (the default): a glowing core in the middle, with branches on rings around it. Links glow and flow, and a readout in the corner counts what's in each branch. The animation stops if your device is set to reduce motion.
- **Tree:** the same map as left-to-right branches.
- **Outline:** the same map as an indented list.

- **Your own bubbles:** click any bubble, then use "Add a bubble here" (or the "＋ Bubble" button) to attach your own idea, question or reminder. Your bubbles can hold notes and a color, and can be moved under a different bubble. They sync like everything else.
- **If an item is finished or removed:** a bubble you attached to it moves to the center of its map instead of disappearing.
- **Move around:** drag a bubble to move it, and its branch comes along. Drag empty space to look around. Scroll or pinch to zoom. The small circle next to a bubble folds or unfolds its branch.
- **Saved per device:** where you put bubbles and which branches are folded. "Tidy up" puts everything back.
- **Open:** opens the task, note, project or link behind a bubble.
- **Find in this map:** highlights matches and unfolds the way to them.
- **Outline:** shows the same map as an indented list, which is easier on a phone.

## Desktop app: your own folders

Inside Claude, the dashboard can be installed as an app on a Mac, Windows or Linux computer (Claude desktop app → open the dashboard → **Files** → **Install as app**, or **Install as app** in the artifact's menu). The installed app gets a **Files** section:

- **Your folders:** add folders such as `~/Music`, `~/Videos` or `~/Documents` (or use the quick-add buttons) and browse them. The list is kept on that computer only.
- **Music:** songs in folders marked *Music* appear in the music player under "From your folders", with the same EQ. They play straight from disk; nothing is copied.
- **Videos** play in a window in the dashboard (very large ones open in your usual player). **Other files** open in their own app, or show in their folder.
- **Pin** any file or folder (☆) to see it on Today under **Quick files**.
- **Reminders** can use the computer's own notifications.

The first time, the app asks to *allow folder access*. Claude's prompt says the app could run programs and change files, because that's what the permission covers in general. This dashboard only reads folders you add, opens files you click, and never deletes, moves or changes files or runs programs. In a browser, on a tablet or on the GitHub Pages copy, the Files section stays hidden.

## Library (PDF books and Google Books)

Open **Library** in the menu. Books from your PDF folder and your Google Books shelves show as one bookshelf.

- **PDF folder:** click **Choose PDF folder** and pick the folder with your books (subfolders are included). The dashboard reads the files where they are: nothing is copied, uploaded or changed. Chrome and Edge remember the folder; after a browser restart, click the folder button once to allow it again (Chrome can offer *Allow on every visit*). Other browsers, and the Claude link, pick the folder for one visit.
- **Covers** come from each book's first page and are kept on this device.
- **Reader:** click a book to read it inside the dashboard. Use ‹ ›, the arrow keys, Page Up/Down or the space bar to turn pages, Home/End to jump, and + − Fit to zoom. You can also tap the right or left side of the page. The page you're on is saved, so **Continue reading** on Today and the Library brings you back to it.
- **Status and collections:** ⋯ on a book sets Not started, To read, Reading or Finished, and adds it to your own collections. Search finds titles, authors and folder names. Sort by recently read, title, newest or progress.
- **Google Books:** click **Connect Google Books**. It uses the same Google client ID as YouTube. One-time setup in console.cloud.google.com, in the same project:
  1. **APIs & Services → Library**: search **Books API** and click **Enable**.
  2. **Google Auth Platform → Data access → Add or remove scopes**: add `https://www.googleapis.com/auth/books` and save.
  3. Your account must still be listed under **Audience → Test users**.

  Google only offers one permission for Books, and it includes changing shelves; the dashboard only reads them. Shelves map to status (Reading now → Reading, To read → To read, Have read → Finished). Google books open in Google Play Books. The sign-in stays in memory only; the book list is kept on this device.

Status, page and collections are saved with the rest of your dashboard data, so backups and sync include them. Your files and covers are not.

## Themes

The eleven themes are Noir, Volcano, Ember, Nebula, Blaze, Dusk, Flame, Slate, Prism, Tiger and Light:

- **Noir** (the default): flat, not glass. Solid black and charcoal cards with soft drop shadows, solid coral cards between them (Focus timer, calendar side panel, Insights hours), flat red sweeps in card corners and a glowing coral ring in the top-right corner. Shortcut tiles alternate coral and charcoal.
- **Volcano**: midnight navy with gold outlines, cream and lava orange, and a bold title (more detail above).
- **Ember**: charcoal and orange, in colours taken from an orange-and-black mech.
- **Nebula**: black-navy with a glowing blue swirl, frosted glass cards and electric-blue accents.
- **Blaze**: deep navy panels with bright orange, orange light pouring in from the corners, glossy orange pill buttons, orange card titles, bold titles and Nebula-style multi-color shortcut tiles (Calendar in orange).
- **Dusk**: flat like Noir, in navy (#0B132B, #1C2541), slate (#3A506B), sky blue (#5BC0DE), sand (#F4D6B0) and burnt orange (#D97706). Solid navy cards, solid orange cards with navy text, flat orange sweeps, a sky-blue ring top-right and orange light from the bottom-left. Shortcut tiles alternate orange and slate.
- **Flame**: flat like Noir, in warm charcoal and flame orange (#FF7A1A) with amber highlights. Orange cards and buttons carry dark text so they stay readable. Best with Puffed cards on.
- **Slate**: soft and muted, in ink navy (#202332) and sand tan (#BC9876) with slate blue and a grey-blue ring. Tan cards and buttons carry navy text. Lovely with Puffed cards on.
- **Prism**: near-black cards with colour only in bright gradients, like a set of glowing charts: pink-to-violet buttons and pills, a mint-to-blue Focus card with dark text, pink-to-violet sweeps and calendar panel, and shortcut tiles that each get their own gradient underline and icon colour.
- **Tiger**: flat like Noir, in black (#0D0D0D), deep brown (#5A2B0B), tiger orange (#F97300), amber (#FFC107) and cream (#FFF3D6). An orange Focus card and an amber calendar panel with black text, shortcut tiles alternating orange and brown, brown sweeps, cream text and an amber ring.
- **Light**: a bright version for daytime.

**Puffed cards** (Theme → Card style) is an on/off switch that works with every theme: cards, tiles and the side rail become matte raised slabs lit from the top-left, accent buttons and pills get a soft shine and a darker lip, and text boxes sit pressed into the card. Glass themes (Nebula, Blaze) turn solid while it's on. It's saved on each device, like the theme and accent colour.

Fonts: **Manrope** for text, **Outfit** for headings and **Geist Mono** for the clock and timer, all under the SIL Open Font License (see `fonts/OFL-*.txt`) and bundled locally so they work offline. The background (`img/liquid-bg.jpg`) is generated for this project.

## Dashboard Overseer (AI change review)

`.claude/agents/dashboard-overseer.md` is a Claude Code subagent that reviews any change to the dashboard before it ships. It reads `CLAUDE.md`, runs `tests/audit.mjs` (every page × every theme × Puffed on/off × desktop, phone and tablet: errors, missing files, sideways scrolling, unnamed buttons, hard-to-read text, the offline file list and the theme lists in the docs) and `tests/smoke.mjs`, then checks the change against a yes/no list (themes, Puffed cards, reduced motion, cache bump, privacy, CSP, docs). It reports **Ready to ship** or **Not ready** with suggested fixes, and never changes code itself. In Claude Code, ask something like "review my dashboard changes"; start a new session after adding it so Claude picks it up.

## Sections

| Section | What it does |
|---|---|
| **Today** | Greeting with your name ("Good Morning" until noon, "Good Afternoon" until 6 PM, then "Good Evening"; the name is built in and can be changed with **✎**), a **Your day** timeline, slim shortcut tiles, Top 3 priorities, focus timer (Pomodoro), tasks with due date, time, priority and reminder, today's schedule with a "Now" marker, upcoming reminders, Inbox |
| **Calendar** | Month view of tasks and time blocks. Click a day to plan it, drag a task to another day to reschedule, schedule unscheduled tasks with one click |
| **Brain** | Notes organized as Inbox, Projects, Areas, Resources and Archive, with tags, pinning and search |
| **Insights** | How your days are going over the last 7 days, 4 weeks or 8 weeks: a stat row (tasks done, focus time, Top 3 days, events, notes captured) with the change from the period before, a daily trend with the previous period dashed behind it (tasks or focus minutes; hover for a day's numbers), when you get things done by hour, tasks by area, and a by-weekday table with your best day. Tasks, events and notes come from synced data; focus and Top 3 come from this device's 60-day log. The range is remembered on each device (`secondbrain.insightsRange`). |
| **Watch & Play** | Movies, shows, games, books and podcasts with a status and a 1–5 star rating |
| **Music** | Saved songs and playlists. YouTube, YouTube Music and Spotify links play in a mini player that keeps going while you switch sections. The player for songs on this device has **playlists** (up to 50, each holding up to 200 songs) with a numbered list, a fill bar (e.g. 37 / 200), total time, "Now playing: song 12 of 37", a ✓ on songs played this session, and ↑ ↓ or drag to reorder; next and previous follow the playlist's order. It also **sorts music by genre** on its own: the genre tag is read from each file (MP3, FLAC, OGG/Opus, M4A, WAV) on the device, songs in folders named after a genre count as that genre, songs are grouped under genre headings, and one click turns a genre into a playlist. Tap a song's genre to set or fix it. Playlists and genres stay on the device, like the songs |
| **YouTube** | Favorite channels by @handle with categories, a Watch later queue, an Armored Core VI hub (beginner tips, builds, boss guides, story and endings, challenges), a Gaming card, and Topics: save your own topics with a few searches each, or add a ready-made one (Tech & IT, AI, Trading & forex, Personal finance, Home & DIY, Music). Every button is a YouTube search that opens in a new tab |
| **Research** | Wikipedia preview (save to Brain in one click), one-box search across general, gaming review and IT sources, reference links, saved resources |

Shortcuts: **Ctrl/Cmd + K** quick capture, **/** search notes. Click any task to edit it.

## Music player

The Music section has a player for songs stored on your PC or tablet:
- **Add music** (or drag files onto the player on a PC) to pick MP3, M4A/AAC, WAV, OGG/Opus or FLAC files.
  They're saved in that browser on that device. They aren't uploaded anywhere, so add them on each device
  you want to play them on. FLAC and OGG don't play on some older iPads.
- Play/pause, previous/next, seek, volume, shuffle and repeat (all or one song). A now-playing bar stays at the
  bottom while you use other sections, and tablet lock-screen controls work where the browser allows.
- **10-band equalizer** (31 Hz–16 kHz, ±12 dB) with a preamp, presets (Bass boost, Vocal, Rock, Pop, Hip-hop,
  Electronic, Jazz, Classical, Loudness, Podcast…), an on/off switch and a limiter so boosts don't distort.
  Your EQ settings sync between devices along with the rest of your data.

## Reminders

- Give a task a due date (and optionally a time), then choose when to be reminded: at the due
  time, 5/15/30/60 minutes before, or 1 day before. Tasks without a time use your default
  reminder time (9:00 AM unless you change it in the Reminders card).
- When a reminder is due you get a chime, an on-screen card (**Done**, **Snooze 10 min / 1 hour /
  Tomorrow**, dismiss) and, if you turn them on, desktop/tablet notifications.
- Reminders fire **while the dashboard is open** (a background tab or the installed app is fine;
  browsers may delay background tabs by up to about a minute). Reminders missed in the last
  24 hours show up when you open it again; older ones are skipped.
- No server is involved, so nothing can ring while the app is fully closed.

## Recurring tasks

- Set **Repeat** on a task (Today form, the calendar's day panel, or by tapping a task): every
  day, every weekday (Mon–Fri), weekly, every 2 weeks, monthly or yearly. A task with a repeat
  but no date starts today. Repeating tasks show a **↻** badge; hover or long-press it to see the rule.
- Ticking it off creates the next one with the same time, priority and reminder. If you finish
  late, the next date is the first one still ahead (no pile of missed copies). Un-ticking
  removes the copy it just created.
- **Skip this one** (in the task's edit dialog) moves it to its next date without completing it.
- Monthly tasks on the 29th–31st land on the last day of shorter months and go back to the
  original day afterwards (31 Jan → 28 Feb → 31 Mar). Yearly on 29 Feb works the same way.
- The calendar shows upcoming repeats as faint dashed **↻** items. Tap one to edit the series.
- With sync, finishing the same repeating task on both devices still gives one next task.

## Your data

- Everything is stored in this browser's `localStorage` under `secondbrain.v1`.
  It does not sync across browsers or devices.
- Use **Export** (⤓) regularly to download a JSON backup, and **Import** (⤒) to restore it
  or move to another device. Importing replaces the current data.
- The only network calls the page makes itself are the Wikipedia preview (`en.wikipedia.org`)
  and, if you turn it on, sync (`api.github.com`).
  Players load from `youtube-nocookie.com` and `open.spotify.com` only when you press play.

## Security

- All user text is rendered with `textContent`, never as HTML.
- Links are limited to http/https and re-checked on render, including imported data.
- Players are built from parsed video and playlist IDs, never from a raw pasted URL.
- A Content-Security-Policy limits scripts to this folder, frames to YouTube (no-cookie) and
  Spotify, and network calls to Wikipedia and (for sync) GitHub's API.
- Sync data is end-to-end encrypted. A wrong passphrase is refused and never overwrites the
  synced copy.

## Test

```bash
NODE_PATH=$(npm root -g) node dashboard/tests/smoke.mjs
```

Runs a headless Chromium pass over every section (network mocked) and fails on any page error.
Set `SHOTS_DIR=/some/dir` to save screenshots.
