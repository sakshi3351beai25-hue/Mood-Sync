# Mood Sync

**See the mood behind your music.**

An interactive digital turntable and mood-visualisation environment, built with
**HTML5, CSS3 and vanilla JavaScript** — no framework, no build step, no npm
dependencies. It runs entirely from the local library out of the box, and
connects to your real Spotify account when you give it a Client ID.

---

## Contents

- [Running it](#running-it)
- [The two modes](#the-two-modes)
- [Connecting Spotify](#connecting-spotify)
  - [1. Create a Spotify app](#1-create-a-spotify-app)
  - [2. Set the redirect URI](#2-set-the-redirect-uri)
  - [3. Add your Client ID](#3-add-your-client-id)
  - [4. Connect](#4-connect)
- [Deploying to Vercel](#deploying-to-vercel)
- [Scopes, and why each one is requested](#scopes-and-why-each-one-is-requested)
- [Spotify Premium and Development Mode](#spotify-premium-and-development-mode)
- [How mood data works](#how-mood-data-works)
- [Architecture](#architecture)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Attribution](#attribution)
- [Known limitations](#known-limitations)

---

## Running it

The app uses ES modules and an OAuth redirect, so it has to be served over
`http://` — opening `index.html` from disk will not work.

```bash
python3 dev-server.py
```

Then open **http://127.0.0.1:4173**.

Any static server works (`npx serve`, VS Code Live Server, …). There is no
build step and nothing to install.

> **Use `127.0.0.1`, not `localhost`.** Spotify only allows `http://` redirect
> URIs for explicit loopback addresses. `http://localhost:4173/` will be
> rejected when you register it.

---

## The two modes

Mood Sync is a complete application without an account. Connecting Spotify adds
your real listening on top; it never becomes a requirement.

| | **Demo Mode** | **Spotify Connected** |
|---|---|---|
| Audio | The built-in Web Audio synthesis engine | Your own Spotify player |
| Library | 12 hand-authored Mood Sync records | Spotify search, library and history |
| Mood values | Hand-authored energy / valence / tempo | Library match, labelled estimate, or unavailable |
| History | This browsing session | `GET /me/player/recently-played` |
| Personality | Session mood averages | Session mood averages **plus** your top artists and genres |

The header carries a small status chip — `● Demo Mode` or `● Spotify Connected`
— and clicking it opens the connection panel. That chip is the only permanent
piece of Spotify UI in the app.

**Mood Sync falls back to Demo Mode automatically** when you have never
connected, when authentication fails or is declined, when you disconnect, when
the token expires and cannot be refreshed, when Spotify returns an error, or
when you are offline. Nothing about the local experience depends on the network.

---

## Connecting Spotify

Mood Sync uses **OAuth 2.0 Authorization Code with PKCE**, the flow Spotify
recommends for browser applications. There is no client secret anywhere in this
project, and you should never add one — a secret in front-end code is public.

### 1. Create a Spotify app

Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard),
click **Create app**, and give it any name and description. Under **Which API/SDKs
are you planning to use?** tick **Web API**.

### 2. Set the redirect URI

In your app's settings, add this **exactly**, including the trailing slash:

```
http://127.0.0.1:4173/
```

Spotify compares the redirect URI byte for byte. A missing slash, a different
port, or `localhost` instead of `127.0.0.1` will all fail with
`INVALID_CLIENT: Invalid redirect URI`.

If you serve the app from somewhere else, register that origin instead — and
note that every non-loopback address must use `https://`. The connection panel
always shows the exact URI Mood Sync will send, so you can copy it from there.

### 3. Add your Client ID

Copy the **Client ID** from your app's dashboard page (not the client secret —
you will not need it). Then either:

**Permanently** — open [`js/spotify-config.js`](js/spotify-config.js) and set:

```javascript
export const SPOTIFY_CLIENT_ID = 'your_client_id_here';
```

**Or for a quick trial** — paste it into the field in the connection panel
(click the status chip). It is stored in this browser's `localStorage` only, and
"Forget Client ID" removes it.

If you serve the app from a fixed address and want to pin the redirect URI
rather than deriving it from the page, also set:

```javascript
export const SPOTIFY_REDIRECT_URI = 'http://127.0.0.1:4173/';
```

Leaving it `null` derives it from wherever the page is served, which is what you
want during development.

### 4. Connect

Reload, click the status chip, review the permissions, and press
**Connect Spotify**. You will be sent to Spotify, then returned to Mood Sync
with the deck mirroring whatever you are playing.

To go back to Demo Mode at any time, open the panel and press **Disconnect**.

---

## Deploying to Vercel

Mood Sync is static files with no build step, so Vercel needs no configuration:
import the repository, leave the framework preset as **Other**, and deploy.
`.vercelignore` keeps `dev-server.py` and the archive folder out of the upload.

Spotify keeps working — in fact HTTPS is what Spotify prefers. Three things
change, though:

### 1. Register the deployed redirect URI

Add your production URL to the Spotify dashboard, with the trailing slash:

```
https://your-project.vercel.app/
```

Keep the `http://127.0.0.1:4173/` entry too if you still develop locally —
a Spotify app can hold several redirect URIs.

### 2. Pin the redirect URI, or previews will fail

Left as `null`, the redirect URI is derived from whatever address the page is
served from. That is correct on production, but **every Vercel preview
deployment gets its own hostname** (`your-project-git-branch-you.vercel.app`),
and Spotify rejects any URI that is not on the allowlist.

So for a deployed app, pin it in [`js/spotify-config.js`](js/spotify-config.js):

```javascript
export const SPOTIFY_REDIRECT_URI = 'https://your-project.vercel.app/';
```

With it pinned, signing in from a preview deployment will land you back on
production. That is the trade-off; the alternative is allowlisting each preview
URL you care about.

### 3. A public URL does **not** mean the public can sign in

This is the one that surprises people. While your Spotify app is in Development
Mode it is limited to **five users**, each added by email under **User
Management** in the dashboard. Anyone else who presses *Connect Spotify* is
turned away by Spotify itself.

Everyone else still gets the whole app in Demo Mode — the deck, the mood engine,
the record shelf and the local library all work without an account, which is
exactly why Demo Mode exists. To open sign-in to the world you would need to
apply for Extended Quota Mode.

### On the Client ID being public

Your Client ID ships in the JavaScript and anyone can read it. That is fine and
expected: under PKCE the Client ID is an identifier, not a credential, which is
the whole reason this flow exists for browser apps. There is still no client
secret anywhere — and there must never be one in front-end code.

---

## Scopes, and why each one is requested

Mood Sync asks for the smallest set that supports the features it actually has.
The connection panel lists all of these in plain language before you authorise.

| Scope | Used for |
|---|---|
| `user-read-private` | Your display name and picture on the connection chip |
| `user-read-playback-state` | The current track, progress, device and shuffle/repeat state |
| `user-read-currently-playing` | Currently playing track when no full player state is returned |
| `user-modify-playback-state` | Play, pause, next, previous, seek, shuffle, repeat, volume, queue |
| `user-read-recently-played` | The Session Timeline |
| `user-top-read` | Top tracks and artists behind Listening Personality |
| `user-library-read` | Showing which records you have already saved |
| `user-library-modify` | Saving a track to your library when *you* press the heart |

Not requested: playlist scopes, follower scopes, image upload, or anything to do
with other users.

---

## Spotify Premium and Development Mode

Two things worth knowing before you connect, both consequences of Spotify's
February 2026 Web API changes rather than anything specific to Mood Sync:

- **The app owner needs an active Spotify Premium subscription.** Development
  Mode apps stop working if the owner's Premium lapses.
- **A new Development Mode app is limited to five users.** Each one has to be
  added by email under **User Management** in your app's dashboard settings
  before they can authorise.

Playback *control* additionally requires the listening account to be Premium —
Spotify returns `403` for play/pause/seek on free accounts. Mood Sync handles
that with a plain-language message rather than an error code, and reading
playback state continues to work.

---

## How mood data works

This is the part of Mood Sync most affected by the 2026 API changes, and the
part where it is most careful to be honest.

**Spotify's `/audio-features` and `/audio-analysis` endpoints are no longer
available to new Web API integrations.** Mood Sync therefore never calls them
and never presents anything as if it came from them. A Spotify track gets mood
values in exactly one of three ways, and the interface always says which:

1. **Mood Sync library match** — the track matches one of the 12 hand-authored
   records by title and artist, so it uses those real Mood Sync values.
2. **Mood Sync Estimate** *(off by default)* — a small local heuristic based on
   the artist's Spotify genres and the track's length. It is labelled as an
   estimate everywhere it appears, and **tempo is deliberately left blank**,
   because BPM genuinely cannot be inferred from metadata. Turn it on in the
   connection panel.
3. **Mood analysis unavailable** — the honest default. Gauges read `—` rather
   than showing a plausible-looking number.

Demo Mode tracks always use their own hand-authored values. The mood system
itself — energy, valence, tempo, classification, the 2D mood plane, the Mood
Journey curve, Listening Personality and the mood-flow recommendations — is
unchanged and fully intact in both modes.

---

## Architecture

```
index.html
css/
  style.css        Design tokens, palette, typography, header, base components
  components.css   Turntable, playback area, mood UI, modals, connection surface
  responsive.css   Mobile-first composition and breakpoints
js/
  data.js              12 tracks, 4 albums, 4 artist profiles (Demo Mode library)
  storage.js           localStorage persistence for likes and player state
  api.js               Local analysis service — the async Demo Mode data layer
  audio.js             Web Audio synthesis engine + vinyl crackle (Demo Mode only)
  player.js            Playback state for BOTH sources; emits the app's events
  turntable.js         Platter, tonearm physics, needle drop, click-to-seek
  mood.js              Gauges, ambient aura, 2D mood plane, journey, recommendations
  queue.js             Mood Sync queue + separate Spotify queue view
  history.js           Session timeline + Listening Personality
  collection.js        Record shelf, liked filter, Spotify library, album modal
  artists.js           Artist profiles + your Spotify top artists
  search.js            Local archive search + Spotify search
  theme.js             Turntable finish customiser
  focus.js             Focus mode timer and wind-down
  command.js           Command palette (⌘K)
  connection.js        Status chip and connection panel
  spotify-config.js    Client ID, redirect URI, scopes, tuning  ← edit this one
  spotify-auth.js      PKCE, callback, tokens, refresh, logout
  spotify-api.js       All Spotify HTTP; normalises every error
  spotify-adapter.js   Spotify shapes → Mood Sync shapes (the only place)
  spotify-sync.js      The single polling loop; the player's "remote"
  app.js               Wiring and UI sync. Deliberately contains no OAuth logic.
```

Spotify integrates *through* the existing modules rather than beside them:

```
Spotify API → Spotify Adapter → Player State
                                    ↓
       existing Player UI → Turntable → Mood UI
```

There is one player, one queue model and one set of events
(`moodsync:trackchange`, `playstate`, `timeupdate`, `likechange`,
`sourcechange`, `syncstate`, `authchange`). The whole Spotify integration runs
on a **single one-second timer**, which interpolates progress locally and hits
the network every five ticks — less often while paused, not at all while the
tab is hidden, and with backoff after failures.

---

## Keyboard shortcuts

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `←` `→` | Previous / next track |
| `L` | Save track |
| `Q` | Queue |
| `M` | Search |
| `F` | Focus mode |
| `?` | Shortcuts |
| `⌘K` / `Ctrl+K` | Command palette |

With the tonearm focused, `←` `→` seek (hold `Shift` for 30-second steps).

---

## Attribution

Track metadata, album artwork and artist images shown in Spotify Connected mode
are provided by Spotify. Artwork is displayed whole and unmodified — which is
why a Spotify track shows the typographic Mood Sync centre label on the vinyl
rather than a cover cropped into a circle, and why the full square cover appears
beside the track details with a link back to Spotify.

Mood Sync is an independent project and is not endorsed by, certified by, or
affiliated with Spotify. Spotify green appears only on the Connect button, as
Spotify's branding guidelines intend; it is never used as a Mood Sync interface
colour.

---

## Known limitations

- **Mood Sync does not stream Spotify audio.** It reflects and controls playback
  happening in your own Spotify client. If nothing is playing anywhere, the deck
  shows an intentional "Nothing playing" state with a link to open Spotify.
- Demo Mode audio is generative synthesis, not recordings — there are no
  copyrighted assets in this repository.
- Playback control needs an active Spotify device. Start something playing in
  any Spotify app and the deck will pick it up.
- Search is capped at 10 results per page by Spotify's current Development Mode
  limit; "Load more" pages through offsets.
- Mood Sync and Spotify queues are shown separately and never merged silently.
  "Sync to Spotify Queue" appends your Mood Sync queue to the end of the Spotify
  one; local Demo Mode records cannot be queued on Spotify because they do not
  exist there.
- No router — sections are one scrolling page.
