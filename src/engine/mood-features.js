/**
 * Mood Sync — Mood for real records
 * Spotify stopped serving audio features to new apps in November 2024, so energy, valence and
 * tempo come from ReccoBeats (api.reccobeats.com), looked up by Spotify track ID. Not every
 * track is in their catalogue; those stay "Mood unknown" rather than being guessed.
 */

const RECCOBEATS_URL = 'https://api.reccobeats.com/v1/audio-features';
const BATCH = 20;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Returns Map(spotifyId -> { energy, valence, tempo }) on 0-100 scales like the demo library
export async function fetchMoodFeatures(spotifyIds) {
  const found = new Map();
  for (let i = 0; i < spotifyIds.length; i += BATCH) {
    const ids = spotifyIds.slice(i, i + BATCH);
    for (let attempt = 0; attempt < 2; attempt++) {
      let res;
      try {
        res = await fetch(`${RECCOBEATS_URL}?ids=${ids.join(',')}`, { headers: { Accept: 'application/json' } });
      } catch (err) {
        return found; // offline or blocked: whatever arrived so far, the rest stay unknown
      }
      if (res.status === 429 && attempt === 0) {
        await sleep(Math.min(10, Number(res.headers.get('Retry-After')) || 2) * 1000);
        continue;
      }
      if (!res.ok) break;
      const json = await res.json();
      // Results come back unordered; the Spotify link tells us which track each one is
      (json.content || []).forEach((f) => {
        const id = String(f.href || '').split('/track/')[1];
        if (id && typeof f.energy === 'number' && typeof f.valence === 'number') {
          found.set(id, {
            energy: Math.round(f.energy * 100),
            valence: Math.round(f.valence * 100),
            tempo: Math.round(f.tempo || 0)
          });
        }
      });
      break;
    }
  }
  return found;
}

// Places a record in one of the seven moods from where it sits on the energy x valence plane
// Bands checked against real ReccoBeats readings: Shape of You (65, 93) → Euphoric,
// Mr. Brightside (92, 24) → Intense
export function classifyMood(energy, valence) {
  if (energy >= 60) {
    if (valence >= 60) return 'Euphoric';
    return valence >= 40 ? 'Energetic' : 'Intense';
  }
  if (energy >= 35) {
    if (valence >= 60) return 'Dreamy';
    return valence >= 40 ? 'Focused' : 'Melancholic';
  }
  return valence >= 50 ? 'Calm' : 'Melancholic';
}
