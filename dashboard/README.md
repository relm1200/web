# Second Brain: personal dashboard

A dark, game-console-style dashboard for time management and a "second brain", plus
entertainment, music, favorite YouTube channels and research tools. Plain HTML, CSS and
JavaScript: no build step, no accounts, no server.

## Open it

Double-click `index.html`, or serve the folder:

```bash
cd dashboard && python3 -m http.server 8000   # then open http://localhost:8000
```

## Sections

| Section | What it does |
|---|---|
| **Today** | Shortcut tiles, Top 3 priorities, focus timer (Pomodoro), tasks with due dates and priority, today's schedule with a "Now" marker, Inbox |
| **Calendar** | Month view of tasks and time blocks. Click a day to plan it, drag a task to another day to reschedule, schedule unscheduled tasks with one click |
| **Brain** | Notes organized as Inbox, Projects, Areas, Resources and Archive, with tags, pinning and search |
| **Watch & Play** | Movies, shows, games, books and podcasts with a status and a 1–5 star rating |
| **Music** | Saved songs and playlists. YouTube, YouTube Music and Spotify links play in a mini player that keeps going while you switch sections |
| **YouTube** | Favorite channels by @handle with categories, plus a Watch later queue |
| **Research** | Wikipedia preview (save to Brain in one click), one-box search across general, gaming review and IT sources, reference links, saved resources |

Shortcuts: **Ctrl/Cmd + K** quick capture, **/** search notes.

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
