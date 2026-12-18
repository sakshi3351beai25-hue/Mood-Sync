/**
 * Mood Sync — Spotify app settings
 *
 * To connect your own Spotify:
 *   1. You need Spotify Premium (Spotify requires it to own a developer app and to play in the browser).
 *   2. Go to https://developer.spotify.com/dashboard → Create app.
 *      - Redirect URI: http://127.0.0.1:8795/   (Spotify rejects "localhost"; the slash at the end matters)
 *      - APIs used: Web API and Web Playback SDK
 *   3. In the app's User Management, add the Spotify accounts allowed to use it (Development Mode allows 5).
 *   4. Paste the app's Client ID below. The Client ID is public; never put the Client Secret here.
 *   5. Serve the folder (python3 -m http.server 8795) and open http://127.0.0.1:8795/
 */

export const SPOTIFY_CLIENT_ID = '00e69e3e00e742008eddec0a3aab7942';

// Addresses registered as Redirect URIs on the Spotify app. Anywhere else, Connect explains that
// Spotify isn't set up there instead of sending people to an error page. After putting the site
// online, register its address in the Spotify dashboard and add it here too.
export const SPOTIFY_SITES = ['http://127.0.0.1:8795/', 'https://mood-sync-pink.vercel.app/'];

// Must match a Redirect URI registered on the app exactly. Defaults to the page you're on.
export const SPOTIFY_REDIRECT_URI = '';
