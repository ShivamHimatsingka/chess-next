// Pure game-state helpers for the Firestore online backend (no network, no DOM), so they can be unit-tested.
import { Chess } from '../../vendor/chess.js';

export const DAY_MS = 86400000;

/**
 * Remaining time for each side, derived only from move timestamps so that every client agrees.
 * Same rules as GameSession: clocks start after both sides have moved once; increment is added from the third ply on.
 * moves[i].t is the (server-estimated) epoch ms at which ply i was played.
 */
export function clocksFromMoves(moves, baseMs, incMs, nowMs, over = false) {
  const clocks = { w: baseMs, b: baseMs };
  if (!baseMs) return clocks;
  for (let i = 2; i < moves.length; i++) {
    const side = i % 2 === 0 ? 'w' : 'b';
    clocks[side] = Math.max(0, clocks[side] - (moves[i].t - moves[i - 1].t)) + incMs;
  }
  if (!over && moves.length >= 2) {
    const side = moves.length % 2 === 0 ? 'w' : 'b';
    clocks[side] = Math.max(0, clocks[side] - (nowMs - moves[moves.length - 1].t));
  }
  return clocks;
}

/** Index of the first illegal move in a recorded list, or -1 if every move is legal in sequence. */
export function firstIllegalMove(moves) {
  const game = new Chess();
  for (let i = 0; i < moves.length; i++) {
    try { if (!game.move({ from: moves[i].from, to: moves[i].to, promotion: moves[i].promotion })) return i; } catch { return i; }
  }
  return -1;
}

export function colorOf(data, uid) {
  if (data.players?.[0] === uid) return 'w';
  if (data.players?.[1] === uid) return 'b';
  return null;
}

/** Build the snapshot shape the Play page expects from a Firestore game document. */
export function snapshotFromGame(id, data, uid, nowMs) {
  const moves = (data.moves || []).map(move => ({ from: move.from, to: move.to, promotion: move.promotion || undefined, san: move.san, t: move.t }));
  const chess = new Chess();
  for (const move of moves) { try { chess.move({ from: move.from, to: move.to, promotion: move.promotion }); } catch { break; } }
  const base = data.base || 0, inc = data.inc || 0;
  const over = data.status === 'over' || Boolean(data.result);
  const publicPlayer = player => (player ? { name: player.username, rating: player.rating, account: true } : { name: 'Waiting…', rating: 0, account: false });
  return {
    gameId: id,
    fen: chess.fen(),
    moves,
    clocks: clocksFromMoves(moves, base, inc, nowMs, over),
    base,
    inc,
    turn: chess.turn(),
    result: data.result || null,
    drawOffer: data.drawOffer || null,
    takebackOffer: data.takebackOffer || null,
    daily: data.daily || null,
    deadline: data.daily && !over ? (moves.length ? moves[moves.length - 1].t : data.created || nowMs) + data.daily * DAY_MS : null,
    rated: Boolean(data.rated),
    players: { w: publicPlayer(data.white), b: publicPlayer(data.black) },
    rematch: data.rematch || null,
    ratingChanges: data.ratingChanges || null,
    you: colorOf(data, uid),
    serverTime: nowMs,
  };
}

/** Elo update for one player. score: 1 win, 0.5 draw, 0 loss. */
export function eloUpdate(rating, games, opponentRating, score) {
  const k = games < 20 ? 40 : 24;
  const expected = 1 / (1 + 10 ** ((opponentRating - rating) / 400));
  return Math.max(100, Math.round(rating + k * (score - expected)));
}

export function categoryFor(baseMs, incMs) {
  const estimate = baseMs / 1000 + 40 * (incMs / 1000);
  return estimate < 180 ? 'bullet' : estimate < 600 ? 'blitz' : estimate < 1800 ? 'rapid' : 'classical';
}

/** Evaluate the end of a game after the latest move; returns a result object or null. */
export function resultAfterMoves(moves) {
  const chess = new Chess();
  for (const move of moves) chess.move({ from: move.from, to: move.to, promotion: move.promotion });
  const mover = moves.length % 2 === 1 ? 'w' : 'b';
  if (chess.isCheckmate()) return { winner: mover, reason: 'checkmate' };
  if (chess.isStalemate()) return { winner: null, reason: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'insufficient material' };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'repetition' };
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: '50-move rule' };
  return null;
}

/** Does `color` still have enough material to ever mate? Used for timeout-vs-insufficient-material draws. */
export function hasMatingMaterial(chess, color) {
  let minors = 0;
  for (const row of chess.board()) for (const piece of row) {
    if (!piece || piece.color !== color || piece.type === 'k') continue;
    if ('prq'.includes(piece.type)) return true;
    minors++;
  }
  return minors >= 2;
}

export function timeoutResult(moves, loser) {
  const chess = new Chess();
  for (const move of moves) chess.move({ from: move.from, to: move.to, promotion: move.promotion });
  const winner = loser === 'w' ? 'b' : 'w';
  return hasMatingMaterial(chess, winner) ? { winner, reason: 'timeout' } : { winner: null, reason: 'timeout vs insufficient material' };
}
