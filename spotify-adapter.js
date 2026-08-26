/**
 * Mood Sync — Spotify → Mood Sync Data Adapter
 * ============================================
 * The single transformation layer. Everything downstream (player, turntable,
 * mood engine, queue, history, collection, search) keeps consuming ordinary
 * Mood Sync track objects and never has to know Spotify's field names.
 *
 * ── On mood data, deliberately ──────────────────────────────────────────────
 * Spotify's /audio-features and /audio-analysis endpoints are not available to
 * new Web API integrations, so Mood Sync never calls them and never pretends
 * to have them. A Spotify track gets mood values in exactly one honest way:
 *
 *   1. it matches a track in the local Mood Sync library  → real Mood Sync values
 *   2. estimates are switched on and genres are known     → "Mood Sync Estimate"
 *   3. otherwise                                          → mood unavailable
 *
 * `moodSource` on every track records which of the three happened, and the UI
 * labels it. No value produced here is ever presented as a Spotify measurement.
 */

import { TRACKS } from './data.js';

export const MOOD_SOURCE = {
  LIBRARY: 'library',
  ESTIMATE: 'estimate',
  UNAVAILABLE: 'unavailable',
  DEMO: 'demo'
};

const ESTIMATES_KEY = 'moodsync_mood_estimates_enabled';

/** Off by default: "unavailable" is the honest answer until the user opts in. */
export function areEstimatesEnabled() {
  try {
    return localStorage.getItem(ESTIMATES_KEY) === 'true';
  } catch (e) {
    return false;
  }
}

export function setEstimatesEnabled(enabled) {
  try {
    localStorage.setItem(ESTIMATES_KEY, enabled ? 'true' : 'false');
  } catch (e) {
    /* preference simply will not persist */
  }
}

/* --------------------------------------------------------------------------
   Local library matching
   -------------------------------------------------------------------------- */

function normalise(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    // Drop "- Remastered 2011", "(feat. X)", "[Live]" and similar tails.
    .replace(/\s*[-–—]\s*(remaster|remastered|live|radio edit|mono|stereo|single version).*$/i, '')
    .replace(/\s*[([][^)\]]*(feat|remaster|live|version|edit|mix)[^)\]]*[)\]]/gi, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

/**
 * Looks the Spotify track up in the hand-authored Mood Sync library.
 * Title + artist is required for a confident match; a title-only match is
 * accepted when the title is distinctive enough to be unambiguous.
 */
export function findLocalMoodMatch(title, artistName) {
  const t = normalise(title);
  if (!t) return null;
  const a = normalise(artistName);

  const exact = TRACKS.find((track) => normalise(track.title) === t && normalise(track.artist) === a);
  if (exact) return exact;

  const byTitle = TRACKS.filter((track) => normalise(track.title) === t);
  return byTitle.length === 1 ? byTitle[0] : null;
}

/* --------------------------------------------------------------------------
   Mood classification & the clearly-labelled local estimate
   -------------------------------------------------------------------------- */

export function classifyMood(energy, valence) {
  if (energy == null || valence == null) return null;
  if (energy >= 80 && valence >= 70) return 'Euphoric';
  if (energy >= 80 && valence < 50) return 'Intense';
  if (energy >= 75) return 'Energetic';
  if (energy < 45 && valence < 45) return 'Melancholic';
  if (energy < 45 && valence >= 65) return 'Calm';
  if (valence >= 65) return 'Dreamy';
  return 'Focused';
}

/**
 * Genre priors, kept small and readable on purpose. These are Mood Sync's own
 * editorial judgements about genres — not measurements of the audio.
 */
