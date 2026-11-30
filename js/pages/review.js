// Game review: Stockfish evaluates every position, then each move gets a quality label
// (Brilliant … Blunder), per-side accuracy, an evaluation graph and key moments.
import { Chess } from '../../vendor/chess.js';
import { Board } from '../board.js';
import { getEngine, whiteCp, winPercent, formatScore } from '../engine.js';
import { isBook, detectOpening } from '../openings.js';
import { PIECE_VALUE } from '../game.js';
import { play, soundForMove } from '../sound.js';
import { readGames, settings } from '../store.js';
import { createEvalBar, evalGraph } from '../ui.js';
import { $, $$, esc, toast, modal } from '../util.js';
import { goPlay } from '../launch.js';

const CLASSES = {
  brilliant: { label: 'Brilliant', icon: '!!', color: '#26c2a3' },
  great: { label: 'Great', icon: '!', color: '#5c8bb0' },
  best: { label: 'Best', icon: '★', color: '#81b64c' },
  excellent: { label: 'Excellent', icon: '👍', color: '#81b64c' },
  good: { label: 'Good', icon: '✓', color: '#95b776' },
  book: { label: 'Book', icon: '📖', color: '#a88865' },
  inaccuracy: { label: 'Inaccuracy', icon: '?!', color: '#f7c631' },
  mistake: { label: 'Mistake', icon: '?', color: '#e58f2a' },
  blunder: { label: 'Blunder', icon: '??', color: '#ca3431' },
};
const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'blunder'];
const DEPTH = 14; // shallower searches miss forced mates and mislabel winning moves

const materialFor = (game, color) => game.board().flat().reduce((sum, piece) => sum + (piece && piece.color === color ? PIECE_VALUE[piece.type] : 0), 0);

/** Accuracy (0-100) of a single move from the win-percentage lost. */
export const moveAccuracy = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

/** Classify move `i` given evaluations of the positions before and after it. */
export function classify({ before, after, played, mover, ply, sanSoFar, sacrifice }) {
  const winBefore = mover === 'w' ? before.win : 100 - before.win;
  const winAfter = mover === 'w' ? after.win : 100 - after.win;
  const loss = Math.max(0, winBefore - winAfter);
  const isBest = before.best && played === before.best;
  if (ply <= 24 && isBook(sanSoFar)) return { cls: 'book', loss };
  if (isBest && sacrifice && winAfter >= 45 && winBefore < 92 && loss < 3) return { cls: 'brilliant', loss };
  if (isBest && before.secondWin != null) {
    const secondMover = mover === 'w' ? before.secondWin : 100 - before.secondWin;
    if (winBefore - secondMover >= 14 && winBefore < 96) return { cls: 'great', loss };
  }
  if (isBest || loss < 0.5) return { cls: 'best', loss };
  if (loss < 2.5) return { cls: 'excellent', loss };
  if (loss < 6) return { cls: 'good', loss };
  if (loss < 12) return { cls: 'inaccuracy', loss };
  if (loss < 22) return { cls: 'mistake', loss };
  return { cls: 'blunder', loss };
}

