# Second Brain: personal dashboard

A dark, game-console-style dashboard for time management and a "second brain", plus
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

**Each device keeps its own data.** To move or copy data between your PC and tablet, use
**Export** (⤓) on one and **Import** (⤒) on the other.

## Sections

| Section | What it does |
|---|---|
| **Today** | Shortcut tiles, Top 3 priorities, focus timer (Pomodoro), tasks with due date, time, priority and reminder, today's schedule with a "Now" marker, upcoming reminders, Inbox |
| **Calendar** | Month view of tasks and time blocks. Click a day to plan it, drag a task to another day to reschedule, schedule unscheduled tasks with one click |
| **Brain** | Notes organized as Inbox, Projects, Areas, Resources and Archive, with tags, pinning and search |
| **Watch & Play** | Movies, shows, games, books and podcasts with a status and a 1–5 star rating |
| **Music** | Saved songs and playlists. YouTube, YouTube Music and Spotify links play in a mini player that keeps going while you switch sections |
| **YouTube** | Favorite channels by @handle with categories, plus a Watch later queue |
| **Research** | Wikipedia preview (save to Brain in one click), one-box search across general, gaming review and IT sources, reference links, saved resources |

Shortcuts: **Ctrl/Cmd + K** quick capture, **/** search notes. Click any task to edit it.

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

## Your data

- Everything is stored in this browser's `localStorage` under `secondbrain.v1`.
  It does not sync across browsers or devices.
- Use **Export** (⤓) regularly to download a JSON backup, and **Import** (⤒) to restore it
  or move to another device. Importing replaces the current data.
- The only network calls the page makes itself are the Wikipedia preview (`en.wikipedia.org`).
  Players load from `youtube-nocookie.com` and `open.spotify.com` only when you press play.

## Security

- All user text is rendered with `textContent`, never as HTML.
- Links are limited to http/https and re-checked on render, including imported data.
- Players are built from parsed video and playlist IDs, never from a raw pasted URL.
- A Content-Security-Policy limits scripts to this folder, frames to YouTube (no-cookie) and
  Spotify, and network calls to Wikipedia.

## Test

```bash
NODE_PATH=$(npm root -g) node dashboard/tests/smoke.mjs
```

Runs a headless Chromium pass over every section (network mocked) and fails on any page error.
Set `SHOTS_DIR=/some/dir` to save screenshots.
