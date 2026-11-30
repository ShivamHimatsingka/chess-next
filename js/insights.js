// Statistics computed from your saved games (pure logic; the Profile page renders it).
import { Chess } from '../vendor/chess.js';
import { detectOpening } from './openings.js';

/** 'win' | 'draw' | 'loss' | null (unfinished, or you were not one of the players). */
export function outcomeFor(game) {
  if (!game.userColor || !['1-0', '0-1', '1/2-1/2'].includes(game.result)) return null;
  if (game.result === '1/2-1/2') return 'draw';
  return (game.result === '1-0') === (game.userColor === 'w') ? 'win' : 'loss';
}

const empty = () => ({ win: 0, draw: 0, loss: 0, total: 0 });
const add = (bucket, outcome) => { bucket[outcome]++; bucket.total++; };
export const scorePercent = bucket => (bucket.total ? Math.round(((bucket.win + bucket.draw / 2) / bucket.total) * 100) : 0);

export function modeOf(game) {
  const label = String(game.mode || '').toLowerCase();
  return label.startsWith('vs ') ? 'Computer' : label === 'online' ? 'Online' : label === 'imported' ? 'Imported' : 'Local';
}

/** games: saved game records, newest first. */
export function computeInsights(games) {
  const own = games.map(game => ({ game, outcome: outcomeFor(game) })).filter(item => item.outcome);
  const total = empty(), byColor = { w: empty(), b: empty() }, byMode = {}, wonBy = {}, lostBy = {}, openings = new Map();
  let plies = 0;
  for (const { game, outcome } of own) {
    add(total, outcome);
    add(byColor[game.userColor], outcome);
    add((byMode[modeOf(game)] ||= empty()), outcome);
    if (outcome === 'win') wonBy[game.reason || 'unknown'] = (wonBy[game.reason || 'unknown'] || 0) + 1;
    if (outcome === 'loss') lostBy[game.reason || 'unknown'] = (lostBy[game.reason || 'unknown'] || 0) + 1;
    plies += game.plies || 0;
    if (game.variant) continue; // variant openings aren't standard theory
    try {
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      const opening = detectOpening(chess.history());
      const key = opening ? opening.name : 'Other / unrecognised';
      if (!openings.has(key)) openings.set(key, { name: key, eco: opening?.eco || '', bucket: empty() });
      add(openings.get(key).bucket, outcome);
    } catch { /* an unreadable PGN just skips the opening stats */ }
  }
  // Streaks, oldest to newest.
  const chronological = [...own].reverse().map(item => item.outcome);
  let best = 0, run = 0;
  for (const outcome of chronological) { run = outcome === 'win' ? run + 1 : 0; best = Math.max(best, run); }
  let current = 0;
  for (let i = chronological.length - 1; i >= 0 && chronological[i] === 'win'; i--) current++;
  return {
    total, byColor, byMode, wonBy, lostBy,
    openings: [...openings.values()].sort((a, b) => b.bucket.total - a.bucket.total).slice(0, 8),
    avgMoves: own.length ? Math.round(plies / own.length / 2) : 0,
    bestStreak: best, currentStreak: current,
    form: own.slice(0, 10).map(item => item.outcome),
  };
}
