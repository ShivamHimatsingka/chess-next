// Openings Academy: a catalogue of detailed openings and gambits, each with an overview, an annotated main line,
// variations, traps, an interactive drill and a quiz. Content lives in js/academy-data.js.
import { Chess } from '../../vendor/chess.js';
import { Board } from '../board.js';
import { ACADEMY, academyById, parseLine } from '../academy-data.js';
import { play, soundForMove } from '../sound.js';
import { storage } from '../store.js';
import { $, $$, esc, sleep, toast } from '../util.js';
import { goPlay } from '../launch.js';

const readProgress = () => storage.get('academy-progress', {});
function mark(id, patch) {
  const all = readProgress();
  all[id] = { ...(all[id] || {}), ...patch };
  storage.set('academy-progress', all);
  window.dispatchEvent(new Event('chess-next-progress'));
}

export function mount(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const entry = academyById(params.get('o'));
  return entry ? mountEntry(root, entry, params.get('tab') || 'overview') : mountCatalog(root);
}

// ---------- catalogue ----------
function mountCatalog(root) {
  let kind = storage.get('academy-kind', 'all'), side = 'all', level = 'all', query = '';
  const progress = readProgress();
  const levels = ['all', ...new Set(ACADEMY.map(e => e.level))];

  function render() {
    const list = ACADEMY.filter(e => (kind === 'all' || e.kind === kind) && (side === 'all' || e.side === side) && (level === 'all' || e.level === level)
      && `${e.name} ${e.eco} ${e.start} ${e.summary}`.toLowerCase().includes(query));
    root.innerHTML = `
      <div class="page-head"><h1>Openings Academy</h1><p class="muted">${ACADEMY.filter(e => e.kind === 'opening').length} openings and ${ACADEMY.filter(e => e.kind === 'gambit').length} gambits. Each has ideas and plans for both sides, an annotated main line, variations, traps, a drill and a quiz. Every line was checked for legality and against Stockfish.</p></div>
      <div class="toolbar"><div class="seg" id="kindSeg">${[['all', 'All'], ['opening', 'Openings'], ['gambit', 'Gambits']].map(([key, label]) => `<button class="${kind === key ? 'selected' : ''}" data-kind="${key}">${label}</button>`).join('')}</div>
        <div class="seg" id="sideSeg">${[['all', 'Any side'], ['white', 'As White'], ['black', 'As Black']].map(([key, label]) => `<button class="${side === key ? 'selected' : ''}" data-side="${key}">${label}</button>`).join('')}</div>
        <select id="levelSel">${levels.map(l => `<option value="${l}" ${level === l ? 'selected' : ''}>${l === 'all' ? 'Any level' : l}</option>`).join('')}</select>
        <input type="search" id="q" placeholder="Search (e.g. Sicilian, f7, C50)" value="${esc(query)}"/></div>
      <div class="cards academy-cards">${list.map(e => {
        const p = progress[e.id] || {};
        return `<a class="card academy-card" href="#academy?o=${e.id}"><div class="academy-top"><span class="tag ${e.kind}">${e.kind === 'gambit' ? 'GAMBIT' : 'OPENING'}</span><span class="tag">${e.side === 'white' ? '♔ White' : '♚ Black'}</span><small class="muted">${esc(e.eco)}</small></div>
          <h3>${esc(e.name)}</h3><div class="moves-inline small">${esc(e.start)}</div><p class="muted">${esc(e.summary.split('. ')[0])}.</p>
          <div class="academy-foot"><span class="muted small">${esc(e.level)} · ${e.variations.length} variations${e.traps.length ? ` · ${e.traps.length} trap${e.traps.length > 1 ? 's' : ''}` : ''}</span>${p.studied ? '<span class="good small">✔ studied</span>' : ''}${p.drills ? `<span class="small muted">drilled ${p.drills}×</span>` : ''}${p.quiz != null ? `<span class="small muted">quiz ${p.quiz}%</span>` : ''}</div></a>`;
      }).join('') || '<p class="muted">Nothing matches those filters.</p>'}</div>`;
    $('#kindSeg', root).onclick = event => { const b = event.target.closest('[data-kind]'); if (b) { kind = b.dataset.kind; storage.set('academy-kind', kind); render(); } };
    $('#sideSeg', root).onclick = event => { const b = event.target.closest('[data-side]'); if (b) { side = b.dataset.side; render(); } };
    $('#levelSel', root).onchange = event => { level = event.target.value; render(); };
    const input = $('#q', root);
    input.oninput = event => { query = event.target.value.trim().toLowerCase(); const pos = event.target.selectionStart; render(); const next = $('#q', root); next.focus(); next.setSelectionRange(pos, pos); };
  }
  render();
  return () => {};
}

