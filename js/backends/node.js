// Backend that talks to the bundled Node server (serve.mjs): cookie sessions + JSON API.
// Used when running locally with `node serve.mjs`.

async function api(path, body) {
  const options = body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetch(`api/account/${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Server error ${response.status}`);
  return data;
}

export const nodeBackend = {
  kind: 'node',
  features: { password: true, google: false, online: true, username: false },

  async me() { return (await api('me')).user; },
  async register(username, password) { return (await api('register', { username, password })).user; },
  async login(username, password) { return (await api('login', { username, password })).user; },
  async logout() { await api('logout', {}); },
  async loadBlob() { return (await api('data')).data; },
  async saveBlob(blob) { await api('sync', { data: blob }); },
  beaconSave(blob) { navigator.sendBeacon?.('api/account/sync', new Blob([JSON.stringify({ data: blob })], { type: 'application/json' })); },
  changePassword: (current, next) => api('password', { current, next }),
  deleteAccount: password => api('delete', { password }),
  async profile(name) { const { user, games } = await api(`user?name=${encodeURIComponent(name)}`); return { user, games }; },
  async leaderboard(category) { return (await api(`leaderboard?cat=${encodeURIComponent(category)}`)).rows; },
};

/** True when the page is served by the Node server (its health endpoint answers). */
export async function nodeServerAvailable() {
  if (location.hostname.endsWith('github.io')) return false; // static hosting: there is never a Node server
  try { return (await fetch('api/online/health', { cache: 'no-store' })).ok; } catch { return false; }
}
