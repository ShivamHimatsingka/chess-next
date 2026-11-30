// Openings: explorer, trainer and gambit study, all driven by the opening book.
import { Chess } from '../../vendor/chess.js';
import { Board } from '../board.js';
import { validOpenings } from '../openings.js';
import { play, soundForMove } from '../sound.js';
import { storage, readGames } from '../store.js';
import { $, $$, esc, toast } from '../util.js';
import { goPlay } from '../launch.js';
import { mastersExplorer } from '../lichess.js';

const GAMBITS = new Set(['Danish Gambit', 'King’s Gambit', 'Evans Gambit', 'Smith-Morra Gambit', 'Benko Gambit', 'Budapest Gambit', 'Blackmar-Diemer Gambit', 'Scotch Gambit', 'Queen’s Gambit', 'Englund Gambit', 'Albin Countergambit', 'Latvian Gambit']);

export function mount(root) {
  const all = validOpenings();
  let tab = storage.get('openings-tab', 'explorer'), query = '', side = 'all';
  let board = null, selected = null, ply = 0, trainer = null;
  const favorites = () => new Set(storage.get('opening-favorites', []));

  function shell() {
    board?.destroy();
    board = null;
    root.innerHTML = `
      <div class="page-head"><h1>Openings</h1><p class="muted">Study the first moves, drill them from memory, and meet them on the board.</p></div>
      <div class="tabs">${[['explorer', 'Lines'], ['database', 'Explorer'], ['trainer', 'Trainer'], ['gambits', 'Gambits'], ['saved', 'Saved']].map(([key, label]) => `<button class="${tab === key ? 'selected' : ''}" data-tab="${key}">${label}</button>`).join('')}</div>
      <div id="content"></div>`;
    $('.tabs', root).onclick = event => { const button = event.target.closest('[data-tab]'); if (button) { tab = button.dataset.tab; storage.set('openings-tab', tab); shell(); } };
    if (tab === 'trainer') renderTrainer(); else if (tab === 'database') renderDatabase(); else renderExplorer(tab === 'gambits' ? 'gambits' : tab === 'saved' ? 'saved' : 'all');
  }

  // ---------- explorer / gambits / saved ----------
  function renderExplorer(filterMode) {
    const content = $('#content', root), saved = favorites();
    const list = () => all.filter(op => {
      if (filterMode === 'gambits' && !GAMBITS.has(op.name) && !/Gambit/.test(op.name)) return false;
      if (filterMode === 'saved' && !saved.has(op.name)) return false;
      if (side !== 'all' && op.side !== side) return false;
      return `${op.name} ${op.eco} ${op.line}`.toLowerCase().includes(query);
    });
    content.innerHTML = `<div class="game-layout"><section class="board-col"><div class="board-holder"><div id="board"></div></div><div class="nav-controls wide"><button class="btn icon" data-act="first">⏮</button><button class="btn icon" data-act="prev">◀</button><span id="plyLabel" class="muted"></span><button class="btn icon" data-act="next">▶</button><button class="btn icon" data-act="last">⏭</button></div></section>
      <aside class="side-col card"><div class="filter-row"><input type="search" id="opSearch" placeholder="Search openings or ECO" value="${esc(query)}"/><select id="opSide">${['all', 'white', 'black'].map(v => `<option value="${v}" ${side === v ? 'selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}</select></div>
      <div class="opening-list" id="opList"></div>
      <div class="opening-detail" id="opDetail"></div></aside></div>`;
    board = new Board($('#board', root), { interactive: false });
    const renderList = () => {
      const items = list();
      $('#opList', root).innerHTML = items.length ? items.map(op => `<button class="opening-row ${selected?.name === op.name ? 'selected' : ''}" data-name="${esc(op.name)}"><span class="eco">${op.eco}</span><span>${esc(op.name)}</span><small>${esc(op.line)}</small></button>`).join('') : '<div class="muted">No openings match.</div>';
    };
    const select = (op, startPly = op.moves.length) => { selected = op; ply = startPly; show(); renderList(); };
    const show = () => {
      if (!selected) { board.setPosition(new Chess()); $('#opDetail', root).innerHTML = '<p class="muted">Select an opening to study it.</p>'; return; }
      const game = new Chess();
      for (let i = 0; i < ply; i++) game.move(selected.moves[i]);
      const last = game.history({ verbose: true }).at(-1);
      board.setPosition(game, { lastMove: last ? { from: last.from, to: last.to } : null });
      if (last) play(soundForMove(last, game));
      $('#plyLabel', root).textContent = `${ply} / ${selected.moves.length}`;
      const stats = personalStats(selected);
      const isFav = favorites().has(selected.name);
      $('#opDetail', root).innerHTML = `<h3>${esc(selected.name)} <span class="tag">${selected.eco}</span></h3>
        <div class="moves-inline">${selected.moves.map((san, i) => `<button class="${i + 1 === ply ? 'current' : ''}" data-ply="${i + 1}">${i % 2 === 0 ? `${i / 2 + 1}. ` : ''}${esc(san)}</button>`).join(' ')}</div>
        ${stats}
        <div class="controls"><button class="btn" data-act="fav">${isFav ? '★ Saved' : '☆ Save'}</button><button class="btn" data-act="analyze">Analysis board</button><button class="btn btn-green" data-act="practice">Practice vs computer</button></div>`;
    };
    content.onclick = event => {
      const row = event.target.closest('.opening-row');
      if (row) { select(all.find(op => op.name === row.dataset.name)); return; }
      const plyButton = event.target.closest('[data-ply]');
      if (plyButton) { ply = Number(plyButton.dataset.ply); show(); return; }
      const act = event.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'first') { ply = 0; show(); } else if (act === 'prev') { ply = Math.max(0, ply - 1); show(); }
      else if (act === 'next') { ply = Math.min(selected?.moves.length || 0, ply + 1); show(); }
      else if (act === 'last') { ply = selected?.moves.length || 0; show(); }
      else if (act === 'fav') { const set = favorites(); if (set.has(selected.name)) set.delete(selected.name); else set.add(selected.name); storage.set('opening-favorites', [...set]); show(); toast(set.has(selected.name) ? 'Saved to your repertoire' : 'Removed'); }
      else if (act === 'analyze') { const g = new Chess(); for (let i = 0; i < ply; i++) g.move(selected.moves[i]); sessionStorage.setItem('chess-next-analysis-pgn', g.pgn() || g.fen()); location.hash = '#analysis'; }
      else if (act === 'practice') { const g = new Chess(); for (let i = 0; i < ply; i++) g.move(selected.moves[i]); goPlay({ mode: 'bot', fen: g.fen(), color: g.turn(), bot: 'sofia', tc: [0, 0] }); }
    };
    $('#opSearch', root).oninput = event => { query = event.target.value.trim().toLowerCase(); renderList(); };
    $('#opSide', root).onchange = event => { side = event.target.value; renderList(); };
    renderList();
    if (selected && list().some(op => op.name === selected.name)) show(); else { selected = null; show(); }
  }

  function personalStats(opening) {
    const line = opening.moves;
    const matches = readGames().filter(game => {
      try { const g = new Chess(); g.loadPgn(game.pgn); const h = g.history(); return h.length >= line.length && line.every((m, i) => h[i] === m) && game.userColor && game.result !== '*'; } catch { return false; }
    });
    if (!matches.length) return '<p class="muted small">No saved games in this line yet.</p>';
    let w = 0, d = 0, l = 0;
    for (const game of matches) { if (game.result === '1/2-1/2') d++; else if ((game.result === '1-0') === (game.userColor === 'w')) w++; else l++; }
    return `<div class="wdl"><span class="win">${w}W</span><span class="draw">${d}D</span><span class="loss">${l}L</span><small>${matches.length} of your games</small></div>`;
  }

  // ---------- master-games database (Lichess explorer) ----------
  function renderDatabase() {
    const content = $('#content', root);
    let game = new Chess(), token = 0;
    content.innerHTML = `<div class="game-layout"><section class="board-col"><div class="board-holder"><div id="board"></div></div>
      <div class="nav-controls wide"><button class="btn" id="dbBack">◀ Undo</button><button class="btn" id="dbReset">Reset</button><button class="btn" id="dbFlip">⇅ Flip</button></div></section>
      <aside class="side-col card"><div class="panel-title">Master games <span class="tag" id="dbOpening"></span></div><div id="dbBody"><span class="spinner"></span></div>
      <p class="muted small">Statistics from the Lichess masters database (over-the-board games by 2200+ players). Play moves on the board or click a row.</p></aside></div>`;
    board = new Board($('#board', root), { onMove: move => play(move) });
    const play = ({ from, to, promotion }) => { try { game.move({ from, to, promotion }); } catch { return; } show(); };
    const show = async () => {
      const mine = ++token, fen = game.fen();
      const last = game.history({ verbose: true }).at(-1);
      board.setPosition(game, { lastMove: last ? { from: last.from, to: last.to } : null });
      $('#dbBody', root).innerHTML = '<span class="spinner"></span> Loading…';
      try {
        const data = await mastersExplorer(fen);
        if (mine !== token) return;
        $('#dbOpening', root).textContent = data.opening ? `${data.opening.eco} ${data.opening.name}` : '';
        const total = data.white + data.draws + data.black;
        const bar = (w, d, b) => { const sum = w + d + b || 1; return `<span class="wdl-bar"><i class="w" style="width:${(w / sum) * 100}%"></i><i class="d" style="width:${(d / sum) * 100}%"></i><i class="b" style="width:${(b / sum) * 100}%"></i></span>`; };
        $('#dbBody', root).innerHTML = total
          ? `<table class="explorer"><thead><tr><th>Move</th><th>Games</th><th>White / Draw / Black</th></tr></thead><tbody>${data.moves.map(m => `<tr data-uci="${m.uci}"><td><b>${esc(m.san)}</b></td><td>${(m.white + m.draws + m.black).toLocaleString()} <small class="muted">${Math.round(((m.white + m.draws + m.black) / total) * 100)}%</small></td><td>${bar(m.white, m.draws, m.black)}</td></tr>`).join('')}<tr class="total"><td>Total</td><td>${total.toLocaleString()}</td><td>${bar(data.white, data.draws, data.black)}</td></tr></tbody></table>
            ${data.topGames?.length ? `<div class="panel-subtitle">Top games</div>${data.topGames.map(g => `<a class="top-game" href="https://lichess.org/${g.id}" target="_blank" rel="noopener noreferrer"><span>${esc(g.white.name)} (${g.white.rating}) – ${esc(g.black.name)} (${g.black.rating})</span><small>${g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'} · ${g.year || ''}</small></a>`).join('')}` : ''}`
          : '<p class="muted">No master games reached this position.</p>';
      } catch (error) {
        if (mine === token) $('#dbBody', root).innerHTML = `<p class="bad">Could not load the database: ${esc(error.message)}. It needs an internet connection.</p>`;
      }
    };
    content.addEventListener('click', event => {
      const row = event.target.closest('tr[data-uci]');
      if (row) play({ from: row.dataset.uci.slice(0, 2), to: row.dataset.uci.slice(2, 4), promotion: row.dataset.uci[4] });
    });
    $('#dbBack', root).onclick = () => { game.undo(); show(); };
    $('#dbReset', root).onclick = () => { game = new Chess(); show(); };
    $('#dbFlip', root).onclick = () => board.flip();
    show();
  }

  // ---------- trainer ----------
  function renderTrainer() {
    const content = $('#content', root);
    const options = all.map((op, i) => `<option value="${i}">${esc(op.name)}</option>`).join('');
    const best = storage.get('opening-trainer', { best: 0, correct: 0 });
    content.innerHTML = `<div class="game-layout"><section class="board-col"><div class="board-holder"><div id="board"></div></div></section>
      <aside class="side-col card"><div class="panel-title">Opening trainer</div><p class="muted">Play the next book move for the side you choose. Other moves may be fine, but this drill checks the main line.</p>
      <div class="setup-row"><label>Opening</label><select id="trOpening">${options}</select></div>
      <div class="setup-row"><label>Train as</label><select id="trColor"><option value="w">White</option><option value="b">Black</option></select></div>
      <div class="controls"><button class="btn btn-green" id="trStart">Start drill</button><button class="btn" id="trReveal" disabled>Show move</button><button class="btn" id="trNext" disabled>Next →</button></div>
      <div class="status" id="trFeedback">Choose an opening and start.</div>
      <div class="stat-row"><div><strong id="trScore">0</strong><small>Session</small></div><div><strong id="trBest">${best.best}</strong><small>Best</small></div></div></aside></div>`;
    board = new Board($('#board', root), { onMove: move => onTrainerMove(move), canMove: (piece) => trainer && !trainer.solved && piece.color === trainer.color });
    board.setPosition(new Chess());
    board.setInteractive(false);
    let score = 0;
    const feedback = html => { $('#trFeedback', root).innerHTML = html; };
    const start = () => {
      const op = all[Number($('#trOpening', root).value)], color = $('#trColor', root).value;
      const indexes = op.moves.map((_, i) => i).filter(i => (i % 2 === 0) === (color === 'w'));
      const index = indexes[Math.floor(Math.random() * indexes.length)];
      if (index === undefined) { feedback('This line has no moves for that side.'); return; }
      const game = new Chess();
      for (let i = 0; i < index; i++) game.move(op.moves[i]);
      trainer = { op, color, index, game, expected: op.moves[index], solved: false };
      board.setOrientation(color);
      board.setPosition(game);
      board.setInteractive(true);
      $('#trReveal', root).disabled = false;
      $('#trNext', root).disabled = true;
      feedback(`<strong>${esc(op.name)}</strong> — find ${color === 'w' ? 'White' : 'Black'}’s move.`);
    };
    const onTrainerMove = ({ from, to, promotion }) => {
      const trial = new Chess(trainer.game.fen());
      const move = trial.move({ from, to, promotion });
      if (move.san === trainer.expected) {
        trainer.game = trial; trainer.solved = true;
        board.setPosition(trial, { lastMove: { from, to } });
        play(soundForMove(move, trial));
        score++;
        const stats = storage.get('opening-trainer', { best: 0, correct: 0 });
        stats.correct++; stats.best = Math.max(stats.best, score);
        storage.set('opening-trainer', stats);
        $('#trScore', root).textContent = score; $('#trBest', root).textContent = stats.best;
        board.setInteractive(false);
        $('#trNext', root).disabled = false; $('#trReveal', root).disabled = true;
        feedback(`<span class="good">✔ ${esc(trainer.expected)} is the book move.</span>`);
      } else {
        play('illegal');
        board.setPosition(trainer.game);
        score = 0; $('#trScore', root).textContent = 0;
        feedback('<span class="bad">Not the book move — try again, or reveal it.</span>');
      }
    };
    $('#trStart', root).onclick = () => { score = 0; $('#trScore', root).textContent = 0; start(); };
    $('#trNext', root).onclick = start;
    $('#trReveal', root).onclick = () => {
      const move = trainer.game.move(trainer.expected);
      trainer.solved = true;
      board.setPosition(trainer.game, { lastMove: { from: move.from, to: move.to }, animate: true });
      board.setInteractive(false);
      score = 0; $('#trScore', root).textContent = 0;
      $('#trNext', root).disabled = false; $('#trReveal', root).disabled = true;
      feedback(`The book move is <strong>${esc(trainer.expected)}</strong>.`);
    };
  }

  shell();
  return () => board?.destroy();
}
