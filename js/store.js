// Persistent local state: settings, ratings, saved games and generic keyed storage.
// Keys keep the existing "chess-next-" prefix so data from earlier versions survives.

const PREFIX = 'chess-next-';

export const storage = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; }
  },
  remove(key) { try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ } },
};

// ---------- settings ----------
const DEFAULT_SETTINGS = {
  name: 'Guest', appearance: 'dark', board: 'green', pieces: 'classic', sound: true, volume: 0.6,
  coordinates: true, legalMoves: true, highlights: true, autoQueen: false, confirmResign: true,
  animation: true, showEvalBar: true, bestMoveArrows: true,
};

export const BOARD_THEMES = {
  green: { label: 'Green', light: '#ebecd0', dark: '#739552' },
  brown: { label: 'Brown', light: '#f0d9b5', dark: '#b58863' },
  blue: { label: 'Blue', light: '#dee3e6', dark: '#8ca2ad' },
  purple: { label: 'Purple', light: '#efefef', dark: '#8877b7' },
  walnut: { label: 'Walnut', light: '#e4c9a1', dark: '#8a5a37' },
  gray: { label: 'Slate', light: '#d6d6d6', dark: '#7a7a7a' },
};

export const settings = { ...DEFAULT_SETTINGS, ...migrateProfile(storage.get('settings', {})) };
const listeners = new Set();

function migrateProfile(saved) {
  // Older versions stored the profile name and board theme separately.
  const profile = storage.get('profile', null);
  if (!profile || saved.name) return saved;
  const board = ['green', 'blue'].includes(profile.board) ? profile.board : profile.board === 'wood' ? 'walnut' : 'green';
  return { name: profile.name || 'Guest', board, ...saved };
}

export function updateSettings(patch) {
  Object.assign(settings, patch);
  storage.set('settings', settings);
  applySettings();
  listeners.forEach(fn => fn(settings));
}

export function onSettingsChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function applySettings() {
  const theme = BOARD_THEMES[settings.board] || BOARD_THEMES.green;
  const root = document.documentElement;
  root.style.setProperty('--sq-light', theme.light);
  root.style.setProperty('--sq-dark', theme.dark);
  document.body.classList.toggle('light-mode', settings.appearance === 'light');
  document.body.classList.toggle('no-coords', !settings.coordinates);
  document.body.classList.toggle('no-anim', !settings.animation);
  document.body.dataset.pieces = settings.pieces;
}

// ---------- ratings ----------
const START_RATING = 800;
export const CATEGORIES = ['bullet', 'blitz', 'rapid', 'bots', 'puzzles'];
const START_BY_CATEGORY = { puzzles: 1000 };

export function getRatings() {
  const saved = storage.get('ratings', {});
  const result = {};
  for (const key of CATEGORIES) result[key] = saved[key] || { value: START_BY_CATEGORY[key] || START_RATING, history: [], games: 0 };
  return result;
}

/** Standard Elo update; returns the new rating. */
export function applyRatingResult(category, opponentRating, score) {
  if (!CATEGORIES.includes(category)) return null;
  const ratings = getRatings(), entry = ratings[category];
  const k = entry.games < 20 ? 40 : 24;
  const expected = 1 / (1 + 10 ** ((opponentRating - entry.value) / 400));
  const before = entry.value;
  entry.value = Math.max(100, Math.round(entry.value + k * (score - expected)));
  entry.games++;
  entry.history = [...entry.history.slice(-199), { value: entry.value, date: Date.now() }];
  storage.set('ratings', ratings);
  window.dispatchEvent(new Event('chess-next-progress'));
  return { before, after: entry.value };
}

// ---------- games archive ----------
const MAX_GAMES = 200;
export const readGames = () => storage.get('games', []);

export function saveGame(record) {
  const games = readGames();
  if (games.some(game => game.id === record.id)) return false;
  games.unshift(record);
  const ok = storage.set('games', games.slice(0, MAX_GAMES));
  if (ok) window.dispatchEvent(new Event('chess-next-progress'));
  return ok;
}

export function deleteGame(id) {
  storage.set('games', readGames().filter(game => game.id !== id));
  window.dispatchEvent(new Event('chess-next-progress'));
}
