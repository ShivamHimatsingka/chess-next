// Computer opponents of increasing strength, built on Stockfish's Elo limiter.
// Below the engine's minimum Elo, a bot plays a legal-but-weak move some of the time.
import { Chess } from '../vendor/chess.js';
import { getEngine } from './engine.js';

export const BOTS = [
  { id: 'milo', name: 'Milo', elo: 250, avatar: '🐣', blurb: 'Just learned how the pieces move.', depth: 1, blunder: 0.55 },
  { id: 'pip', name: 'Pip', elo: 320, avatar: '🐭', blurb: 'Moves fast, looks later.', depth: 1, blunder: 0.48 },
  { id: 'nia', name: 'Nia', elo: 400, avatar: '🐢', blurb: 'Slow, steady, and a little careless.', depth: 1, blunder: 0.4 },
  { id: 'olu', name: 'Olu', elo: 500, avatar: '🐘', blurb: 'Never forgets a capture — but misses threats.', depth: 2, blunder: 0.34 },
  { id: 'leo', name: 'Leo', elo: 600, avatar: '🦁', blurb: 'Loves to attack and forgets to defend.', depth: 2, blunder: 0.3 },
  { id: 'tess', name: 'Tess', elo: 700, avatar: '🐝', blurb: 'Busy, aggressive and easily distracted.', depth: 2, blunder: 0.26 },
  { id: 'ava', name: 'Ava', elo: 800, avatar: '🦊', blurb: 'Plays quickly and spots simple tactics.', depth: 2, blunder: 0.22 },
  { id: 'rafi', name: 'Rafi', elo: 900, avatar: '🦎', blurb: 'Plays the opening well, then loses the thread.', depth: 3, blunder: 0.18 },
  { id: 'omar', name: 'Omar', elo: 1000, avatar: '🦉', blurb: 'Solid fundamentals, occasional slips.', depth: 3, blunder: 0.14 },
  { id: 'mei', name: 'Mei', elo: 1100, avatar: '🐼', blurb: 'Patient and positional; avoids sharp lines.', depth: 4, blunder: 0.11 },
  { id: 'sofia', name: 'Sofia', elo: 1200, avatar: '🐬', blurb: 'Knows her openings and punishes mistakes.', depth: 4, blunder: 0.08 },
  { id: 'jonas', name: 'Jonas', elo: 1300, avatar: '🦌', blurb: 'Sound tactics, small positional errors.', depth: 5, blunder: 0.04, elo_limit: 1350 },
  { id: 'kai', name: 'Kai', elo: 1400, avatar: '🐺', blurb: 'A tidy club player.', depth: 5, blunder: 0, elo_limit: 1350 },
  { id: 'zara', name: 'Zara', elo: 1500, avatar: '🦄', blurb: 'Creative attacker with real bite.', depth: 6, blunder: 0, elo_limit: 1500 },
  { id: 'ines', name: 'Ines', elo: 1600, avatar: '🦅', blurb: 'Calculates carefully and rarely blunders.', depth: 7, blunder: 0, elo_limit: 1600 },
  { id: 'felix', name: 'Felix', elo: 1700, avatar: '🦈', blurb: 'Hunts weaknesses and trades into endgames.', depth: 8, blunder: 0, elo_limit: 1700 },
  { id: 'dmitri', name: 'Dmitri', elo: 1800, avatar: '🐻', blurb: 'Positional pressure, endgame technique.', depth: 9, blunder: 0, elo_limit: 1800 },
  { id: 'nora', name: 'Nora', elo: 1900, avatar: '🦢', blurb: 'Calm, accurate and hard to rattle.', depth: 10, blunder: 0, elo_limit: 1900 },
  { id: 'yuki', name: 'Yuki', elo: 2000, avatar: '🐉', blurb: 'Expert strength with sharp tactics.', depth: 11, blunder: 0, elo_limit: 2000 },
  { id: 'viktor', name: 'Viktor', elo: 2150, avatar: '🐍', blurb: 'Deep preparation and relentless pressure.', depth: 12, blunder: 0, elo_limit: 2150 },
  { id: 'magnus', name: 'Magnar', elo: 2300, avatar: '👑', blurb: 'Master-level play.', depth: 13, blunder: 0, elo_limit: 2300 },
  { id: 'ada', name: 'Ada', elo: 2500, avatar: '🧠', blurb: 'Grandmaster-level calculation.', depth: 14, blunder: 0, elo_limit: 2500 },
  { id: 'max', name: 'Maximus', elo: 2800, avatar: '🤖', blurb: 'Full-strength engine.', depth: 15, blunder: 0, elo_limit: 3190 },
];

export const botById = id => BOTS.find(bot => bot.id === id) || BOTS[3];

/** Ask the bot for a move. Resolves with {from, to, promotion} in UCI parts, or null. */
export async function chooseBotMove(bot, fen) {
  const game = new Chess(fen);
  const legal = game.moves({ verbose: true });
  if (!legal.length) return null;
  const toParts = move => ({ from: move.from, to: move.to, promotion: move.promotion });
  if (bot.blunder && Math.random() < bot.blunder) {
    // A "human" mistake: prefer a random non-capturing, non-checking move so it doesn't look like a gift.
    const calm = legal.filter(move => !move.captured);
    const pool = calm.length ? calm : legal;
    return toParts(pool[Math.floor(Math.random() * pool.length)]);
  }
  const engine = getEngine('play');
  const result = await engine.analyze(fen, { depth: bot.depth, elo: bot.elo_limit || 1350, multiPV: bot.blunder ? 3 : 1 });
  if (result.cancelled) return undefined;
  let uci = result.bestmove;
  if (bot.blunder && result.lines.length > 1 && Math.random() < 0.5) uci = result.lines[Math.floor(Math.random() * result.lines.length)].pv[0];
  const match = uci?.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
  return match ? { from: match[1], to: match[2], promotion: match[3] } : toParts(legal[0]);
}

/** Response delay so the bot feels like a person rather than an instant reply. */
export const botThinkTime = bot => Math.min(1100, 250 + bot.elo / 4);