export function mount(root) {
  let alive = true, results = null, cursor = 0, cancelled = false, startFen = null, sanMoves = [], verbose = [];
  const engine = getEngine('review');

  root.innerHTML = `
    <div class="game-layout analysis">
      <section class="board-col">
        <div class="board-with-eval"><div id="evalBar"></div><div class="board-holder"><div id="board"></div></div></div>
        <div id="graphHost"></div>
      </section>
      <aside class="side-col card" id="panel"></aside>
    </div>`;
  const panel = $('#panel', root);
  const evalBar = createEvalBar($('#evalBar', root));
  const board = new Board($('#board', root), { interactive: false });
  board.setPosition(new Chess());
  let userColor = 'w';

  function showInput(message = '') {
    const games = readGames().slice(0, 12);
    panel.innerHTML = `
      <div class="panel-title">Game Review</div>
      <p class="muted">Paste a PGN or pick one of your saved games. Every move is checked by Stockfish.</p>
      <textarea id="pgnText" placeholder="[Event &quot;Casual game&quot;]&#10;1. e4 e5 2. Nf3 Nc6 …"></textarea>
      <div class="controls"><button class="btn btn-green" id="startReview">Review game</button><input type="file" id="pgnFile" accept=".pgn,.txt" hidden/><button class="btn" id="pickFile">Open file…</button></div>
      <div class="bad" id="reviewError">${esc(message)}</div>
      <div class="panel-subtitle">Recent games</div>
      <div class="game-picks">${games.length ? games.map(game => `<button class="game-pick" data-id="${game.id}"><span>${esc(game.white)} vs ${esc(game.black)}</span><span class="result">${esc(game.result)}</span></button>`).join('') : '<div class="muted">No saved games yet — finished games appear here.</div>'}</div>`;
    $('#startReview', panel).addEventListener('click', () => begin($('#pgnText', panel).value));
    $('#pickFile', panel).addEventListener('click', () => $('#pgnFile', panel).click());
    $('#pgnFile', panel).addEventListener('change', async event => { const file = event.target.files[0]; if (file) $('#pgnText', panel).value = await file.text(); });
    $$('.game-pick', panel).forEach(button => button.addEventListener('click', () => {
      const record = games.find(game => game.id === button.dataset.id);
      if (record) { userColor = record.userColor || 'w'; begin(record.pgn); }
    }));
  }

  async function begin(text) {
    text = (text || '').trim();
    if (!text) { showInput('Paste a PGN first.'); return; }
    const source = new Chess();
    try { source.loadPgn(text); } catch (error) { showInput(`Could not read that PGN: ${error.message}`); return; }
    verbose = source.history({ verbose: true });
    if (!verbose.length) { showInput('That game has no moves.'); return; }
    startFen = source.getHeaders().FEN || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    sanMoves = verbose.map(move => move.san);
    headers = source.getHeaders();
    results = null;
    cancelled = false;
    board.setOrientation(userColor);
    await analyzeAll();
  }
  let headers = {};

  async function analyzeAll() {
    const game = new Chess(startFen);
    const positions = [{ fen: game.fen(), game: game.isGameOver() }];
    const capped = verbose.slice(0, 120);
    for (const move of capped) { game.move(move.san); positions.push({ fen: game.fen() }); }
    const evals = [];
    panel.innerHTML = `<div class="panel-title">Reviewing…</div><div class="progress"><i id="bar"></i></div><div class="muted" id="progressText">Starting engine…</div><div class="controls"><button class="btn" id="cancelReview">Stop</button></div>`;
    $('#cancelReview', panel).addEventListener('click', () => { cancelled = true; engine.stop(); });
    try {
      for (let i = 0; i < positions.length && alive && !cancelled; i++) {
        const chess = new Chess(positions[i].fen);
        if (chess.isCheckmate()) { evals.push({ win: chess.turn() === 'w' ? 0 : 100, cp: chess.turn() === 'w' ? -10000 : 10000, best: null, secondWin: null, text: 'M0' }); }
        else if (chess.isGameOver()) { evals.push({ win: 50, cp: 0, best: null, secondWin: null, text: '0.0' }); }
        else {
          const result = await engine.analyze(positions[i].fen, { depth: DEPTH, multiPV: 2 });
          if (result.cancelled || !alive) { if (!alive) return; break; }
          const top = result.lines[0], second = result.lines[1];
          const cp = whiteCp(top, positions[i].fen);
          evals.push({ cp, win: winPercent(cp), best: result.bestmove, secondWin: second ? winPercent(whiteCp(second, positions[i].fen)) : null, text: formatScore(top, positions[i].fen), line: top });
        }
        const bar = $('#bar', panel);
        if (bar) { bar.style.width = `${((i + 1) / positions.length) * 100}%`; $('#progressText', panel).textContent = `Analyzed position ${i + 1} of ${positions.length}`; }
      }
    } catch (error) {
      showInput(`The engine could not finish: ${error.message}`);
      return;
    }
    if (!alive) return;
    if (evals.length < 2) { showInput('Review stopped before any moves were analyzed.'); return; }
    finalize(positions, evals);
  }

  function finalize(positions, evals) {
    const moves = [];
    const replay = new Chess(startFen);
    for (let i = 0; i < evals.length - 1; i++) {
      const move = verbose[i], before = replay.fen();
      const pieceValue = { n: 3, b: 3, r: 5, q: 9 };
      let heavy = 0;
      for (const row of replay.board()) for (const piece of row) if (piece && pieceValue[piece.type]) heavy += pieceValue[piece.type];
      const phase = i < 20 || isBook(sanMoves.slice(0, i + 1)) ? 'opening' : heavy <= 16 ? 'endgame' : 'middlegame';
      const materialBefore = materialFor(replay, move.color) - materialFor(replay, move.color === 'w' ? 'b' : 'w');
      replay.move(move.san);
      const uci = move.from + move.to + (move.promotion || '');
      // Sacrifice test: two plies later (after the reply), has the mover lost material relative to before?
      const probe = new Chess(startFen);
      for (let k = 0; k <= Math.min(i + 1, verbose.length - 1); k++) probe.move(verbose[k].san);
      const materialAfter = materialFor(probe, move.color) - materialFor(probe, move.color === 'w' ? 'b' : 'w');
      const sacrifice = materialBefore - materialAfter >= 2 && !move.captured ? true : materialBefore - materialAfter >= 3;
      const { cls, loss } = classify({ before: evals[i], after: evals[i + 1], played: uci, mover: move.color, ply: i + 1, sanSoFar: sanMoves.slice(0, i + 1), sacrifice });
      moves.push({ move, cls, loss, accuracy: moveAccuracy(loss), best: evals[i].best, evalAfter: evals[i + 1], fenBefore: before, phase });
    }
    const side = color => moves.filter(item => item.move.color === color);
    const accuracy = color => { const list = side(color); return list.length ? list.reduce((sum, item) => sum + item.accuracy, 0) / list.length : 0; };
    const counts = color => Object.fromEntries(ORDER.map(key => [key, side(color).filter(item => item.cls === key).length]));
    const phaseAccuracy = color => Object.fromEntries(['opening', 'middlegame', 'endgame'].map(phase => { const list = side(color).filter(item => item.phase === phase); return [phase, list.length ? list.reduce((sum, item) => sum + item.accuracy, 0) / list.length : null]; }));
    results = { positions, evals, moves, accuracy: { w: accuracy('w'), b: accuracy('b') }, phases: { w: phaseAccuracy('w'), b: phaseAccuracy('b') }, counts: { w: counts('w'), b: counts('b') } };
    cursor = moves.length;
    renderResults();
    goto(0);
    play('notify');
  }

  function renderResults() {
    const r = results;
    const opening = detectOpening(sanMoves);
    const keyMoments = r.moves.map((item, index) => ({ item, index })).filter(({ item }) => ['blunder', 'mistake', 'brilliant', 'great'].includes(item.cls)).slice(0, 14);
    panel.innerHTML = `
      <div class="panel-title">Game Review</div>
      <div class="review-players"><div><span class="dot w"></span>${esc(headers.White || 'White')}<strong>${r.accuracy.w.toFixed(1)}</strong><small>Accuracy</small></div><div><span class="dot b"></span>${esc(headers.Black || 'Black')}<strong>${r.accuracy.b.toFixed(1)}</strong><small>Accuracy</small></div></div>
      <div class="phase-table"><div></div><b>${esc(headers.White || 'White')}</b><b>${esc(headers.Black || 'Black')}</b>${['opening', 'middlegame', 'endgame'].map(phase => `<span>${phase[0].toUpperCase() + phase.slice(1)}</span><span>${r.phases.w[phase] == null ? '—' : r.phases.w[phase].toFixed(0)}</span><span>${r.phases.b[phase] == null ? '—' : r.phases.b[phase].toFixed(0)}</span>`).join('')}</div>
      ${opening ? `<div class="opening-line">${opening.eco} · ${esc(opening.name)}</div>` : ''}
      <div class="class-table">${ORDER.map(key => `<div class="class-row"><span class="class-icon" style="background:${CLASSES[key].color}">${CLASSES[key].icon}</span><span>${CLASSES[key].label}</span><b>${r.counts.w[key]}</b><b>${r.counts.b[key]}</b></div>`).join('')}</div>
      <div class="review-comment" id="comment"></div>
      <div class="move-list" id="moveList"></div>
      <div class="nav-controls"><button class="btn icon" data-act="first">⏮</button><button class="btn icon" data-act="prev">◀</button><button class="btn icon" data-act="next">▶</button><button class="btn icon" data-act="last">⏭</button></div>
      <div class="controls"><button class="btn" data-act="flip">⇅ Flip</button><button class="btn" data-act="key">⚑ Next key moment</button><button class="btn" data-act="analyze">Analysis board</button><button class="btn btn-green" data-act="retry">↻ Retry mistakes</button><button class="btn" data-act="play">Play from here</button><button class="btn" data-act="again">Review another</button></div>
      ${keyMoments.length ? `<div class="panel-subtitle">Key moments</div><div class="moments">${keyMoments.map(({ item, index }) => `<button class="moment" data-ply="${index + 1}"><span class="class-icon" style="background:${CLASSES[item.cls].color}">${CLASSES[item.cls].icon}</span>${Math.floor(index / 2) + 1}${item.move.color === 'w' ? '.' : '…'} ${esc(item.move.san)}<small>${CLASSES[item.cls].label}</small></button>`).join('')}</div>` : ''}`;
    const graph = evalGraph(r.evals.map(item => item.win), index => goto(index));
    const host = $('#graphHost', root);
    host.replaceChildren(graph);
    results.graph = graph;
    renderList();
    panel.onclick = event => {
      const ply = event.target.closest('[data-ply]');
      if (ply) { goto(Number(ply.dataset.ply)); return; }
      const action = event.target.closest('[data-act]')?.dataset.act;
      if (action === 'first') goto(0);
      else if (action === 'prev') goto(cursor - 1);
      else if (action === 'next') goto(cursor + 1);
      else if (action === 'last') goto(results.moves.length);
      else if (action === 'flip') board.flip();
      else if (action === 'key') nextKey();
      else if (action === 'analyze') { sessionStorage.setItem('chess-next-analysis-pgn', pgnText()); location.hash = '#analysis'; }
      else if (action === 'play') playFromHere();
      else if (action === 'retry') startRetry();
      else if (action === 'again') { host.replaceChildren(); results = null; showInput(); }
    };
  }

  // ---------- "learn from your mistakes": find the better move ----------
  function startRetry() {
    const colors = headers.White && headers.Black && userColor ? [userColor] : ['w', 'b'];
    const items = results.moves.filter(item => ['inaccuracy', 'mistake', 'blunder'].includes(item.cls) && item.best && colors.includes(item.move.color));
    if (!items.length) { toast('No mistakes to retry — nicely played!'); return; }
    let index = 0, solved = 0, tries = 0, finished = false;
    const saved = panel.innerHTML;
    const show = () => {
      const item = items[index], game = new Chess(item.fenBefore);
      tries = 0; finished = false;
      board.setOrientation(item.move.color);
      board.setPosition(game);
      board.setEngineArrows([]);
      board.setHints([]);
      board.options.onMove = attempt;
      board.setInteractive(true);
      evalBar.set(results.evals[results.moves.indexOf(item)].cp, results.evals[results.moves.indexOf(item)].text, board.orientation);
      panel.innerHTML = `<div class="panel-title">Retry mistakes <span class="tag">${index + 1} / ${items.length}</span></div>
        <p>You played <b>${esc(item.move.san)}</b> (${CLASSES[item.cls].label.toLowerCase()}). Find a better move for ${item.move.color === 'w' ? 'White' : 'Black'}.</p>
        <div class="status" id="retryStatus"></div>
        <div class="controls"><button class="btn" id="retryHint">💡 Hint</button><button class="btn" id="retryShow">Show answer</button><button class="btn btn-green" id="retryNext" disabled>${index === items.length - 1 ? 'Finish' : 'Next →'}</button><button class="btn" id="retryExit">Exit</button></div>`;
      $('#retryHint', panel).onclick = () => board.setHints([item.best.slice(0, 2)]);
      $('#retryShow', panel).onclick = () => reveal(false);
      $('#retryNext', panel).onclick = () => { index++; if (index >= items.length) done(); else show(); };
      $('#retryExit', panel).onclick = exit;
    };
    const attempt = ({ from, to, promotion }) => {
      const item = items[index];
      if (finished) return;
      const uci = from + to + (promotion || '');
      if (uci === item.best || (uci.slice(0, 4) === item.best.slice(0, 4) && !item.best[4])) { solved++; reveal(true); return; }
      tries++;
      play('illegal');
      board.setPosition(new Chess(item.fenBefore));
      $('#retryStatus', panel).innerHTML = `<span class="bad">Not the engine’s choice — try again${tries >= 2 ? ' or use the hint' : ''}.</span>`;
    };
    const reveal = correct => {
      const item = items[index], game = new Chess(item.fenBefore);
      const made = game.move({ from: item.best.slice(0, 2), to: item.best.slice(2, 4), promotion: item.best[4] });
      finished = true;
      board.setInteractive(false);
      board.setHints([]);
      board.setPosition(game, { lastMove: { from: made.from, to: made.to }, animate: true });
      play(correct ? 'win' : soundForMove(made, game));
      $('#retryStatus', panel).innerHTML = correct ? `<span class="good">✔ ${esc(made.san)} — that’s the best move.</span>` : `The best move was <b>${esc(made.san)}</b>.`;
      $('#retryNext', panel).disabled = false;
    };
    const exit = () => { board.options.onMove = undefined; board.setInteractive(false); renderResults(); goto(cursor); };
    const done = () => {
      board.setInteractive(false);
      panel.innerHTML = `<div class="result-card"><h3>Done!</h3><p>You found the better move in ${solved} of ${items.length} positions.</p><div class="result-actions"><button class="btn" id="retryAgain">Try again</button><button class="btn btn-green" id="retryBack">Back to review</button></div></div>`;
      $('#retryAgain', panel).onclick = startRetry;
      $('#retryBack', panel).onclick = exit;
    };
    void saved;
    show();
  }

  const pgnText = () => { const game = new Chess(startFen); for (const move of verbose) game.move(move.san); return game.pgn(); };

  function playFromHere() {
    const game = new Chess(startFen);
    for (let i = 0; i < cursor; i++) game.move(verbose[i].san);
    if (game.isGameOver()) { toast('That position is a finished game'); return; }
    goPlay({ mode: 'bot', fen: game.fen(), color: game.turn(), bot: 'sofia', tc: [0, 0] });
  }

  function renderList() {
    const list = $('#moveList', panel);
    let out = '';
    for (let i = 0; i < results.moves.length; i += 2) {
      const cell = index => {
        const item = results.moves[index];
        if (!item) return '<span></span>';
        const info = CLASSES[item.cls];
        const showIcon = !['best', 'excellent', 'good', 'book'].includes(item.cls) || item.cls === 'book';
        return `<button data-ply="${index + 1}" class="${cursor === index + 1 ? 'current' : ''}">${esc(item.move.san)}${showIcon ? `<i class="mini-icon" style="background:${info.color}">${info.icon}</i>` : ''}</button>`;
      };
      out += `<div class="move-row"><span class="num">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}</div>`;
    }
    list.innerHTML = out;
    list.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
  }

  function nextKey() {
    const interesting = results.moves.map((item, index) => ({ item, index })).filter(({ item }) => ['blunder', 'mistake', 'brilliant', 'great'].includes(item.cls));
    const next = interesting.find(({ index }) => index + 1 > cursor) || interesting[0];
    if (next) goto(next.index + 1); else toast('No key moments in this game');
  }

  function goto(ply) {
    if (!results) return;
    ply = Math.max(0, Math.min(results.moves.length, ply));
    const step = Math.abs(ply - cursor) === 1;
    cursor = ply;
    const game = new Chess(startFen);
    for (let i = 0; i < ply; i++) game.move(verbose[i].san);
    const item = results.moves[ply - 1];
    board.setPosition(game, { lastMove: item ? { from: item.move.from, to: item.move.to } : null, animate: step });
    if (item) play(soundForMove(item.move, game));
    const evaluation = results.evals[ply];
    evalBar.set(evaluation.cp, evaluation.text, board.orientation);
    results.graph?.setCursor(ply);
    // Best-move arrow shows what you should have played instead of a non-best move.
    const arrows = [];
    if (item && settings.bestMoveArrows && item.best && !['best', 'great', 'brilliant', 'book'].includes(item.cls)) arrows.push({ from: item.best.slice(0, 2), to: item.best.slice(2, 4), color: 3, opacity: 0.85 });
    board.setEngineArrows(arrows);
    const comment = $('#comment', panel);
    if (comment) comment.innerHTML = describe(item, ply);
    renderList();
  }

  function describe(item, ply) {
    if (!item) return '<span class="muted">Start of the game. Use ← → to step through.</span>';
    const info = CLASSES[item.cls], number = `${Math.floor((ply - 1) / 2) + 1}${item.move.color === 'w' ? '.' : '…'}`;
    let text = `<span class="class-icon" style="background:${info.color}">${info.icon}</span><b>${number} ${esc(item.move.san)}</b> is ${/^[aeiou]/i.test(info.label) ? 'an' : 'a'} ${info.label.toLowerCase()} <span class="muted">(${item.evalAfter.text})</span>`;
    if (['inaccuracy', 'mistake', 'blunder'].includes(item.cls) && item.best) {
      let bestSan = item.best;
      try { const g = new Chess(item.fenBefore); bestSan = g.move({ from: item.best.slice(0, 2), to: item.best.slice(2, 4), promotion: item.best[4] }).san; } catch { /* keep uci */ }
      text += `<div class="best-was">Best was <b>${esc(bestSan)}</b></div>`;
    }
    const note = commentary(item);
    if (note) text += `<div class="best-was">${esc(note)}</div>`;
    return text;
  }

  /** A plain-English sentence about the move, built from the engine's numbers (not a language model). */
  function commentary(item) {
    const mover = item.move.color, text = item.evalAfter.text || '';
    const matedBy = /^-M[1-9]/.test(text) ? 'b' : /^M[1-9]/.test(text) ? 'w' : null;
    const allowsMate = matedBy && matedBy !== mover;
    const lines = [];
    if (item.cls === 'brilliant') lines.push('A brilliant sacrifice: you give up material but keep or increase your advantage.');
    else if (item.cls === 'great') lines.push('Almost every other move here is clearly worse, and you found this one.');
    else if (item.cls === 'book') lines.push('A standard opening move.');
    else if (['inaccuracy', 'mistake', 'blunder'].includes(item.cls)) {
      lines.push(`This gives away about ${Math.max(1, Math.round(item.loss))}% of your winning chances.`);
      if (allowsMate) lines.push('It allows a forced checkmate.');
      if (item.best) {
        try {
          const made = new Chess(item.fenBefore).move({ from: item.best.slice(0, 2), to: item.best.slice(2, 4), promotion: item.best[4] });
          if (made.san.includes('#')) lines.push('There was a checkmate available.');
          else if (made.captured) lines.push('The better move wins material.');
          else if (made.san.includes('+')) lines.push('The better move starts with a check.');
        } catch { /* ignore */ }
      }
      if (item.move.captured && item.cls === 'blunder') lines.push('Capturing was not worth it here: check what the opponent can do next.');
    } else if (item.cls === 'best') lines.push('The engine’s first choice.');
    return lines.join(' ');
  }

  const onKey = event => {
    if (!results || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (event.key === 'ArrowLeft') { goto(cursor - 1); event.preventDefault(); }
    else if (event.key === 'ArrowRight') { goto(cursor + 1); event.preventDefault(); }
    else if (event.key === 'ArrowUp') { goto(0); event.preventDefault(); }
    else if (event.key === 'ArrowDown') { goto(results.moves.length); event.preventDefault(); }
  };
  document.addEventListener('keydown', onKey);

  const handoff = sessionStorage.getItem('chess-next-review-pgn');
  if (handoff) {
    sessionStorage.removeItem('chess-next-review-pgn');
    userColor = sessionStorage.getItem('chess-next-review-color') || 'w';
    begin(handoff);
  } else showInput();

  return () => { alive = false; engine.stop(); board.destroy(); document.removeEventListener('keydown', onKey); };
}
