// Pure game logic (no DOM): board state, clocks, results, PGN.
// Used for local, bot and online games alike.
import { Chess } from '../vendor/chess.js';
import { other, sideName, uid } from './util.js';
import { variantWin, countChecks, variantName } from './variants.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function hasMatingMaterial(game, color) {
  let minors = 0;
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== color || piece.type === 'k') continue;
      if (['p', 'r', 'q'].includes(piece.type)) return true;
      minors++;
    }
  }
  return minors >= 2;
}

export class GameSession {
  /**
   * @param {object} config { fen, base (ms), inc (ms), white, black, mode, rated, id }
   * white/black: { name, rating, avatar, type: 'human'|'bot'|'remote', botId }
   */
  constructor(config) {
    this.id = config.id || uid();
    this.variant = config.variant && config.variant !== 'standard' ? config.variant : null;
    this.startFen = config.fen || START;
    this.chess = new Chess(this.startFen);
    this.base = config.base || 0;
    this.inc = config.inc || 0;
    this.players = { w: config.white, b: config.black };
    this.mode = config.mode || 'local';
    this.rated = Boolean(config.rated);
    this.clocks = { w: this.base, b: this.base };
    this.lastTick = null;
    this.result = null; // { winner: 'w'|'b'|null, reason }
    this.moves = [];    // verbose moves in order
    this.startedAt = Date.now();
    this.takebacks = 0;
  }

  /** Checks given so far by each side (for Three-check). */
  checks() { return countChecks(this.moves.map(m => m.san)); }

  get turn() { return this.chess.turn(); }
  get over() { return Boolean(this.result); }
  get plies() { return this.moves.length; }
  get clockRunning() { return Boolean(this.base) && !this.over && this.moves.length >= 2; }

  /** Position after `ply` half-moves, as an independent Chess instance. */
  positionAt(ply) {
    if (ply >= this.moves.length) return this.chess;
    const game = new Chess(this.startFen);
    for (let i = 0; i < ply; i++) game.move(this.moves[i].san);
    return game;
  }

  /** Apply a move for the side to move. Returns the verbose move, or null if illegal/game over. */
  makeMove({ from, to, promotion }, now = Date.now()) {
    if (this.over) return null;
    const mover = this.chess.turn();
    let move;
    try { move = this.chess.move({ from, to, promotion }); } catch { return null; }
    if (!move) return null;
    this.#settleClock(now, mover);
    this.moves.push(move);
    if (this.base && this.moves.length > 2) this.clocks[mover] += this.inc;
    this.lastTick = now;
    this.#checkEnd(mover);
    return move;
  }

