// Live: games being played right now, and a spectator view for any of them.
import { Chess } from '../../vendor/chess.js';
import { Board } from '../board.js';
import { onlineClient } from '../online.js';
import { backend } from '../backend.js';
import { account } from '../account.js';
import { openAuthDialog } from '../auth-ui.js';
import { play, soundForMove } from '../sound.js';
import { $, esc, formatClock, timeControlLabel } from '../util.js';

export function mount(root) {
  const online = onlineClient();
  if (backend.kind !== 'firebase' || typeof online.liveGames !== 'function') {
    root.innerHTML = '<div class="page-head"><h1>Live games</h1></div><div class="card empty"><h3>Watching games needs the online service</h3><p class="muted">Connect the site to Firebase to list and spectate live games (see FIREBASE_SETUP.md).</p><a class="btn" href="#home">Back home</a></div>';
    return () => {};
  }
  if (!account.user) {
    root.innerHTML = '<div class="page-head"><h1>Live games</h1></div><div class="card empty"><h3>Sign in to watch games</h3><button class="btn btn-green" id="signin">Sign in</button></div>';
    $('#signin', root).onclick = () => openAuthDialog('login');
    return () => {};
  }

  let alive = true, unsub = null, board = null, timer = null, listTimer = null, watching = null;

  async function showList() {
    unsub?.(); unsub = null; clearInterval(timer); board?.destroy(); board = null;
    root.innerHTML = '<div class="page-head"><h1>Live games</h1><p class="muted">Games being played right now. Click one to watch.</p></div><div id="list" class="cards"><span class="spinner"></span></div>';
    const load = async () => {
      try {
        const games = await online.liveGames();
        if (!alive || watching) return;
        $('#list', root).innerHTML = games.length ? games.map(game => `<button class="card live-card" data-watch="${game.id}"><b>${esc(game.white)}</b> <span class="rating">(${game.whiteRating ?? '?'})</span><span class="vs">vs</span><b>${esc(game.black)}</b> <span class="rating">(${game.blackRating ?? '?'})</span><small class="muted">${esc(timeControlLabel(game.base, game.inc))}${game.rated ? ' · rated' : ''} · move ${Math.ceil(game.plies / 2)}</small></button>`).join('') : '<p class="muted">Nobody is playing right now. Start a game from the Play page!</p>';
      } catch (error) { if (alive) $('#list', root).innerHTML = `<p class="bad">${esc(error.message)}</p>`; }
    };
    await load();
    clearInterval(listTimer);
    listTimer = setInterval(load, 15000);
  }

  function watch(gameId) {
    watching = gameId;
    clearInterval(listTimer);
    root.innerHTML = `<div class="page-head"><button class="btn small" id="back">← All live games</button><h1>Watching</h1></div>
      <div class="game-layout"><section class="board-col"><div class="player-bar" id="top"></div><div class="board-holder"><div id="board"></div></div><div class="player-bar" id="bottom"></div></section>
      <aside class="side-col card"><div class="panel-title" id="gameTitle">Live game</div><div class="move-list" id="moves"></div><div class="status" id="state"></div><div class="controls"><button class="btn" id="flip">⇅ Flip</button></div></aside></div>`;
    board = new Board($('#board', root), { interactive: false });
    $('#back', root).onclick = () => { watching = null; showList(); };
    $('#flip', root).onclick = () => { board.flip(); draw(); };
    let snap = null, lastPlies = 0;
    const draw = () => {
      if (!snap) return;
      const game = new Chess();
      for (const move of snap.moves) game.move({ from: move.from, to: move.to, promotion: move.promotion });
      const last = snap.moves.at(-1);
      board.setPosition(game, { lastMove: last ? { from: last.from, to: last.to } : null, animate: snap.moves.length === lastPlies + 1 });
      if (snap.moves.length > lastPlies && last) play(soundForMove(game.history({ verbose: true }).at(-1), game));
      lastPlies = snap.moves.length;
      const clocks = snap.base && !snap.result ? liveClocks() : snap.clocks;
      for (const [id, color] of [['top', board.orientation === 'w' ? 'b' : 'w'], ['bottom', board.orientation]]) {
        const p = snap.players[color];
        $(`#${id}`, root).innerHTML = `<div class="avatar">${esc((p.name || '?')[0].toUpperCase())}</div><div class="who"><strong>${esc(p.name)} <span class="rating">(${p.rating ?? '?'})</span></strong></div>${snap.base ? `<div class="clock ${!snap.result && snap.moves.length >= 2 && snap.turn === color ? 'active' : ''}">${formatClock(clocks[color])}</div>` : ''}`;
      }
      $('#gameTitle', root).textContent = `${snap.players.w.name} vs ${snap.players.b.name}`;
      let html = '';
      for (let i = 0; i < snap.moves.length; i += 2) html += `<div class="move-row"><span class="num">${i / 2 + 1}.</span><button>${esc(snap.moves[i].san)}</button>${snap.moves[i + 1] ? `<button>${esc(snap.moves[i + 1].san)}</button>` : '<span></span>'}</div>`;
      $('#moves', root).innerHTML = html || '<div class="muted empty-moves">No moves yet.</div>';
      $('#state', root).textContent = snap.result ? (snap.result.winner ? `${snap.result.winner === 'w' ? 'White' : 'Black'} won by ${snap.result.reason}` : `Draw (${snap.result.reason})`) : `${snap.turn === 'w' ? 'White' : 'Black'} to move`;
    };
    let received = Date.now();
    const liveClocks = () => { const c = { ...snap.clocks }; if (snap.moves.length >= 2) c[snap.turn] = Math.max(0, c[snap.turn] - (Date.now() - received)); return c; };
    unsub = online.spectate(gameId, next => { if (!next) { $('#state', root).textContent = 'This game is no longer available.'; return; } snap = next; received = Date.now(); draw(); });
    timer = setInterval(() => { if (snap && snap.base && !snap.result) draw(); }, 1000);
  }

  root.addEventListener('click', event => { const card = event.target.closest('[data-watch]'); if (card) watch(card.dataset.watch); });
  showList();
  return () => { alive = false; unsub?.(); clearInterval(timer); clearInterval(listTimer); board?.destroy(); };
}
