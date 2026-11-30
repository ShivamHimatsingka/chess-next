// node scripts/test-insights.mjs
import { computeInsights, outcomeFor, scorePercent, modeOf } from '../js/insights.js';
import { Chess } from '../vendor/chess.js';
let failed = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(ok ? 'PASS' : 'FAIL', m, ok ? '' : `\n  got ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`); if (!ok) failed++; };
const pgn = moves => { const g = new Chess(); for (const m of moves.split(' ')) g.move(m); return g.pgn(); };
const game = (over = {}) => ({ id: Math.random(), pgn: pgn('e4 e5 Nf3 Nc6 Bc4'), result: '1-0', reason: 'checkmate', mode: 'vs Milo', plies: 30, userColor: 'w', white: 'Me', black: 'Bot', date: '2026-01-01T00:00:00Z', ...over });

eq(outcomeFor(game()), 'win', 'white wins as white'); eq(outcomeFor(game({ userColor: 'b' })), 'loss', 'white wins, you were black');
eq(outcomeFor(game({ result: '1/2-1/2' })), 'draw', 'draw'); eq(outcomeFor(game({ result: '*' })), null, 'unfinished game ignored'); eq(outcomeFor(game({ userColor: null })), null, 'games you did not play in are ignored');
eq([modeOf({ mode: 'vs Milo' }), modeOf({ mode: 'Online' }), modeOf({ mode: 'Local game' }), modeOf({ mode: 'Imported' })], ['Computer', 'Online', 'Local', 'Imported'], 'mode labels');

// newest first: W (newest), L, W, W (oldest)
const games = [game(), game({ result: '0-1', reason: 'resignation' }), game({ mode: 'Online' }), game({ userColor: 'b', result: '0-1', pgn: pgn('d4 d5 c4') })];
const r = computeInsights(games);
eq([r.total.win, r.total.loss, r.total.draw, r.total.total], [3, 1, 0, 4], 'totals');
eq([r.byColor.w.total, r.byColor.b.total, r.byColor.b.win], [3, 1, 1], 'results by colour');
eq([r.byMode.Computer.total, r.byMode.Online.total], [3, 1], 'results by mode');
eq([r.wonBy.checkmate, r.lostBy.resignation], [3, 1], 'how games were won and lost');
eq(r.openings[0].name, 'Italian Game', 'most-played opening is recognised'); eq(r.openings[0].bucket.total, 3, 'opening game count');
eq(r.openings.some(o => /Queen/.test(o.name)), true, 'second opening recognised');
eq([r.bestStreak, r.currentStreak], [2, 1], 'win streaks (oldest W W, then L, then newest W)');
eq(r.form, ['win', 'loss', 'win', 'win'], 'recent form is newest first'); eq(r.avgMoves, 15, 'average game length in moves');
eq(scorePercent({ win: 1, draw: 2, loss: 1, total: 4 }), 50, 'score percentage counts draws as half');
eq(computeInsights([]).total.total, 0, 'no games is fine');
eq(computeInsights([game({ pgn: 'not a pgn' })]).openings.length, 0, 'unreadable PGN does not crash');
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