const GENRE_PRIORS = [
  { match: /(ambient|drone|new age|meditation)/, energy: 25, valence: 60 },
  { match: /(classical|orchestra|chamber|piano)/, energy: 35, valence: 58 },
  { match: /(lo-?fi|chillhop|downtempo|trip hop)/, energy: 38, valence: 62 },
  { match: /(folk|acoustic|singer-songwriter|americana)/, energy: 45, valence: 62 },
  { match: /(jazz|bossa|soul|blues)/, energy: 50, valence: 62 },
  { match: /(indie|dream pop|shoegaze)/, energy: 55, valence: 60 },
  { match: /(r&b|funk|disco)/, energy: 68, valence: 75 },
  { match: /(pop|k-pop|synthpop)/, energy: 72, valence: 78 },
  { match: /(hip hop|rap|trap|grime)/, energy: 75, valence: 55 },
  { match: /(rock|alternative|punk|grunge)/, energy: 80, valence: 55 },
  { match: /(house|techno|edm|dance|electro|drum and bass)/, energy: 88, valence: 65 },
  { match: /(metal|hardcore|industrial)/, energy: 92, valence: 35 },
  { match: /(sad|melancholi|emo)/, energy: 40, valence: 28 }
];

/**
 * Builds a Mood Sync Estimate from metadata the app genuinely holds: the
 * artist's Spotify genres and the track length. Note what is *not* estimated —
 * tempo, which cannot be inferred from metadata and so stays unknown.
 *
 * @returns {{energy:number, valence:number, tempo:null, basis:string}|null}
 */
export function estimateMood({ genres = [], durationMs = 0 } = {}) {
  const usable = genres.filter(Boolean).map((g) => g.toLowerCase());
  if (!usable.length) return null; // No genuine signal → no estimate.

  const hits = [];
  usable.forEach((genre) => {
    GENRE_PRIORS.forEach((prior) => {
      if (prior.match.test(genre)) hits.push(prior);
    });
  });

  if (!hits.length) return null;

  let energy = Math.round(hits.reduce((sum, h) => sum + h.energy, 0) / hits.length);
  const valence = Math.round(hits.reduce((sum, h) => sum + h.valence, 0) / hits.length);

  // Long pieces tend to breathe; a gentle nudge, never more than 8 points.
  const minutes = durationMs / 60000;
  if (minutes > 6) energy = Math.max(5, energy - 8);
  else if (minutes > 0 && minutes < 2.5) energy = Math.min(98, energy + 5);

  return {
    energy: Math.max(0, Math.min(100, energy)),
    valence: Math.max(0, Math.min(100, valence)),
    tempo: null,
    basis: usable.slice(0, 3).join(', ')
  };
}

/* --------------------------------------------------------------------------
   Visual mapping — brand palette only, never a Spotify colour
   -------------------------------------------------------------------------- */

const NEUTRAL_ACCENT = 'rgb(163, 163, 128)'; // Olive Petal

function accentFor(energy, valence) {
  if (energy == null || valence == null) return NEUTRAL_ACCENT;
  if (valence >= 70 && energy >= 70) return 'rgb(215, 206, 147)'; // Golden Clover
  if (valence >= 65) return 'rgb(216, 164, 143)';                 // Rose Blush
  if (valence < 45) return 'rgb(187, 135, 136)';                  // Peach Blossom
  return NEUTRAL_ACCENT;
}

/* --------------------------------------------------------------------------
   Artwork
   -------------------------------------------------------------------------- */

/**
 * Spotify supplies several sizes; pick the one nearest the rendered size so
 * the image is displayed whole and unaltered rather than up- or down-cropped.
 */
export function pickArtwork(images, preferredWidth = 300) {
  if (!Array.isArray(images) || !images.length) return null;
  const sorted = [...images].sort((a, b) => (a.width || 0) - (b.width || 0));
  return (sorted.find((img) => (img.width || 0) >= preferredWidth) || sorted[sorted.length - 1]).url;
}

/* --------------------------------------------------------------------------
   The canonical transformation
   -------------------------------------------------------------------------- */

/**
 * Turns a Spotify track object into the Mood Sync track model used everywhere
 * else in the app.
 *
 * @param {object} spotifyTrack raw track from the Web API
 * @param {object} [context] { genres, liked } gathered by the caller
 * @returns {object|null} Mood Sync track
 */
