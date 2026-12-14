/**
 * Mood Sync — Talking to our server (the one in /server, in front of MySQL)
 * In development Vite passes /api on to it; see vite.config.js.
 */

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;           // 0 when the server couldn't be reached at all
  }
  get offline() { return this.status === 0; }
}

export async function request(method, path, body) {
  let res;
  let json = null;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Mood-Sync': '1' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    json = await res.json();
  } catch { /* no server, or something that isn't our server answered */ }
  if (!json) throw new ApiError('Can’t reach the Mood Sync server. Start it, then try again.', 0);
  if (!res.ok) throw new ApiError(json.error || 'Something went wrong on the server.', res.status);
  return json;
}
