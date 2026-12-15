import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `npm run build:claude` makes the version published on claude.ai, which needs a description tag
// and draws under no notch
const forClaude = {
  name: 'for-claude',
  transformIndexHtml: (html) => html
    .replace(', viewport-fit=cover', '')
    .replace('</title>', `</title>
  <meta name="claude:search" content="Mood Sync is an interactive vinyl turntable that shows the mood of the music it plays. Play twelve demo records, plan a mood journey from one feeling to another, keep a mood diary, and make mood and weekly recap cards. A summer valley behind the page changes its light and weather with each record, by day or by night. Also known as a music mood visualizer or virtual record player.">`)
};

const API = { '/api': process.env.MOOD_SYNC_SERVER || 'http://127.0.0.1:3001' };

// 127.0.0.1:8795 is the redirect URI registered with the Spotify app (Spotify rejects "localhost")
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'claude' ? [forClaude] : [])],
  base: './', // relative paths, so the build works in any folder of any site
  // /api goes to the server in ../server, which talks to MySQL
  server: { host: '127.0.0.1', port: 8795, strictPort: true, proxy: API },
  preview: { host: '127.0.0.1', port: 8795, strictPort: true, proxy: API }
}));