export function spotifyTrackToMoodSyncTrack(spotifyTrack, context = {}) {
  if (!spotifyTrack || !spotifyTrack.id) return null;

  const artists = (spotifyTrack.artists || []).map((a) => ({
    id: a.id,
    name: a.name,
    url: (a.external_urls && a.external_urls.spotify) || null
  }));
  const primaryArtist = artists[0] || { name: 'Unknown artist', id: null, url: null };
  const album = spotifyTrack.album || {};
  const durationMs = spotifyTrack.duration_ms || 0;

  const track = {
    id: `sp:${spotifyTrack.id}`,
    spotifyId: spotifyTrack.id,
    uri: spotifyTrack.uri || `spotify:track:${spotifyTrack.id}`,
    externalUrl: (spotifyTrack.external_urls && spotifyTrack.external_urls.spotify) || null,
    source: 'spotify',

    title: spotifyTrack.name || 'Unknown track',
    artist: primaryArtist.name,
    artists,
    album: album.name || '',
    albumUrl: (album.external_urls && album.external_urls.spotify) || null,
    year: album.release_date ? Number(String(album.release_date).slice(0, 4)) : null,

    artwork: pickArtwork(album.images, 300),
    artworkLarge: pickArtwork(album.images, 640),
    artworkAlt: album.name ? `Album artwork for ${album.name}` : 'Album artwork',

    duration: Math.round(durationMs / 1000),
    durationMs,
    explicit: Boolean(spotifyTrack.explicit),
    liked: Boolean(context.liked),

    // Filled in immediately below.
    energy: null,
    valence: null,
    tempo: null,
    mood: null,
    description: '',
    moodSource: MOOD_SOURCE.UNAVAILABLE,
    moodSourceLabel: 'Mood analysis unavailable',
    moodBasis: '',
    accentColor: NEUTRAL_ACCENT,
    scale: null
  };

  applyMood(track, context.genres || []);
  return track;
}

/**
 * Attaches mood values to an already-adapted Spotify track, following the
 * three-step strategy documented at the top of this file. Exported so the
 * sync layer can re-run it when genres arrive late or the estimate
 * preference is toggled.
 */
export function applyMood(track, genres = []) {
  const local = findLocalMoodMatch(track.title, track.artist);

  if (local) {
    track.energy = local.energy;
    track.valence = local.valence;
    track.tempo = local.tempo;
    track.mood = local.mood;
    track.description = local.description;
    track.accentColor = local.accentColor;
    track.scale = local.scale;
    track.moodSource = MOOD_SOURCE.LIBRARY;
    track.localMatchId = local.id;
    track.moodSourceLabel = 'Mood Sync library match';
    track.moodBasis = `Matched "${local.title}" in the Mood Sync library.`;
    return track;
  }

  if (areEstimatesEnabled()) {
    const estimate = estimateMood({ genres, durationMs: track.durationMs });
    if (estimate) {
      track.energy = estimate.energy;
      track.valence = estimate.valence;
      track.tempo = null; // Tempo is never guessed.
      track.mood = classifyMood(estimate.energy, estimate.valence);
      track.accentColor = accentFor(estimate.energy, estimate.valence);
      track.moodSource = MOOD_SOURCE.ESTIMATE;
      track.localMatchId = null;
      track.moodSourceLabel = 'Mood Sync Estimate';
      track.moodBasis = `Estimated locally from genre (${estimate.basis}) and track length. Not a Spotify measurement.`;
      track.description = 'Estimated by Mood Sync from genre and length — not measured from the audio.';
      return track;
    }
  }

  track.energy = null;
  track.valence = null;
  track.tempo = null;
  track.mood = null;
  track.localMatchId = null;
  track.accentColor = NEUTRAL_ACCENT;
  track.moodSource = MOOD_SOURCE.UNAVAILABLE;
  track.moodSourceLabel = 'Mood analysis unavailable';
  track.moodBasis = 'Spotify no longer exposes audio features to new integrations, and this track is not in the Mood Sync library.';
  track.description = '';
  return track;
}

/** True when a track carries usable energy/valence numbers. */
export function hasMoodData(track) {
  return Boolean(track && track.energy != null && track.valence != null);
}

/* --------------------------------------------------------------------------
   Higher-level shapes
   -------------------------------------------------------------------------- */

/**
 * Normalises GET /me/player (and the thinner /currently-playing) into the
 * playback shape the player controller consumes.
 */