// ---------- one opening ----------
function mountEntry(root, entry, initialTab) {
  const TABS = [['overview', 'Overview'], ['main', 'Main line'], ['variations', 'Variations'], ...(entry.traps.length ? [['traps', 'Traps']] : []), ['drill', 'Drill'], ['quiz', 'Quiz']];
  let tab = TABS.some(([key]) => key === initialTab) ? initialTab : 'overview', board = null, alive = true;
  let line = { name: 'Main line', moves: parseLine(entry.main.line), comment: '', notes: new Map(entry.main.notes) }, ply = 0;
  let drill = null, quizState = null, autoplay = null;

  root.innerHTML = `
    <div class="page-head"><a class="btn small" href="#academy">← Academy</a><h1>${esc(entry.name)}</h1><span class="tag ${entry.kind}">${entry.kind === 'gambit' ? 'GAMBIT' : 'OPENING'}</span><span class="tag">${entry.side === 'white' ? '♔ for White' : '♚ for Black'}</span><span class="tag">${esc(entry.eco)}</span><span class="tag">${esc(entry.level)}</span></div>
    <div class="game-layout"><section class="board-col"><div class="board-holder"><div id="board"></div></div>
      <div class="nav-controls wide" id="boardNav"><button class="btn icon" data-nav="first">⏮</button><button class="btn icon" data-nav="prev">◀</button><button class="btn icon" id="playBtn" data-nav="auto" title="Play line">▶▶</button><button class="btn icon" data-nav="next">▶</button><button class="btn icon" data-nav="last">⏭</button></div>
      <div class="line-info card" id="lineInfo"></div></section>
      <aside class="side-col card" id="panel"><div class="tabs" id="tabs">${TABS.map(([key, label]) => `<button class="${tab === key ? 'selected' : ''}" data-tab="${key}">${label}</button>`).join('')}</div><div id="tabBody"></div></aside></div>`;
  board = new Board($('#board', root), { interactive: false, orientation: entry.side === 'black' ? 'b' : 'w', onMove: move => onDrillMove(move) });

  // ----- study board -----
  const gameAt = n => { const g = new Chess(); for (let i = 0; i < n; i++) g.move(line.moves[i]); return g; };
  function showPly(next, animate = false, sound = true) {
    ply = Math.max(0, Math.min(line.moves.length, next));
    const game = gameAt(ply), last = game.history({ verbose: true }).at(-1);
    board.setPosition(game, { lastMove: last ? { from: last.from, to: last.to } : null, animate });
    if (sound && last) play(soundForMove(last, game));
    renderLineInfo();
  }
  function renderLineInfo() {
    const moves = line.moves;
    let html = '';
    for (let i = 0; i < moves.length; i++) html += `${i % 2 === 0 ? `<span class="num">${i / 2 + 1}.</span>` : ''}<button data-ply="${i + 1}" class="mv ${i + 1 === ply ? 'current' : ''}">${esc(moves[i])}</button>`;
    // Show the nearest note at or before the current ply.
    let note = '';
    for (let p = ply; p >= 1 && !note; p--) if (line.notes.has(p)) note = line.notes.get(p);
    $('#lineInfo', root).innerHTML = `<div class="line-title"><b>${esc(line.name)}</b></div><div class="move-flow">${html}</div>${note ? `<p class="note">💡 ${esc(note)}</p>` : ''}${line.comment ? `<p class="muted">${esc(line.comment)}</p>` : ''}
      <div class="controls"><button class="btn small" id="analyzeBtn">🔬 Analyze here</button><button class="btn small btn-green" id="practiceBtn">Play on vs computer</button></div>`;
    $('#analyzeBtn', root).onclick = () => { const g = gameAt(ply); sessionStorage.setItem('chess-next-analysis-pgn', g.pgn() || g.fen()); location.hash = '#analysis'; };
    $('#practiceBtn', root).onclick = () => { const g = gameAt(ply); if (g.isGameOver()) { toast('That position is a finished game'); return; } goPlay({ mode: 'bot', fen: g.fen(), color: g.turn(), bot: 'sofia', tc: [0, 0] }); };
  }
  function loadLine(next, startAt = 0) {
    stopAuto();
    line = { notes: new Map(), comment: '', ...next, moves: next.moves || parseLine(next.line) };
    showPly(startAt, false, false);
  }
  function stopAuto() { clearInterval(autoplay); autoplay = null; const b = $('#playBtn', root); if (b) b.textContent = '▶▶'; }
  function toggleAuto() {
    if (autoplay) { stopAuto(); return; }
    if (ply >= line.moves.length) showPly(0, false, false);
    $('#playBtn', root).textContent = '⏸';
    autoplay = setInterval(() => { if (ply >= line.moves.length) { stopAuto(); return; } showPly(ply + 1, true); }, 1100);
  }

  $('#boardNav', root).onclick = event => {
    const action = event.target.closest('[data-nav]')?.dataset.nav;
    if (!action || drill) return;
    if (action === 'auto') toggleAuto(); else { stopAuto(); showPly(action === 'first' ? 0 : action === 'last' ? line.moves.length : ply + (action === 'next' ? 1 : -1), action === 'next' || action === 'prev'); }
  };
  $('#lineInfo', root).onclick = event => { const b = event.target.closest('[data-ply]'); if (b && !drill) { stopAuto(); showPly(Number(b.dataset.ply)); } };
  const onKey = event => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || drill) return;
    if (event.key === 'ArrowLeft') { stopAuto(); showPly(ply - 1, true); event.preventDefault(); }
    else if (event.key === 'ArrowRight') { stopAuto(); showPly(ply + 1, true); event.preventDefault(); }
  };
  document.addEventListener('keydown', onKey);

  // ----- tabs -----
  function renderTab() {
    stopAuto();
    drill = null;
    board.setInteractive(false);
    board.setHints([]);
    $('#tabBody', root).onclick = null; // each tab installs its own click handler
    $$('#tabs button', root).forEach(b => b.classList.toggle('selected', b.dataset.tab === tab));
    const body = $('#tabBody', root);
    ({ overview: renderOverview, main: renderMain, variations: renderVariations, traps: renderTraps, drill: renderDrill, quiz: renderQuiz })[tab](body);
  }
  $('#tabs', root).onclick = event => { const b = event.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; renderTab(); } };

  const list = items => `<ul class="bullets">${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`;

  function renderOverview(body) {
    mark(entry.id, { studied: true });
    loadLine({ name: 'Defining position', moves: parseLine(entry.start), notes: new Map(), comment: '' }, parseLine(entry.start).length);
    body.innerHTML = `<p class="lead">${esc(entry.summary)}</p>
      ${entry.compensation ? `<div class="callout"><b>What you get for the pawn:</b> ${esc(entry.compensation)}</div>` : ''}
      <h3>Key ideas</h3>${list(entry.ideas)}
      <div class="plans"><div><h4>♔ White’s plans</h4>${list(entry.plans.white)}</div><div><h4>♚ Black’s plans</h4>${list(entry.plans.black)}</div></div>
      ${entry.accept ? `<h3>If you face it</h3><h4>Accepting</h4>${list(entry.accept)}<h4>Declining</h4>${list(entry.decline)}` : ''}
      <div class="proscons"><div><h4 class="good">Pros</h4>${list(entry.pros)}</div><div><h4 class="bad">Cons</h4>${list(entry.cons)}</div></div>
      <h3>Typical mistakes</h3>${list(entry.mistakes)}`;
  }

  function renderMain(body) {
    loadLine({ name: 'Main line', moves: parseLine(entry.main.line), notes: new Map(entry.main.notes), comment: '' }, 0);
    body.innerHTML = `<p class="muted">Step through the main line with the arrows (← →) or press ▶▶ to auto-play. Notes appear below the board at key moves.</p>
      <ol class="notes">${entry.main.notes.map(([p, text]) => `<li><button class="link-btn" data-goto="${p}">${Math.ceil(p / 2)}${p % 2 ? '.' : '…'} ${esc(parseLine(entry.main.line)[p - 1])}</button> ${esc(text)}</li>`).join('')}</ol>`;
    body.onclick = event => { const b = event.target.closest('[data-goto]'); if (b) { stopAuto(); showPly(Number(b.dataset.goto)); } };
    showPly(0, false, false);
  }

  function renderVariations(body) {
    body.innerHTML = `<p class="muted">Click a variation to load it on the board.</p><div class="var-list">${entry.variations.map((v, i) => `<button class="var-card" data-var="${i}"><b>${esc(v.name)}</b><span class="muted">${esc(v.comment)}</span></button>`).join('')}</div>`;
    body.onclick = event => {
      const b = event.target.closest('[data-var]');
      if (!b) return;
      $$('.var-card', body).forEach(card => card.classList.toggle('selected', card === b));
      const v = entry.variations[Number(b.dataset.var)];
      loadLine({ name: v.name, line: v.line, comment: v.comment }, parseLine(v.line).length);
    };
    body.querySelector('.var-card')?.click();
  }

  function renderTraps(body) {
    body.innerHTML = `<p class="muted">Traps are natural-looking moves that lose by force. Each one below was checked with Stockfish.</p><div class="var-list">${entry.traps.map((t, i) => `<button class="var-card" data-trap="${i}"><b>${esc(t.name)}</b><span class="tag">${t.victim === 'white' ? 'White falls for it' : 'Black falls for it'}</span><span class="muted">${esc(t.comment)}</span></button>`).join('')}</div>`;
    body.onclick = event => {
      const b = event.target.closest('[data-trap]');
      if (!b) return;
      $$('.var-card', body).forEach(card => card.classList.toggle('selected', card === b));
      const t = entry.traps[Number(b.dataset.trap)];
      board.setOrientation(t.victim === 'white' ? 'b' : 'w');
      loadLine({ name: t.name, line: t.line, comment: t.comment }, 0);
    };
    body.querySelector('.var-card')?.click();
  }

  // ----- drill -----
  function renderDrill(body) {
    const options = [{ name: 'Main line', line: entry.main.line }, ...entry.variations.map(v => ({ name: v.name, line: v.line }))];
    body.innerHTML = `<p class="muted">Play your side of the line from memory. The opponent answers automatically. Choose the line and your colour.</p>
      <label class="setup-row"><span class="small muted">LINE</span><select id="drillLine">${options.map((o, i) => `<option value="${i}">${esc(o.name)}</option>`).join('')}</select></label>
      <label class="setup-row"><span class="small muted">YOU PLAY</span><select id="drillSide"><option value="${entry.side}">${entry.side === 'white' ? 'White' : 'Black'} (recommended)</option><option value="${entry.side === 'white' ? 'black' : 'white'}">${entry.side === 'white' ? 'Black' : 'White'}</option></select></label>
      <div class="controls"><button class="btn btn-green btn-xl" id="startDrill">Start drill</button></div>
      <div class="status" id="drillStatus"></div><div class="controls"><button class="btn" id="drillHint" hidden>💡 Hint</button><button class="btn" id="drillShow" hidden>Show move</button></div>`;
    $('#startDrill', body).onclick = () => {
      const chosen = options[Number($('#drillLine', body).value)], side = $('#drillSide', body).value === 'white' ? 'w' : 'b';
      startDrill(chosen, side, body);
    };
    $('#drillHint', body).onclick = () => { if (drill) { const move = drill.game.moves({ verbose: true }).find(m => m.san === drill.moves[drill.pos]); if (move) board.setHints([move.from]); } };
    $('#drillShow', body).onclick = () => { if (drill) { setStatus('The move is <b>' + esc(drill.moves[drill.pos]) + '</b>.'); drill.mistakes++; applyUserMove(drill.moves[drill.pos]); } };
    showPly(0, false, false);
  }
  const setStatus = html => { const el = $('#drillStatus', root); if (el) el.innerHTML = html; };

  async function startDrill(chosen, side, body) {
    stopAuto();
    drill = { moves: parseLine(chosen.line), side, game: new Chess(), pos: 0, mistakes: 0, name: chosen.name, token: Math.random() };
    line = { name: `Drill: ${chosen.name}`, moves: drill.moves, notes: new Map(), comment: '' };
    board.setOrientation(side);
    board.setPosition(drill.game);
    board.setHints([]);
    $('#drillHint', body).hidden = false;
    $('#drillShow', body).hidden = false;
    $('#lineInfo', root).innerHTML = `<div class="line-title"><b>Drill: ${esc(chosen.name)}</b></div><p class="muted">Play the moves of your side. Click a piece, then a square.</p>`;
    await opponentMoves();
  }

  async function opponentMoves() {
    const token = drill?.token;
    while (drill && drill.token === token && drill.pos < drill.moves.length && drill.game.turn() !== drill.side) {
      await sleep(550);
      if (!drill || drill.token !== token || !alive) return;
      const move = drill.game.move(drill.moves[drill.pos++]);
      board.setPosition(drill.game, { lastMove: { from: move.from, to: move.to }, animate: true });
      play(soundForMove(move, drill.game));
    }
    if (!drill || drill.token !== token) return;
    if (drill.pos >= drill.moves.length) { finishDrill(); return; }
    board.setInteractive(true);
    setStatus(`<span class="muted">Your move (${drill.game.turn() === 'w' ? 'White' : 'Black'}) — move ${Math.floor(drill.pos / 2) + 1}.</span>`);
  }

  function onDrillMove({ from, to, promotion }) {
    if (!drill) return;
    const trial = new Chess(drill.game.fen()), made = trial.move({ from, to, promotion });
    if (made.san === drill.moves[drill.pos]) applyUserMove(made.san);
    else { drill.mistakes++; play('illegal'); board.setPosition(drill.game); setStatus('<span class="bad">That is not the move in this line.</span> Try again, or use the hint.'); }
  }

  function applyUserMove(san) {
    const move = drill.game.move(san);
    drill.pos++;
    board.setInteractive(false);
    board.setHints([]);
    board.setPosition(drill.game, { lastMove: { from: move.from, to: move.to }, animate: true });
    play(soundForMove(move, drill.game));
    if (drill.pos >= drill.moves.length) finishDrill(); else opponentMoves();
  }

  function finishDrill() {
    board.setInteractive(false);
    const clean = drill.mistakes === 0, all = readProgress()[entry.id] || {};
    mark(entry.id, { studied: true, drills: (all.drills || 0) + 1 });
    play('win');
    setStatus(`<span class="good big">🎉 Line complete!</span> ${clean ? 'No mistakes — perfect recall.' : `${drill.mistakes} mistake${drill.mistakes > 1 ? 's' : ''} or hints. Run it again to nail it.`}`);
    drill = null;
  }

  // ----- quiz -----
  function renderQuiz(body) {
    quizState = { i: 0, correct: 0, answered: false };
    showPly(parseLine(entry.start).length, false, false);
    const draw = () => {
      if (quizState.i >= entry.quiz.length) {
        const percent = Math.round((quizState.correct / entry.quiz.length) * 100);
        mark(entry.id, { studied: true, quiz: Math.max(percent, readProgress()[entry.id]?.quiz ?? 0) });
        body.innerHTML = `<div class="result-card"><h3>${percent === 100 ? '🏆 Perfect!' : 'Quiz complete'}</h3><p>You answered ${quizState.correct} of ${entry.quiz.length} correctly (${percent}%).</p><div class="result-actions"><button class="btn" id="again">Try again</button><button class="btn btn-green" id="drillNow">Drill the line</button></div></div>`;
        $('#again', body).onclick = () => renderQuiz(body);
        $('#drillNow', body).onclick = () => { tab = 'drill'; renderTab(); };
        return;
      }
      const q = entry.quiz[quizState.i];
      quizState.answered = false;
      body.innerHTML = `<div class="quiz"><small class="muted">Question ${quizState.i + 1} of ${entry.quiz.length}</small><h3>${esc(q.q)}</h3>${q.options.map((option, i) => `<button class="option" data-i="${i}">${esc(option)}</button>`).join('')}<div class="status" id="quizStatus"></div><div class="controls"><button class="btn btn-green" id="nextQ" hidden>${quizState.i === entry.quiz.length - 1 ? 'Finish' : 'Next →'}</button></div></div>`;
      $$('.option', body).forEach(button => button.addEventListener('click', () => {
        if (quizState.answered) return;
        const choice = Number(button.dataset.i);
        if (choice === q.answer) { quizState.answered = true; quizState.correct += quizState.firstTry === false ? 0 : 1; button.classList.add('correct'); play('win'); $('#quizStatus', body).innerHTML = `<span class="good">✔ Correct.</span> <span class="why">${esc(q.why)}</span>`; $('#nextQ', body).hidden = false; quizState.firstTry = true; }
        else { button.classList.add('wrong'); button.disabled = true; play('illegal'); quizState.firstTry = false; $('#quizStatus', body).innerHTML = '<span class="bad">Not quite — try another answer.</span>'; }
      }));
      $('#nextQ', body).onclick = () => { quizState.i++; quizState.firstTry = undefined; draw(); };
    };
    draw();
  }

  renderTab();
  return () => { alive = false; stopAuto(); drill = null; board.destroy(); document.removeEventListener('keydown', onKey); };
}
