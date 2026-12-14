# Mood Sync (React)

The Mood Sync turntable as a React app (Vite + React 18, JavaScript).

## Run it

```bash
npm install
npm run dev
```

Then open http://127.0.0.1:8795/ — use `127.0.0.1`, not `localhost`: it's the redirect URI
registered with the Spotify app, and Spotify rejects `localhost`.

`npm run build` makes a production build in `dist/`; `npm run preview` serves it on the same port.

## Accounts and MySQL

Optional: with the server in `../server` running, people can sign up and their sessions, diary, demo
likes and journeys are saved in MySQL. See `../server/README.md`. Without it the app works as before
and keeps everything in the browser. In the app: `src/state/accountStore.js` logs in and loads,
`outbox.js` sends changes and holds them while the server is away.

## Put it online

`dist/` is a plain static site with relative paths: upload the folder to any static host (Netlify,
Cloudflare Pages, GitHub Pages). The demo library works for everyone. For Spotify, register the new
address as a Redirect URI in the Spotify dashboard and add it to `SPOTIFY_SITES` in
`src/engine/spotify-config.js`. `npm run build:claude` makes the version for claude.ai.

## How it's put together

- `src/engine/` — the non-UI engines, unchanged from the static site: the player and its
  procedural audio, the demo library, Spotify sign-in / library / playback, ReccoBeats moods,
  and the background layers (the WebGL scenery, drifting petals, cursor light, scroll reveals).
  The engines announce changes with `moodsync:*` DOM events.
- `src/state/` — small stores that React reads with `useSyncExternalStore`: the player and its
  clock, the library, the listening session, Up next, the Spotify connection, which dialogs are
  open, toasts, and the vinyl finish. `persistence.js` and `sessionStore.js` save the player's
  settings, the queue and listening sessions in this browser's localStorage; disconnecting
  Spotify removes that account's records from them.
- `src/engine/composer.js` writes the demo records' music; `journey.js` plans mood journeys;
  `mood-card.js` and `recap-card.js` draw the cards. `src/state/diaryStore.js` keeps the diary.
- `src/engine/scenes.js` — the light and weather for each mood; `src/state/appearance.js` applies
  them along with light/dark mode, whose colours are in `src/styles/dark.css`.
- `src/components/` — every piece of UI: header, hero, turntable and the record's data layer,
  the info panel, Up next, the record wall, the session (with its chart), Afterlight, the mini
  player, all dialogs and the toast stack. Dialogs render into `<body>` so the shared dialog
  manager can make the page inert behind them.
- `src/styles/` — the static site's stylesheets, unchanged, plus `react.css` for the classes
  that replaced inline styles.

StrictMode is off on purpose: the audio, WebGL and Spotify engines are singletons that start once.
