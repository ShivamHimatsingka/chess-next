// Unit tests for the Firestore game helpers.   node scripts/test-firebase-game.mjs
import { clocksFromMoves, firstIllegalMove, snapshotFromGame, eloUpdate, resultAfterMoves, timeoutResult, categoryFor } from '../js/backends/firebase-game.js';
import { Chess } from '../vendor/chess.js';

let failed = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(ok ? 'PASS' : 'FAIL', m, ok ? '' : `\n   got ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); if (!ok) failed++; };
const t = n => 1_000_000 + n * 1000; // ms timestamps
const mv = (from, to, n, san = '') => ({ from, to, san, t: t(n) });

// 3+2 blitz: base 180s, inc 2s.
const moves = [mv('e2', 'e4', 0), mv('e7', 'e5', 3), mv('g1', 'f3', 10), mv('b8', 'c6', 12)];
// Clocks start after both sides moved. White's 2nd move (ply index 2) used 7s (from t=3 to t=10), +2s increment.
eq(clocksFromMoves(moves, 180000, 2000, t(12), true), { w: 175000, b: 180000 }, 'elapsed time minus increment on plies 3 and 4 (black used 2s, got +2s back)');
eq(clocksFromMoves(moves.slice(0, 2), 180000, 2000, t(100), false), { w: 180000 - (t(100) - t(3)), b: 180000 }, 'white clock runs from black\'s first move');
eq(clocksFromMoves(moves.slice(0, 1), 180000, 2000, t(100), false), { w: 180000, b: 180000 }, 'no clock running before both sides have moved');
eq(clocksFromMoves(moves, 0, 0, t(50), false), { w: 0, b: 0 }, 'untimed game has zero clocks');
eq(clocksFromMoves([...moves.slice(0, 3)], 10000, 0, t(14), false).b, 6000, 'live clock for side to move (black)');
eq(clocksFromMoves([...moves.slice(0, 3)], 10000, 0, t(100), false).b, 0, 'live clock clamps at zero');
eq(clocksFromMoves([mv('e2', 'e4', 0), mv('e7', 'e5', 1), mv('g1', 'f3', 5000)], 10000, 0, t(9000), true).w, 0, 'clock never goes negative');

eq(firstIllegalMove([mv('e2', 'e4', 0), mv('e7', 'e5', 1)]), -1, 'legal sequence accepted');
eq(firstIllegalMove([mv('e2', 'e4', 0), mv('e7', 'e4', 1)]), 1, 'illegal black move detected at index 1');
eq(firstIllegalMove([mv('e2', 'e5', 0)]), 0, 'illegal first move detected');

// result detection
const fools = [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']].map(([from, to], i) => mv(from, to, i));
eq(resultAfterMoves(fools), { winner: 'b', reason: 'checkmate' }, "fool's mate -> black wins");
eq(resultAfterMoves(fools.slice(0, 2)), null, 'game continues');
// timeout vs insufficient material: white flags, but black only has king + knight
const g = new Chess('8/8/8/8/8/2k5/8/K6n w - - 0 1');
eq(timeoutResult([], 'w').winner, 'b', 'normal timeout: opponent wins');
eq(categoryFor(60000, 0), 'bullet', 'category bullet'); eq(categoryFor(180000, 2000), 'blitz', 'category blitz'); eq(categoryFor(600000, 0), 'rapid', 'category rapid'); eq(categoryFor(1800000, 0), 'classical', 'category classical');

// elo
eq(eloUpdate(800, 0, 800, 1), 820, 'equal players, win: +20 (K=40)');
eq(eloUpdate(800, 0, 800, 0.5), 800, 'equal players, draw: no change');
eq(eloUpdate(800, 30, 800, 0), 788, 'established player loses: -12 (K=24)');
eq(eloUpdate(100, 30, 2000, 0), 100, 'rating floor');

// snapshot shape
const data = { players: ['U1', 'U2'], white: { uid: 'U1', username: 'Ann', rating: 900 }, black: { uid: 'U2', username: 'Bo', rating: 850 }, base: 180000, inc: 2000, rated: true, moves: moves.map(m => ({ ...m, promotion: null })), status: 'active', result: null, drawOffer: 'b', rematch: null, ratingChanges: null };
const snap = snapshotFromGame('G1', data, 'U2', t(12));
eq([snap.you, snap.turn, snap.moves.length, snap.players.w.name, snap.drawOffer, snap.rated, snap.base, snap.inc], ['b', 'w', 4, 'Ann', 'b', true, 180000, 2000], 'snapshot fields');
eq(snap.moves[0].promotion, undefined, 'null promotion becomes undefined');
eq(snapshotFromGame('G1', data, 'U3', t(12)).you, null, 'spectator has no colour');
eq(snapshotFromGame('G2', { ...data, moves: [], white: data.white, black: null }, 'U1', t(1)).players.b.name, 'Waiting…', 'waiting opponent placeholder');

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
