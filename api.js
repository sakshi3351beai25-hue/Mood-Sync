/**
 * Mood Sync — Local Analysis Service (Demo Mode)
 * ==============================================
 * The async data service behind Demo Mode. It resolves a track's mood profile
 * from the local Mood Sync library using the same Promise / async-await /
 * error-handling shape a network call would have, so Demo Mode behaves like
 * the real thing without needing an account, a key or a connection.
 *
 * Deliberately NOT a Spotify client:
 *   • /audio-features and /audio-analysis are unavailable to new Web API
 *     integrations, so Mood Sync never calls them and never fabricates their
 *     output. This file used to; it does not any more.
 *   • Everything that does talk to Spotify lives in spotify-api.js, behind
 *     spotify-auth.js, and is shaped by spotify-adapter.js.
 */

import { TRACKS } from './data.js';
import { findLocalMoodMatch, MOOD_SOURCE } from './spotify-adapter.js';

/** Mimics a little latency so loading states are exercised in Demo Mode. */
const SIMULATED_LATENCY_MS = 220;

export class LocalAnalysisService {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Resolves the Mood Sync mood profile for a track in the local library.
   *
   * @param {number|string} trackId
   * @returns {Promise<{status:'success'|'error', mode:'demo', profile?:object, message?:string}>}
   */
  async getMoodProfile(trackId) {
    if (this.cache.has(trackId)) return this.cache.get(trackId);

    try {
      const result = await new Promise((resolve, reject) => {
        setTimeout(() => {
          const track = TRACKS.find((t) => String(t.id) === String(trackId));
          if (!track) {
            reject(new Error('not_in_library'));
            return;
          }
          resolve({
            status: 'success',
            mode: 'demo',
            source: MOOD_SOURCE.DEMO,
            profile: {
              energy: track.energy,
              valence: track.valence,
              tempo: track.tempo,
              mood: track.mood,
              description: track.description
            }
          });
        }, SIMULATED_LATENCY_MS);
      });

      this.cache.set(trackId, result);
      return result;
    } catch (err) {
      return {
        status: 'error',
        mode: 'demo',
        message: 'That record is not in the Mood Sync library, so it has no mood profile.'
      };
    }
  }

  /**
   * Looks a title/artist pair up in the local library. Used when deciding
   * whether a Spotify track can borrow real Mood Sync values.
   */
  async lookupByMetadata(title, artist) {
    const match = findLocalMoodMatch(title, artist);
    return match
      ? { status: 'success', mode: 'demo', track: match }
      : { status: 'not_found', mode: 'demo', message: 'No Mood Sync library match.' };
  }
}

export const localAnalysis = new LocalAnalysisService();
