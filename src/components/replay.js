import { actions } from '../state/engineStores.js';
import { toast } from '../state/uiStores.js';

// A record from the other library can't play until that library is on the shelf
export function replay(track, lib) {
  if (lib.tracks.some((t) => t.id === track.id)) actions.loadTrack(track.id, true);
  else if (track.source === 'spotify') toast('That record isn’t on the shelf. Switch to your Spotify library to play it.');
  else toast('That record is in the demo library. Switch back to it to play it.');
}
