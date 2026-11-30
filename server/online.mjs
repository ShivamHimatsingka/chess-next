// In-memory multiplayer: matchmaking, friend challenges, authoritative clocks and moves.
// Transport: Server-Sent Events down, JSON POST up. No dependencies.
import { Chess } from '../vendor/chess.js';
import { randomBytes } from 'node:crypto';
import { userFromReq, currentRating, applyOnlineResult } from './accounts.mjs';

const streams = new Map();     // pid -> Set<ServerResponse>
const seeks = [];              // { pid, name, rating, base, inc, rated }
const challenges = new Map();  // code -> { pid, name, rating, base, inc, color, rated, created }
const games = new Map();       // id -> game
const playerGame = new Map();  // pid -> game id
const names = new Map();       // pid -> last known display name

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const sanitizeName = value => String(value || 'Guest').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 24) || 'Guest';
const other = color => (color === 'w' ? 'b' : 'w');
const newId = () => randomBytes(5).toString('hex');
const categoryFor = (base, inc) => { const estimate = base / 1000 + 40 * (inc / 1000); return estimate < 180 ? 'bullet' : estimate < 600 ? 'blitz' : estimate < 1800 ? 'rapid' : 'classical'; };

function emit(pid, event, data) {
  for (const res of streams.get(pid) || []) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function broadcastCount() {
  for (const pid of streams.keys()) emit(pid, 'online-count', { players: streams.size });
}

function hasMatingMaterial(chess, color) {
  let minors = 0;
  for (const row of chess.board()) for (const piece of row) {
    if (!piece || piece.color !== color || piece.type === 'k') continue;
    if ('prq'.includes(piece.type)) return true;
    minors++;
  }
  return minors >= 2;
}

const publicPlayer = ({ name, rating, username }) => ({ name, rating, account: Boolean(username) });

function snapshot(game) {
  settle(game);
  return {
    gameId: game.id,
    fen: game.chess.fen(),
    moves: game.moves,
    clocks: game.clocks,
    base: game.base,
    inc: game.inc,
    turn: game.chess.turn(),
    result: game.result,
    drawOffer: game.drawOffer,
    takebackOffer: game.takebackOffer || null,
    rated: game.rated,
    players: { w: publicPlayer(game.players.w), b: publicPlayer(game.players.b) },
    rematch: game.rematchFrom || null,
    ratingChanges: game.ratingChanges || null,
    serverTime: Date.now(),
  };
}

function push(game) {
  const data = snapshot(game);
  for (const color of ['w', 'b']) emit(game.players[color].pid, 'snapshot', { ...data, you: color });
}

/** Charge elapsed time to the side to move; flag if it ran out. */
function settle(game) {
  if (game.result || !game.base || game.moves.length < 2) return;
  const now = Date.now(), side = game.chess.turn();
  game.clocks[side] = Math.max(0, game.clocks[side] - (now - game.lastTick));
  game.lastTick = now;
  if (game.clocks[side] <= 0) {
    const winner = other(side);
    endGame(game, hasMatingMaterial(game.chess, winner) ? { winner, reason: 'timeout' } : { winner: null, reason: 'timeout vs insufficient material' });
  }
}

function scheduleFlag(game) {
  clearTimeout(game.flagTimer);
  if (game.result || !game.base || game.moves.length < 2) return;
  const side = game.chess.turn();
  game.flagTimer = setTimeout(() => { settle(game); push(game); }, game.clocks[side] + 60);
}

function endGame(game, result) {
  if (game.result) return;
  game.result = result;
  // Rated games between two accounts update server-side ratings.
  const { w, b } = game.players;
  if (game.rated && !result.aborted && game.moves.length >= 2 && w.username && b.username) {
    game.ratingChanges = applyOnlineResult(w.username, b.username, categoryFor(game.base, game.inc), result.winner === 'w' ? 1 : result.winner === 'b' ? 0 : 0.5);
  }
  game.drawOffer = null;
  clearTimeout(game.flagTimer);
}

function createGame(a, b, { base, inc, rated }) {
  // a and b are {pid,name,rating}; colour assignment is random unless `a.color` is set.
  const aWhite = a.color ? a.color === 'w' : Math.random() < 0.5;
  const white = aWhite ? a : b, black = aWhite ? b : a;
  const game = {
    id: newId(),
    chess: new Chess(START),
    moves: [],
    base, inc, rated,
    clocks: { w: base, b: base },
    lastTick: Date.now(),
    players: {
      w: { pid: white.pid, name: white.name, rating: white.rating, username: white.username },
      b: { pid: black.pid, name: black.name, rating: black.rating, username: black.username },
    },
    result: null,
    drawOffer: null,
    chat: [],
    created: Date.now(),
  };
  games.set(game.id, game);
  playerGame.set(white.pid, game.id);
  playerGame.set(black.pid, game.id);
  return game;
}

function startMatch(a, b, options, event) {
  const game = createGame(a, b, options);
  for (const color of ['w', 'b']) emit(game.players[color].pid, event, { gameId: game.id, you: color });
  push(game);
  return game;
}

function cleanupOldGames() {
  const cutoff = Date.now() - 6 * 3600 * 1000;
  for (const [id, game] of games) if (game.created < cutoff) { games.delete(id); }
  for (const [code, challenge] of challenges) if (challenge.created < cutoff) challenges.delete(code);
}
setInterval(cleanupOldGames, 600000).unref();

// ---------- HTTP ----------
async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 20000) throw Object.assign(new Error('Request too large'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function requireGame(body) {
  const game = games.get(body.gameId);
  if (!game) throw Object.assign(new Error('Game not found'), { status: 404 });
  const color = game.players.w.pid === body.pid ? 'w' : game.players.b.pid === body.pid ? 'b' : null;
  if (!color) throw Object.assign(new Error('You are not in this game'), { status: 403 });
  return { game, color };
}

// The client sends seconds; the server stores milliseconds.
const clampTime = body => ({
  base: Math.round(Math.max(0, Math.min(3 * 3600, Number(body.base) || 0)) * 1000),
  inc: Math.round(Math.max(0, Math.min(60, Number(body.inc) || 0)) * 1000),
});

const actions = {
  seek(body, user) {
    const { pid } = body, time = clampTime(body), category = categoryFor(time.base, time.inc);
    const name = user ? user.username : sanitizeName(body.name);
    const rating = user ? currentRating(user, category) : 800;
    const rated = Boolean(body.rated) && Boolean(user); // rated games need an account
    const username = user?.username;
    names.set(pid, name);
    removeSeek(pid);
    const index = seeks.findIndex(s => s.pid !== pid && s.base === time.base && s.inc === time.inc && s.rated === rated && !(username && s.username === username) && Math.abs(s.rating - rating) <= 600);
    if (index >= 0) {
      const [opponent] = seeks.splice(index, 1);
      startMatch({ pid, name, rating, username }, opponent, { ...time, rated }, 'matched');
      return { status: 'matched' };
    }
    seeks.push({ pid, name, rating, username, ...time, rated });
    emit(pid, 'waiting', { seeking: true });
    return { status: 'waiting' };
  },
  cancel({ pid }) { removeSeek(pid); emit(pid, 'waiting', { seeking: false }); return { ok: true }; },
  challenge(body, user) {
    const time = clampTime(body);
    const code = randomBytes(3).toString('hex').toUpperCase();
    challenges.set(code, { pid: body.pid, name: user ? user.username : sanitizeName(body.name), username: user?.username, rating: user ? currentRating(user, categoryFor(time.base, time.inc)) : 800, ...time, color: ['w', 'b'].includes(body.color) ? body.color : null, rated: false, created: Date.now() });
    return { code };
  },
  accept(body, user) {
    const code = String(body.code || '').toUpperCase().trim();
    const challenge = challenges.get(code);
    if (!challenge) throw Object.assign(new Error('That challenge code was not found or has expired.'), { status: 404 });
    if (challenge.pid === body.pid) throw Object.assign(new Error('You cannot accept your own challenge.'), { status: 400 });
    challenges.delete(code);
    const guest = { pid: body.pid, name: user ? user.username : sanitizeName(body.name), username: user?.username, rating: user ? currentRating(user, categoryFor(challenge.base, challenge.inc)) : 800 };
    const host = { pid: challenge.pid, name: challenge.name, username: challenge.username, rating: challenge.rating, color: challenge.color };
    startMatch(host, guest, { base: challenge.base, inc: challenge.inc, rated: false }, 'challenge-accepted');
    return { status: 'matched' };
  },
  sync(body) {
    const { game, color } = requireGame(body);
    return { ...snapshot(game), you: color, chat: game.chat };
  },
  move(body) {
    const { game, color } = requireGame(body);
    settle(game);
    if (game.result) { push(game); throw Object.assign(new Error('The game is over'), { status: 409 }); }
    if (game.chess.turn() !== color) throw Object.assign(new Error('Not your turn'), { status: 409 });
    let move;
    try { move = game.chess.move({ from: body.from, to: body.to, promotion: body.promotion }); } catch { /* illegal */ }
    if (!move) { push(game); throw Object.assign(new Error('Illegal move'), { status: 400 }); }
    const now = Date.now();
    if (game.base && game.moves.length >= 2) game.clocks[color] = Math.max(0, game.clocks[color] - (now - game.lastTick));
    game.moves.push({ from: move.from, to: move.to, promotion: move.promotion, san: move.san });
    if (game.base && game.moves.length > 2) game.clocks[color] += game.inc;
    game.lastTick = now;
    game.drawOffer = null;
    game.takebackOffer = null;
    const chess = game.chess;
    if (chess.isCheckmate()) endGame(game, { winner: color, reason: 'checkmate' });
    else if (chess.isStalemate()) endGame(game, { winner: null, reason: 'stalemate' });
    else if (chess.isInsufficientMaterial()) endGame(game, { winner: null, reason: 'insufficient material' });
    else if (chess.isThreefoldRepetition()) endGame(game, { winner: null, reason: 'repetition' });
    else if (chess.isDrawByFiftyMoves()) endGame(game, { winner: null, reason: '50-move rule' });
    scheduleFlag(game);
    push(game);
    return { ok: true };
  },
  resign(body) {
    const { game, color } = requireGame(body);
    endGame(game, { winner: other(color), reason: 'resignation' });
    push(game);
    return { ok: true };
  },
  abort(body) {
    const { game } = requireGame(body);
    if (game.moves.length >= 2) throw Object.assign(new Error('The game can no longer be aborted'), { status: 400 });
    endGame(game, { winner: null, reason: 'aborted', aborted: true });
    push(game);
    return { ok: true };
  },
  draw(body) {
    const { game, color } = requireGame(body);
    if (game.result) throw Object.assign(new Error('The game is over'), { status: 409 });
    if (body.action === 'offer') game.drawOffer = color;
    else if (body.action === 'accept' && game.drawOffer && game.drawOffer !== color) endGame(game, { winner: null, reason: 'agreement' });
    else game.drawOffer = null;
    push(game);
    return { ok: true };
  },
  takeback(body) {
    const { game, color } = requireGame(body);
    if (game.result) throw Object.assign(new Error('The game is over'), { status: 409 });
    if (body.action === 'offer') {
      if (!game.moves.length) throw Object.assign(new Error('There is nothing to take back'), { status: 400 });
      game.takebackOffer = color;
    } else if (body.action === 'accept' && game.takebackOffer && game.takebackOffer !== color) {
      // Undo back to the offerer's turn: one ply if they moved last, otherwise two.
      const offerer = game.takebackOffer, count = game.chess.turn() === offerer ? 2 : 1;
      for (let i = 0; i < count && game.moves.length; i++) game.moves.pop();
      const rebuilt = new Chess(START);
      for (const m of game.moves) rebuilt.move({ from: m.from, to: m.to, promotion: m.promotion });
      game.chess = rebuilt;
      game.takebackOffer = null;
      game.drawOffer = null;
      game.lastTick = Date.now();
      scheduleFlag(game);
    } else game.takebackOffer = null;
    push(game);
    return { ok: true };
  },
  rematch(body) {
    const { game, color } = requireGame(body);
    if (!game.result) throw Object.assign(new Error('The game is not over'), { status: 409 });
    if (game.rematchFrom && game.rematchFrom !== color) {
      // Swap colours: the previous Black player now has White.
      const next = createGame({ ...game.players.b, color: 'w' }, { ...game.players.w }, { base: game.base, inc: game.inc, rated: game.rated });
      for (const side of ['w', 'b']) emit(next.players[side].pid, 'matched', { gameId: next.id, you: side });
      push(next);
      return { status: 'matched' };
    }
    game.rematchFrom = color;
    push(game);
    return { status: 'offered' };
  },
  chat(body) {
    const { game, color } = requireGame(body);
    const text = String(body.text || '').slice(0, 300).trim();
    if (!text) throw Object.assign(new Error('Empty message'), { status: 400 });
    const message = { color, name: game.players[color].name, text, time: Date.now() };
    game.chat.push(message);
    game.chat = game.chat.slice(-100);
    for (const side of ['w', 'b']) emit(game.players[side].pid, 'chat', message);
    return { ok: true };
  },
};

function removeSeek(pid) {
  const index = seeks.findIndex(s => s.pid === pid);
  if (index >= 0) seeks.splice(index, 1);
}

/** Returns true if the request was handled. */
export async function handleOnline(req, res, url) {
  if (!url.pathname.startsWith('/api/online/')) return false;
  const route = url.pathname.slice('/api/online/'.length);
  try {
    if (route === 'health') { json(res, 200, { ok: true, players: streams.size, games: games.size }); return true; }
    if (route === 'stream') {
      const pid = url.searchParams.get('pid');
      if (!pid || pid.length > 40) { json(res, 400, { error: 'Missing player id' }); return true; }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 2000\n\n');
      if (!streams.has(pid)) streams.set(pid, new Set());
      streams.get(pid).add(res);
      broadcastCount();
      const gameId = playerGame.get(pid), game = gameId && games.get(gameId);
      if (game && !game.result) emit(pid, 'snapshot', { ...snapshot(game), you: game.players.w.pid === pid ? 'w' : 'b' });
      const keepAlive = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => {
        clearInterval(keepAlive);
        streams.get(pid)?.delete(res);
        if (!streams.get(pid)?.size) { streams.delete(pid); removeSeek(pid); broadcastCount(); }
      });
      return true;
    }
    if (req.method !== 'POST') { json(res, 405, { error: 'Use POST' }); return true; }
    const action = actions[route];
    if (!action) { json(res, 404, { error: 'Unknown endpoint' }); return true; }
    const body = await readBody(req);
    if (!body.pid || typeof body.pid !== 'string') { json(res, 400, { error: 'Missing player id' }); return true; }
    json(res, 200, action(body, await userFromReq(req)));
  } catch (error) {
    json(res, error.status || 500, { error: error.message || 'Server error' });
  }
  return true;
}