  #settleClock(now, mover) {
    if (this.clockRunning && this.lastTick) this.clocks[mover] = Math.max(0, this.clocks[mover] - (now - this.lastTick));
  }

  #checkEnd(mover) {
    const chess = this.chess;
    if (this.variant) {
      const before = countChecks(this.moves.slice(0, -1).map(m => m.san));
      const won = variantWin(this.variant, chess, mover, before);
      if (won) { this.finish({ winner: mover, reason: won }); return; }
    }
    if (chess.isCheckmate()) this.finish({ winner: mover, reason: 'checkmate' });
    else if (chess.isStalemate()) this.finish({ winner: null, reason: 'stalemate' });
    else if (!this.variant && chess.isInsufficientMaterial()) this.finish({ winner: null, reason: 'insufficient material' });
    else if (chess.isThreefoldRepetition()) this.finish({ winner: null, reason: 'repetition' });
    else if (chess.isDrawByFiftyMoves()) this.finish({ winner: null, reason: '50-move rule' });
  }

  finish(result) {
    if (this.over) return;
    this.result = result;
    this.lastTick = null;
  }

  /** Advance clocks to `now`; flags the side to move if it is out of time. Returns true on timeout. */
  tick(now = Date.now()) {
    if (!this.clockRunning || this.lastTick == null) return false;
    const side = this.turn;
    this.clocks[side] = Math.max(0, this.clocks[side] - (now - this.lastTick));
    this.lastTick = now;
    if (this.clocks[side] <= 0) {
      this.flag(side);
      return true;
    }
    return false;
  }

  /** Clocks as they would read at `now`, without changing state. */
  liveClocks(now = Date.now()) {
    const clocks = { ...this.clocks };
    if (this.clockRunning && this.lastTick != null) clocks[this.turn] = Math.max(0, clocks[this.turn] - (now - this.lastTick));
    return clocks;
  }

  flag(side) {
    if (this.over) return;
    this.clocks[side] = 0;
    const winner = other(side);
    this.finish(hasMatingMaterial(this.chess, winner) ? { winner, reason: 'timeout' } : { winner: null, reason: 'timeout vs insufficient material' });
  }

  resign(side) { this.finish({ winner: other(side), reason: 'resignation' }); }
  agreeDraw() { this.finish({ winner: null, reason: 'agreement' }); }
  abort() { this.finish({ winner: null, reason: 'aborted', aborted: true }); }

  /** Take back moves until it is `color`'s turn again (one or two plies). */
  takeback(color) {
    if (this.over || !this.moves.length) return false;
    const target = this.turn === color ? 2 : 1;
    for (let i = 0; i < target && this.moves.length; i++) { this.chess.undo(); this.moves.pop(); }
    this.lastTick = Date.now();
    this.takebacks++;
    return true;
  }

  /** Overwrite clocks from an authoritative source (online games). */
  setClocks(w, b, now = Date.now()) {
    this.clocks = { w, b };
    this.lastTick = now;
  }

  describeResult() {
    if (!this.result) return '';
    const { winner, reason } = this.result;
    if (this.result.aborted) return 'Game aborted';
    return winner ? `${sideName(winner)} won by ${reason}` : `Draw by ${reason}`;
  }

  resultString() {
    if (!this.result || this.result.aborted) return '*';
    return this.result.winner === 'w' ? '1-0' : this.result.winner === 'b' ? '0-1' : '1/2-1/2';
  }

  pgn() {
    const game = new Chess(this.startFen);
    const headers = {
      Event: this.mode === 'online' ? 'Online game' : this.mode === 'bot' ? 'Game vs computer' : 'Casual game',
      Site: 'CHESS NEXT',
      Date: new Date(this.startedAt).toISOString().slice(0, 10).replaceAll('-', '.'),
      White: this.players.w.name,
      Black: this.players.b.name,
      Result: this.resultString(),
      ...(this.variant ? { Variant: variantName(this.variant) } : {}),
      TimeControl: this.base ? `${this.base / 1000}${this.inc ? `+${this.inc / 1000}` : ''}` : '-',
    };
    for (const [key, value] of Object.entries(headers)) game.setHeader(key, value);
    if (this.players.w.rating) game.setHeader('WhiteElo', String(this.players.w.rating));
    if (this.players.b.rating) game.setHeader('BlackElo', String(this.players.b.rating));
    for (const move of this.moves) game.move(move.san);
    return game.pgn();
  }

  toRecord(userColor) {
    return {
      id: this.id,
      pgn: this.pgn(),
      date: new Date(this.startedAt).toISOString(),
      result: this.resultString(),
      reason: this.result?.reason || '',
      mode: this.mode === 'bot' ? `vs ${this.players[other(userColor || 'w')].name}` : this.mode === 'online' ? 'Online' : 'Local game',
      plies: this.moves.length,
      userColor: userColor || null,
      white: this.players.w.name,
      black: this.players.b.name,
      variant: this.variant,
    };
  }
}

/** Material counts and captured pieces for the player bars. */
export const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function materialSummary(game) {
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const have = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const row of game.board()) for (const piece of row) if (piece && piece.type !== 'k') have[piece.color][piece.type]++;
  // Pieces a side has captured = opponent's missing pieces (promotions can make this approximate).
  const captured = { w: [], b: [] };
  let score = { w: 0, b: 0 };
  for (const color of ['w', 'b']) {
    const opp = other(color);
    for (const type of ['q', 'r', 'b', 'n', 'p']) {
      const missing = Math.max(0, start[type] - have[opp][type]);
      for (let i = 0; i < missing; i++) captured[color].push(type);
    }
    for (const type of Object.keys(PIECE_VALUE)) score[color] += have[color][type] * PIECE_VALUE[type] || 0;
  }
  return { captured, diff: score.w - score.b };
}
