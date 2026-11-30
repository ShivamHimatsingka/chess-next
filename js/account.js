// Client-side account state and progress sync, independent of which backend is in use
// (Google/Firebase, the Node server, or none). Guests keep everything in this browser;
// signing in merges local data with the account's data instead of overwriting either.
import { settings, storage, applySettings, onSettingsChange } from './store.js';
import { backend } from './backend.js';

const SYNC_KEYS = ['settings', 'ratings', 'games', 'lessons', 'lesson-progress', 'solved-puzzles', 'rush-best', 'vision', 'opening-favorites', 'opening-trainer', 'local-tournament', 'academy-progress'];
const ONLINE_CATEGORIES = ['bullet', 'blitz', 'rapid'];

export const account = new EventTarget();
account.user = null;
account.ready = false;

const emit = () => account.dispatchEvent(new Event('change'));

// ---------- blob (what gets synced) ----------
export function collect() {
  const blob = {};
  for (const key of SYNC_KEYS) {
    const value = storage.get(key, undefined);
    if (value !== undefined) blob[key] = value;
  }
  return blob;
}

const union = (a = [], b = []) => [...new Set([...a, ...b])];

/** Merge two data blobs without losing progress from either side. */
export function mergeBlobs(local, remote) {
  if (!remote) return local;
  const out = { ...remote };
  out.games = [...new Map([...(local.games || []), ...(remote.games || [])].map(game => [game.id, game])).values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200);
  for (const key of ['solved-puzzles', 'opening-favorites']) out[key] = union(local[key], remote[key]);
  out.lessons = union(local.lessons, remote.lessons);
  const lp = local['lesson-progress'] || {}, rp = remote['lesson-progress'] || {};
  out['lesson-progress'] = { ...lp, ...rp };
  for (const id of Object.keys(lp)) if (rp[id]) out['lesson-progress'][id] = { done: lp[id].done || rp[id].done, step: Math.max(lp[id].step || 0, rp[id].step || 0) };
  const ratings = { ...(remote.ratings || {}) };
  for (const [category, entry] of Object.entries(local.ratings || {})) if (!ratings[category] || (entry.games || 0) > (ratings[category].games || 0)) ratings[category] = entry;
  out.ratings = ratings;
  out['rush-best'] = Object.fromEntries(['3', '5', 'survival'].map(k => [k, Math.max(local['rush-best']?.[k] || 0, remote['rush-best']?.[k] || 0)]));
  out.vision = { best: Math.max(local.vision?.best || 0, remote.vision?.best || 0) };
  out['opening-trainer'] = { best: Math.max(local['opening-trainer']?.best || 0, remote['opening-trainer']?.best || 0), correct: Math.max(local['opening-trainer']?.correct || 0, remote['opening-trainer']?.correct || 0) };
  out.settings = remote.settings || local.settings;
  out['local-tournament'] = remote['local-tournament'] || local['local-tournament'];
  // Academy progress: keep the best of each field per opening.
  const academy = { ...(local['academy-progress'] || {}) };
  for (const [id, value] of Object.entries(remote['academy-progress'] || {})) {
    const mine = academy[id] || {};
    academy[id] = { studied: Boolean(mine.studied || value.studied), drills: Math.max(mine.drills || 0, value.drills || 0), quiz: Math.max(mine.quiz ?? -1, value.quiz ?? -1) };
    if (academy[id].quiz < 0) delete academy[id].quiz;
  }
  if (Object.keys(academy).length) out['academy-progress'] = academy;
  for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
  return out;
}

function applyBlob(blob) {
  for (const key of SYNC_KEYS) if (blob[key] !== undefined) storage.set(key, blob[key]);
  if (blob.settings) Object.assign(settings, blob.settings);
  if (account.user) settings.name = account.user.username;
  applySettings();
  window.dispatchEvent(new Event('chess-next-progress'));
}

/** Backend-owned online ratings overwrite the local copies. */
function applyServerRatings(user) {
  if (!user?.ratings) return;
  const ratings = storage.get('ratings', {});
  for (const category of ONLINE_CATEGORIES) {
    const serverEntry = user.ratings[category];
    if (!serverEntry) continue;
    const history = ratings[category]?.history || [];
    if (!history.length || history.at(-1).value !== serverEntry.value) history.push({ value: serverEntry.value, date: Date.now() });
    ratings[category] = { value: serverEntry.value, games: serverEntry.games, history: history.slice(-200) };
  }
  storage.set('ratings', ratings);
}

// ---------- sync ----------
let pushTimer = null, pulled = false, dirty = false, version = 0;

export function pushSoon() {
  if (!account.user || !pulled) return;
  dirty = true;
  version++;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, 2000);
}

async function push() {
  if (!account.user) return;
  const sent = version;
  try {
    await backend.saveBlob(collect());
    if (sent === version) dirty = false; // nothing changed while the request was in flight
  } catch { /* offline: the next change retries */ }
}

async function pull() {
  const remote = await backend.loadBlob();
  applyBlob(mergeBlobs(collect(), remote));
  applyServerRatings(account.user);
  pulled = true;
  await push();
}

/** Re-read the session (and ratings) from the backend. */
export async function refresh() {
  try {
    const user = await backend.me();
    const wasIn = Boolean(account.user);
    account.user = user;
    if (user) {
      settings.name = user.username;
      if (!wasIn) await pull(); else { applyServerRatings(user); window.dispatchEvent(new Event('chess-next-progress')); }
    }
  } catch (error) { console.warn('Account refresh failed:', error); }
  account.ready = true;
  emit();
}

async function afterAuth(user) {
  account.user = user;
  pulled = false;
  await pull();
  emit();
}

export async function register(username, password) { await afterAuth(await backend.register(username, password)); }
export async function login(username, password) { await afterAuth(await backend.login(username, password)); }
export async function signInWithEmail(email, password) { await afterAuth(await backend.signInEmail(email, password)); }
export async function registerWithEmail(email, password, username) { await afterAuth(await backend.registerEmail(email, password, username)); }
export const sendPasswordReset = email => backend.resetPassword(email);
export async function signInWithGoogle() { await afterAuth(await backend.signInGoogle()); }

function clearLocalAccountData() { for (const key of SYNC_KEYS) storage.remove(key); }

export async function logout() {
  await push();
  await backend.logout();
  // Data lives in the account; clear it from this browser so the next person starts fresh.
  clearLocalAccountData();
  account.user = null;
  pulled = false;
  location.reload();
}

export const changePassword = (current, next) => backend.changePassword(current, next);
export async function deleteAccount(secret) {
  await backend.deleteAccount(secret);
  clearLocalAccountData();
  location.reload();
}
export async function setUsername(name) {
  const user = await backend.setUsername(name);
  account.user = { ...account.user, ...user };
  settings.name = account.user.username;
  emit();
}
export const fetchProfile = id => backend.profile(id);
export const fetchLeaderboard = async category => ({ rows: await backend.leaderboard(category) });

// Keep the backend copy fresh.
window.addEventListener('chess-next-progress', pushSoon);
onSettingsChange(pushSoon);
document.addEventListener('visibilitychange', () => {
  // Flush real unsaved changes when the tab is hidden or closed. Never send a blob that merely looks empty.
  if (document.visibilityState === 'hidden' && account.user && pulled && dirty) { clearTimeout(pushTimer); push(); }
});
window.addEventListener('pagehide', () => {
  if (account.user && pulled && dirty) backend.beaconSave?.(collect());
});