export function spotifyPlaybackToState(playback) {
  if (!playback) {
    return { hasPlayback: false, track: null, isPlaying: false, positionMs: 0 };
  }

  const item = playback.item;
  const device = playback.device || null;

  return {
    hasPlayback: Boolean(item),
    rawTrack: item && item.type !== 'episode' ? item : null,
    isPlaying: Boolean(playback.is_playing),
    positionMs: playback.progress_ms || 0,
    durationMs: (item && item.duration_ms) || 0,
    shuffle: Boolean(playback.shuffle_state),
    repeat: playback.repeat_state || 'off',
    device: device
      ? {
          id: device.id,
          name: device.name,
          type: device.type,
          isActive: Boolean(device.is_active),
          volumePercent: typeof device.volume_percent === 'number' ? device.volume_percent : null,
          supportsVolume: device.supports_volume !== false
        }
      : null,
    contextUri: (playback.context && playback.context.uri) || null,
    isEpisode: Boolean(item && item.type === 'episode')
  };
}

/** GET /me/player/recently-played → Mood Sync history rows. */
export function recentlyPlayedToHistory(payload) {
  const items = (payload && payload.items) || [];
  return items
    .map((entry) => {
      const track = spotifyTrackToMoodSyncTrack(entry.track);
      if (!track) return null;
      const playedAt = entry.played_at ? new Date(entry.played_at) : null;
      return {
        track,
        playedAt,
        timestamp: playedAt ? playedAt.getTime() : Date.now(),
        time: playedAt
          ? playedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '--:--',
        source: 'spotify'
      };
    })
    .filter(Boolean);
}

/** GET /me/top/artists → the shape the Artists section already renders. */
export function spotifyArtistToMoodSyncArtist(artist, rank = 0) {
  if (!artist) return null;
  return {
    id: `sp-artist-${artist.id}`,
    spotifyId: artist.id,
    name: artist.name,
    genre: (artist.genres || []).slice(0, 2).join(' · ') || 'Genre not listed',
    genres: artist.genres || [],
    bio: '',
    avatar: pickArtwork(artist.images, 300),
    externalUrl: (artist.external_urls && artist.external_urls.spotify) || null,
    dominantMood: null,
    rank: rank + 1,
    source: 'spotify'
  };
}

/** GET /search → Mood Sync search groups. */
export function searchResultsToMoodSync(payload) {
  if (!payload) return { tracks: [], artists: [], albums: [], playlists: [] };

  const pluck = (key) => {
    if (Array.isArray(payload[key])) return payload[key].filter(Boolean);
    return ((payload[key] && payload[key].items) || []).filter(Boolean);
  };

  return {
    tracks: pluck('tracks').map((t) => spotifyTrackToMoodSyncTrack(t)).filter(Boolean),
    artists: pluck('artists').map((a, i) => spotifyArtistToMoodSyncArtist(a, i)).filter(Boolean),
    albums: pluck('albums').map((album) => ({
      id: `sp-album-${album.id}`,
      spotifyId: album.id,
      uri: album.uri,
      title: album.name,
      artist: (album.artists || []).map((a) => a.name).join(', '),
      year: album.release_date ? Number(String(album.release_date).slice(0, 4)) : null,
      artwork: pickArtwork(album.images, 300),
      totalTracks: album.total_tracks || 0,
      externalUrl: (album.external_urls && album.external_urls.spotify) || null,
      source: 'spotify'
    })),
    playlists: pluck('playlists').map((pl) => ({
      id: `sp-playlist-${pl.id}`,
      spotifyId: pl.id,
      uri: pl.uri,
      title: pl.name,
      owner: (pl.owner && pl.owner.display_name) || '',
      artwork: pickArtwork(pl.images, 300),
      externalUrl: (pl.external_urls && pl.external_urls.spotify) || null,
      source: 'spotify'
    }))
  };
}

/** GET /me → the compact profile the connection chip renders. */
export function spotifyProfileToMoodSync(me) {
  if (!me) return null;
  return {
    id: me.id,
    // Development Mode responses may omit display_name entirely.
    displayName: me.display_name || me.id || 'Spotify listener',
    image: pickArtwork(me.images, 64),
    externalUrl: (me.external_urls && me.external_urls.spotify) || null
  };
}
