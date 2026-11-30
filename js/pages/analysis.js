// Analysis board: free play with live Stockfish lines, PGN/FEN import and a position editor.
import { Chess } from '../../vendor/chess.js';
import { Board, pieceElement } from '../board.js';
import { getEngine, whiteCp, formatScore } from '../engine.js';
import { detectOpening } from '../openings.js';
import { play, soundForMove } from '../sound.js';
import { settings } from '../store.js';
import { createEvalBar } from '../ui.js';
import { $, $$, esc, toast, copyText, downloadFile } from '../util.js';
import { tablebase, describeTablebase, pieceCount } from '../lichess.js';

import { MoveTree } from '../movetree.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function mount(root) {
  let tree = new MoveTree(START), engineOn = true, lineCount = 3, depth = 16, alive = true, editing = false, runId = 0;
  const engine = getEngine('analysis');

  root.innerHTML = `
    <div class="game-layout analysis">
      <section class="board-col">
        <div class="board-with-eval"><div id="evalBar"></div><div class="board-holder"><div id="board"></div></div></div>
      </section>
      <aside class="side-col card">
        <div class="panel-title">Analysis <span class="tag" id="openingTag"></span></div>
        <div class="engine-head"><label class="switch"><input type="checkbox" id="engineToggle" checked/><span>Engine</span></label>
          <select id="lineCount"><option value="1">1 line</option><option value="2">2 lines</option><option value="3" selected>3 lines</option><option value="5">5 lines</option></select>
          <select id="depthSel"><option value="12">Depth 12</option><option value="16" selected>Depth 16</option><option value="20">Depth 20</option></select></div>
        <div class="tablebase" id="tablebase" hidden></div>
        <div class="engine-lines" id="engineLines"><div class="muted">Engine starting…</div></div>
        <div class="move-list" id="moveList"></div>
        <div class="nav-controls"><button class="btn icon" data-act="first">⏮</button><button class="btn icon" data-act="prev">◀</button><button class="btn icon" data-act="next">▶</button><button class="btn icon" data-act="last">⏭</button></div>
        <div class="controls" id="varTools" hidden><button class="btn small" data-act="promote" id="promoteVar" hidden>↑ Make main line</button><button class="btn small" data-act="delete-from-here">🗑 Delete from here</button></div>
        <div class="controls">
          <button class="btn" data-act="flip">⇅ Flip</button><button class="btn" data-act="editor">✎ Set up</button><button class="btn" data-act="reset">Reset</button>
          <button class="btn" data-act="copy-fen">FEN</button><button class="btn" data-act="copy-pgn">PGN</button><button class="btn" data-act="download">⬇ PGN</button>
        </div>
        <details class="import"><summary>Import</summary>
          <textarea id="importText" placeholder="Paste a PGN or FEN here"></textarea>
          <div class="controls"><button class="btn btn-green" id="importBtn">Load</button><button class="btn" id="reviewBtn">Full game review →</button></div>
        </details>
      </aside>
    </div>
    <div class="editor card" id="editor" hidden></div>`;

  const evalBar = createEvalBar($('#evalBar', root));
  const board = new Board($('#board', root), { onMove: move => onUserMove(move) });
  const position = () => tree.positionAt();

  function onUserMove({ from, to, promotion }) {
    const node = tree.add({ from, to, promotion });
    if (!node) return;
    play(soundForMove({ ...node, flags: '', captured: undefined }, tree.positionAt()));
    update();
  }

  function update(animate = false) {
    const game = position(), last = tree.current.parent ? tree.current : null;
    board.setPosition(game, { lastMove: last ? { from: last.from, to: last.to } : null, animate });
    board.setInteractive(!game.isGameOver() && !editing);
    renderMoves();
    const opening = detectOpening(tree.path().map(node => node.san));
    $('#openingTag', root).textContent = opening ? `${opening.eco} ${opening.name}` : '';
    if (engineOn) analyze(game); else { board.setEngineArrows([]); }
    showTablebase(game.fen(), game.turn());
  }

  let tbToken = 0;
  async function showTablebase(fen, turn) {
    const host = $('#tablebase', root), mine = ++tbToken;
    if (pieceCount(fen) > 7) { host.hidden = true; return; }
    try {
      const result = await tablebase(fen);
      if (mine !== tbToken || !result) return;
      host.hidden = false;
      const best = result.moves?.[0];
      host.innerHTML = `<b>Tablebase</b>: ${esc(describeTablebase(result, turn))}${best ? ` <span class="muted">· best ${esc(best.san)}</span>` : ''}`;
    } catch { host.hidden = true; }
  }

  async function analyze(game) {
    const id = ++runId, fen = game.fen();
    if (game.isGameOver()) {
      engine.stop();
      const mate = game.isCheckmate();
      evalBar.set(mate ? (game.turn() === 'w' ? -10000 : 10000) : 0, mate ? 'M0' : '0.0', board.orientation);
      $('#engineLines', root).innerHTML = `<div class="muted">${mate ? 'Checkmate' : 'Draw'}</div>`;
      board.setEngineArrows([]);
      return;
    }
    $('#engineLines', root).innerHTML = '<div class="muted"><span class="spinner"></span> Analyzing…</div>';
    try {
      const result = await engine.analyze(fen, { depth, multiPV: lineCount, onInfo: info => { if (id === runId && alive) showLines(info, fen); } });
      if (id === runId && alive && !result.cancelled) showLines(result, fen);
    } catch (error) {
      $('#engineLines', root).innerHTML = `<div class="bad">Engine unavailable: ${esc(error.message)}</div>`;
    }
  }

  function showLines(info, fen) {
    if (!info.lines.length) return;
    const top = info.lines[0];
    evalBar.set(whiteCp(top, fen), formatScore(top, fen), board.orientation);
    const host = $('#engineLines', root);
    host.innerHTML = info.lines.map(line => `<div class="engine-line" data-uci="${line.pv[0]}"><span class="score ${whiteCp(line, fen) >= 0 ? 'plus' : 'minus'}">${formatScore(line, fen)}</span><span class="pv">${esc(pvToSan(fen, line.pv.slice(0, 9)))}</span><small>d${line.depth}</small></div>`).join('');
    if (settings.bestMoveArrows) {
      const colors = [4, 5, 2];
      board.setEngineArrows(info.lines.slice(0, 3).map((line, index) => ({ from: line.pv[0].slice(0, 2), to: line.pv[0].slice(2, 4), color: colors[index] ?? 4, opacity: index ? 0.4 : 0.8, width: index ? 11 : 16 })));
    }
  }

  // The move list is inline text with variations in parentheses; every move is a button.
  function renderMoves() {
    const list = $('#moveList', root);
    const white = ply => (ply - 1 + (tree.startsWithBlack ? 1 : 0)) % 2 === 0;
    const number = ply => tree.startMoveNumber + Math.floor((ply - 1 + (tree.startsWithBlack ? 1 : 0)) / 2);
    const token = (node, force) => {
      const label = white(node.ply) ? `<span class="num">${number(node.ply)}.</span>` : force ? `<span class="num">${number(node.ply)}…</span>` : '';
      return `${label}<button data-node="${node.id}" class="mv ${node === tree.current ? 'current' : ''} ${tree.isMain(node) ? '' : 'alt'}">${esc(node.san)}</button>`;
    };
    const emit = (parent, force) => {
      if (!parent.children.length) return '';
      const [main, ...alternatives] = parent.children;
      let html = token(main, force);
      for (const alt of alternatives) html += `<span class="variation">(${token(alt, true)}${emit(alt, false)})</span>`;
      return html + emit(main, alternatives.length > 0);
    };
    const html = emit(tree.root, tree.startsWithBlack);
    list.innerHTML = html ? `<div class="move-flow">${html}</div>` : '<div class="muted empty-moves">Play moves on the board, or import a game. Playing a different move makes a variation.</div>';
    list.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
    const onVariation = tree.current.parent && !tree.isMain(tree.current);
    $('#varTools', root).hidden = !tree.current.parent;
    $('#promoteVar', root).hidden = !onVariation;
  }

  function jump(action) {
    const before = tree.current;
    if (action === 'first') tree.toStart();
    else if (action === 'prev') tree.back();
    else if (action === 'next') tree.forward();
    else if (action === 'last') tree.toEnd();
    if (tree.current === before) return;
    if (tree.current.parent) play(soundForMove({ ...tree.current, flags: '', captured: undefined }, null));
    update(action === 'prev' || action === 'next');
  }

  function loadText(text) {
    text = text.trim();
    if (!text) return;
    try {
      const probe = new Chess();
      try {
        probe.loadPgn(text);
        if (!probe.history().length && !/\[FEN/.test(text)) throw new Error('empty');
      } catch {
        const fenGame = new Chess(text); // throws if not a valid FEN
        tree = new MoveTree(fenGame.fen());
        update();
        return;
      }
      const header = probe.getHeaders();
      const history = probe.history({ verbose: true });
      tree = MoveTree.fromMoves(header.FEN || START, history.map(m => ({ from: m.from, to: m.to, promotion: m.promotion })));
      tree.toEnd();
      update();
      toast(`Loaded ${history.length} moves`);
    } catch {
      toast('Could not read that as a PGN or FEN');
    }
  }

  const pgn = () => tree.toPgn({ Event: 'Analysis', Site: 'CHESS NEXT' });

  // ---------- events ----------
  root.addEventListener('click', async event => {
    const nodeButton = event.target.closest('[data-node]');
    if (nodeButton) {
      const node = tree.byId.get(Number(nodeButton.dataset.node));
      if (node) { tree.goto(node); play(soundForMove({ ...node, flags: '', captured: undefined }, null)); update(true); }
      return;
    }
    const line = event.target.closest('.engine-line');
    if (line) { const uci = line.dataset.uci; onUserMove({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return; }
    const action = event.target.closest('[data-act]')?.dataset.act;
    if (!action) return;
    if (['first', 'prev', 'next', 'last'].includes(action)) jump(action);
    else if (action === 'flip') { board.flip(); update(); }
    else if (action === 'reset') { tree = new MoveTree(START); update(); }
    else if (action === 'delete-from-here') { tree.remove(tree.current); update(); }
    else if (action === 'promote') { tree.promote(tree.path().find(node => !tree.isMain(node)) || tree.current); update(); }
    else if (action === 'copy-fen') toast((await copyText(position().fen())) ? 'FEN copied' : 'Copy failed');
    else if (action === 'copy-pgn') toast((await copyText(pgn())) ? 'PGN copied (with variations)' : 'Copy failed');
    else if (action === 'download') downloadFile('analysis.pgn', pgn(), 'application/x-chess-pgn');
    else if (action === 'editor') openEditor();
  });
  $('#importBtn', root).addEventListener('click', () => loadText($('#importText', root).value));
  $('#reviewBtn', root).addEventListener('click', () => {
    if (!tree.mainline().length) { toast('Add some moves first'); return; }
    sessionStorage.setItem('chess-next-review-pgn', tree.mainlinePgn());
    location.hash = '#review';
  });
  $('#engineToggle', root).addEventListener('change', event => {
    engineOn = event.target.checked;
    if (!engineOn) { engine.stop(); runId++; board.setEngineArrows([]); $('#engineLines', root).innerHTML = '<div class="muted">Engine off</div>'; } else update();
  });
  $('#lineCount', root).addEventListener('change', event => { lineCount = Number(event.target.value); if (engineOn) update(); });
  $('#depthSel', root).addEventListener('change', event => { depth = Number(event.target.value); if (engineOn) update(); });
  const onKey = event => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (event.key === 'ArrowLeft') { jump('prev'); event.preventDefault(); }
    else if (event.key === 'ArrowRight') { jump('next'); event.preventDefault(); }
    else if (event.key === 'ArrowUp') { jump('first'); event.preventDefault(); }
    else if (event.key === 'ArrowDown') { jump('last'); event.preventDefault(); }
    else if (event.key.toLowerCase() === 'f') { board.flip(); update(); }
  };
  document.addEventListener('keydown', onKey);

  // ---------- position editor ----------
  function openEditor() {
    editing = true;
    engine.stop();
    runId++;
    const pieces = new Map();
    const game = position();
    for (const row of game.board()) for (const piece of row) if (piece) pieces.set(piece.square, { color: piece.color, type: piece.type });
    let tool = { color: 'w', type: 'p' }, turn = game.turn();
    const castling = new Set(game.fen().split(' ')[2].replace('-', '').split(''));
    const host = $('#editor', root);
    host.hidden = false;
    host.innerHTML = `<div class="panel-title">Set up position</div>
      <div class="editor-grid"><div class="board-holder small"><div id="editBoard"></div></div>
      <div><div class="palette" id="palette"></div>
        <div class="controls"><button class="btn" id="edErase">⌫ Erase</button><button class="btn" id="edClear">Clear</button><button class="btn" id="edStart">Start position</button></div>
        <div class="setup-row"><label>Side to move</label><select id="edTurn"><option value="w">White</option><option value="b">Black</option></select></div>
        <div class="castle-row">${[['K', 'White O-O'], ['Q', 'White O-O-O'], ['k', 'Black O-O'], ['q', 'Black O-O-O']].map(([key, label]) => `<label><input type="checkbox" value="${key}" ${castling.has(key) ? 'checked' : ''}/> ${label}</label>`).join('')}</div>
        <div class="muted small" id="edStatus">Pick a piece, then click squares.</div>
        <div class="controls"><button class="btn btn-green" id="edDone">Use position</button><button class="btn" id="edCancel">Cancel</button></div></div></div>`;
    const editBoard = new Board($('#editBoard', host), { interactive: false });
    $('#edTurn', host).value = turn;
    const buildFen = () => {
      const rows = [];
      for (let rank = 8; rank >= 1; rank--) {
        let row = '', empty = 0;
        for (const file of 'abcdefgh') {
          const piece = pieces.get(file + rank);
          if (!piece) { empty++; continue; }
          if (empty) { row += empty; empty = 0; }
          row += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
        }
        rows.push(row + (empty || ''));
      }
      const rights = $$('.castle-row input:checked', host).map(input => input.value).join('') || '-';
      return `${rows.join('/')} ${$('#edTurn', host).value} ${rights} - 0 1`;
    };
    const redraw = () => editBoard.setPosition(new Chess(buildFen(), { skipValidation: true }));
    const palette = $('#palette', host);
    for (const color of ['w', 'b']) for (const type of 'kqrbnp') {
      const button = document.createElement('button');
      button.className = 'palette-piece';
      button.append(pieceElement({ color, type }));
      button.addEventListener('click', () => { tool = { color, type }; $$('.palette-piece', host).forEach(item => item.classList.toggle('selected', item === button)); });
      palette.append(button);
    }
    $('#edErase', host).addEventListener('click', () => { tool = null; $$('.palette-piece', host).forEach(item => item.classList.remove('selected')); });
    $('#edClear', host).addEventListener('click', () => { pieces.clear(); redraw(); });
    $('#edStart', host).addEventListener('click', () => { pieces.clear(); const s = new Chess(); for (const row of s.board()) for (const piece of row) if (piece) pieces.set(piece.square, { color: piece.color, type: piece.type }); $$('.castle-row input', host).forEach(input => (input.checked = true)); redraw(); });
    $('#editBoard', host).addEventListener('pointerdown', event => {
      const square = event.target.closest('.square')?.dataset.square;
      if (!square) return;
      if (tool) pieces.set(square, { ...tool }); else pieces.delete(square);
      redraw();
    });
    host.addEventListener('change', redraw);
    $('#edCancel', host).addEventListener('click', () => { editing = false; host.hidden = true; editBoard.destroy(); update(); });
    $('#edDone', host).addEventListener('click', () => {
      try {
        const fen = buildFen();
        new Chess(fen);
        tree = new MoveTree(fen); editing = false; host.hidden = true; editBoard.destroy(); update();
      } catch (error) { $('#edStatus', host).textContent = `Not valid yet: ${error.message}`; }
    });
    redraw();
    host.scrollIntoView({ behavior: 'smooth' });
  }

  // Preloaded from other pages (e.g. openings explorer or game history).
  const handoff = sessionStorage.getItem('chess-next-analysis-pgn');
  if (handoff) { sessionStorage.removeItem('chess-next-analysis-pgn'); loadText(handoff); } else update();

  return () => { alive = false; runId++; engine.stop(); board.destroy(); document.removeEventListener('keydown', onKey); };
}

export function pvToSan(fen, pv) {
  try {
    const game = new Chess(fen);
    let number = Number(fen.split(' ')[5] || 1);
    return pv.map((uci, index) => {
      const mover = game.turn();
      const prefix = mover === 'w' ? `${number}. ` : index === 0 ? `${number}… ` : '';
      const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (mover === 'b') number++;
      return prefix + move.san;
    }).join(' ');
  } catch { return pv.join(' '); }
}
