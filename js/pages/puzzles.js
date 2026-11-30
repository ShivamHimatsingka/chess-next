// Puzzles: Lichess daily puzzle, endless practice, and a timed Puzzle Rush.
// Puzzles come from the public Lichess API (CC0) with an offline fallback set.
import { Chess } from '../../vendor/chess.js';
import { Board } from '../board.js';
import { OFFLINE_PUZZLES } from '../puzzle-data.js';
import { play, soundForMove } from '../sound.js';
import { storage, getRatings, applyRatingResult } from '../store.js';
import { $, esc, formatClock, toast, sleep } from '../util.js';

const API = 'https://lichess.org/api/puzzle';

// Lichess "angles": puzzle themes you can practise.
const THEMES = [['mix', 'Mixed'], ['mateIn1', 'Mate in 1'], ['mateIn2', 'Mate in 2'], ['mateIn3', 'Mate in 3'], ['fork', 'Fork'], ['pin', 'Pin'], ['skewer', 'Skewer'], ['discoveredAttack', 'Discovered attack'], ['backRankMate', 'Back-rank mate'], ['smotheredMate', 'Smothered mate'], ['hangingPiece', 'Hanging piece'], ['trappedPiece', 'Trapped piece'], ['deflection', 'Deflection'], ['sacrifice', 'Sacrifice'], ['quietMove', 'Quiet move'], ['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame'], ['crushing', 'Crushing'], ['short', 'Short'], ['long', 'Long']];

/** Convert a Lichess puzzle payload to {id, fen, solution, rating, themes}. */
function fromLichess(data) {
  const game = new Chess();
  game.loadPgn(data.game.pgn);
  return { id: data.puzzle.id, fen: game.fen(), solution: data.puzzle.solution, rating: data.puzzle.rating, themes: data.puzzle.themes || [], online: true };
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Lichess returned ${response.status}`);
  return response.json();
}

const solvedSet = () => new Set(storage.get('solved-puzzles', []));
function markSolved(id) {
  const solved = solvedSet();
  solved.add(id);
  storage.set('solved-puzzles', [...solved]);
  window.dispatchEvent(new Event('chess-next-progress'));
}

export function mount(root) {
  let mode = storage.get('puzzle-mode', 'practice'), theme = storage.get('puzzle-theme', 'mix');
  let puzzle = null, game = null, cursor = 0, board = null, locked = false, failed = false, hintUsed = false;
  let queue = [], token = 0, rush = null, rushTimer = null, alive = true;

  root.innerHTML = `
    <div class="game-layout">
      <section class="board-col">
        <div class="board-holder"><div id="board"></div></div>
      </section>
      <aside class="side-col card" id="panel"></aside>
    </div>`;
  const panel = $('#panel', root);
  board = new Board($('#board', root), { onMove: move => onMove(move), canMove: piece => !locked && piece.color === game?.turn() });
  board.setPosition(new Chess());

  const header = () => `
    <div class="panel-title">Puzzles</div>
    <div class="tabs" id="modeTabs">${[['practice', 'Practice'], ['daily', 'Daily'], ['rush', 'Rush']].map(([key, label]) => `<button class="${mode === key ? 'selected' : ''}" data-mode="${key}">${label}</button>`).join('')}</div>`;

  function render(statusHtml = '', controls = '') {
    const rating = getRatings().puzzles.value;
    const rushInfo = rush ? `<div class="rush-bar"><span class="rush-time" id="rushTime">${rush.mode === 'survival' ? '∞' : formatClock(rush.left)}</span><span>Score <b>${rush.score}</b></span><span class="strikes">${'✖'.repeat(rush.strikes)}${'◇'.repeat(3 - rush.strikes)}</span></div>` : '';
    panel.innerHTML = `${header()}
      <div class="puzzle-meta"><div><small>Your puzzle rating</small><strong>${rating}</strong></div><div><small>Puzzle rating</small><strong>${puzzle ? puzzle.rating : '—'}</strong></div><div><small>Solved</small><strong>${solvedSet().size}</strong></div></div>
      ${rushInfo}
      ${mode === 'practice' ? `<label class="setup-row"><span class="small muted">THEME</span><select id="themeSel">${THEMES.map(([value, label]) => `<option value="${value}" ${value === theme ? 'selected' : ''}>${label}</option>`).join('')}</select></label>` : ''}
      <div class="puzzle-status" role="status">${statusHtml}</div>
      <div class="controls">${controls}</div>
      ${puzzle ? `<div class="muted small">${puzzle.themes.slice(0, 3).map(theme => `<span class="tag">${esc(theme)}</span>`).join(' ')}${puzzle.online ? ` · <a href="https://lichess.org/training/${encodeURIComponent(puzzle.id)}" target="_blank" rel="noopener noreferrer">Source ↗</a>` : ''}</div>` : ''}
      <p class="muted small">Puzzles: Lichess open database (CC0). Offline? A built-in set is used.</p>`;
    $('#themeSel', panel)?.addEventListener('change', event => { theme = event.target.value; storage.set('puzzle-theme', theme); queue = []; load(); });
    $('#modeTabs', panel).onclick = event => { const button = event.target.closest('[data-mode]'); if (button) switchMode(button.dataset.mode); };
  }

  function switchMode(next) {
    mode = next;
    storage.set('puzzle-mode', mode);
    clearInterval(rushTimer);
    rush = null;
    queue = [];
    if (mode === 'rush') startRushIntro();
    else load();
  }

  // ---------- loading ----------
  async function nextPuzzle() {
    if (mode === 'daily') {
      try { return fromLichess(await fetchJson(`${API}/daily`)); } catch { return pickOffline(); }
    }
    if (!queue.length) {
      try { queue = (await fetchJson(`${API}/batch/${encodeURIComponent(mode === 'practice' ? theme : 'mix')}?nb=15`)).puzzles.map(fromLichess); } catch { queue = []; }
    }
    return queue.shift() || pickOffline();
  }

  function pickOffline() {
    const solved = solvedSet(), themed = mode === 'practice' && theme !== 'mix' ? OFFLINE_PUZZLES.filter(item => item.themes.includes(theme)) : OFFLINE_PUZZLES;
    const source = themed.length ? themed : OFFLINE_PUZZLES, pool = source.filter(item => !solved.has(item.id));
    const list = pool.length ? pool : source;
    // Near the player's rating, with a bit of variety.
    const target = getRatings().puzzles.value;
    const sorted = [...list].sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 8);
    return { ...sorted[Math.floor(Math.random() * sorted.length)], offline: true };
  }

  async function load() {
    const mine = ++token;
    locked = true;
    board.setInteractive(false);
    render('<span class="spinner"></span> Loading puzzle…');
    const next = await nextPuzzle();
    if (!alive || mine !== token) return;
    startPuzzle(next);
  }

  async function startPuzzle(next) {
    puzzle = next;
    game = new Chess(puzzle.fen);
    cursor = 0;
    failed = false;
    hintUsed = false;
    const solver = game.turn() === 'w' ? 'b' : 'w'; // the opponent moves first
    board.setOrientation(solver);
    board.setPosition(game);
    board.clearMarks();
    board.setHints([]);
    render('Get ready…');
    await sleep(500);
    if (!alive) return;
    applyUci(puzzle.solution[0], true);
    cursor = 1;
    locked = false;
    board.setInteractive(true);
    render(`<strong>Your turn.</strong> Find the best move for ${game.turn() === 'w' ? 'White' : 'Black'}.`, controlsHtml());
    wire();
  }

  const controlsHtml = () => `<button class="btn" data-act="hint">💡 Hint</button><button class="btn" data-act="solution">Show solution</button><button class="btn" data-act="skip">Skip →</button>`;

  function applyUci(uci, animate = false) {
    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    play(soundForMove(move, game));
    board.setPosition(game, { lastMove: { from: move.from, to: move.to }, animate });
    return move;
  }

  // ---------- solving ----------
  async function onMove({ from, to, promotion }) {
    if (locked) return;
    const expected = puzzle.solution[cursor];
    const uci = from + to + (promotion || '');
    const trial = new Chess(game.fen());
    const attempt = trial.move({ from, to, promotion });
    const isMate = attempt && trial.isCheckmate();
    const correct = uci === expected || (expected && uci === expected.slice(0, 4) + (expected[4] || '') ) || isMate;
    if (!correct) {
      play('illegal');
      board.setPosition(game);
      failed = true;
      if (mode === 'rush') { rushStrike(); return; }
      render('<span class="bad">✖ That’s not it.</span> Try again.', controlsHtml());
      wire();
      return;
    }
    locked = true;
    board.setInteractive(false);
    applyUci(uci);
    board.setHints([]);
    cursor++;
    if (isMate || cursor >= puzzle.solution.length) { await solved(); return; }
    render('<span class="good">✔ Correct!</span>', '');
    await sleep(380);
    if (!alive) return;
    applyUci(puzzle.solution[cursor], true);
    cursor++;
    if (cursor >= puzzle.solution.length) { await solved(); return; }
    locked = false;
    board.setInteractive(true);
    render('<span class="good">✔ Correct!</span> Keep going.', controlsHtml());
    wire();
  }

  async function solved() {
    markSolved(puzzle.id);
    if (mode === 'rush') {
      rush.score++;
      rushNext();
      return;
    }
    const clean = !failed && !hintUsed;
    const change = applyRatingResult('puzzles', puzzle.rating, clean ? 1 : 0.2);
    play('win');
    render(`<span class="good big">🎉 Puzzle solved!</span>${change ? `<div class="rating-change ${change.after >= change.before ? 'up' : 'down'}">${change.after} (${change.after >= change.before ? '+' : ''}${change.after - change.before})</div>` : ''}`, `<button class="btn btn-green" data-act="next">${mode === 'daily' ? 'Try a practice puzzle' : 'Next puzzle →'}</button>`);
    wire();
  }

  function wire() {
    panel.querySelectorAll('[data-act]').forEach(button => button.addEventListener('click', () => act(button.dataset.act)));
  }

  function act(action) {
    if (action === 'next') { if (mode === 'daily') switchMode('practice'); else load(); }
    else if (action === 'skip') { failed = true; load(); }
    else if (action === 'hint') {
      hintUsed = true;
      board.setHints([puzzle.solution[cursor].slice(0, 2)]);
      toast('Move the highlighted piece');
    } else if (action === 'solution') showSolution();
  }

  async function showSolution() {
    failed = true;
    locked = true;
    board.setInteractive(false);
    applyUci(puzzle.solution[cursor] ?? '', true);
    for (let i = cursor + 1; i < puzzle.solution.length; i++) { await sleep(600); if (!alive) return; applyUci(puzzle.solution[i], true); }
    cursor = puzzle.solution.length;
    render('Solution shown. This one won’t count toward your rating.', '<button class="btn btn-green" data-act="next">Next puzzle →</button>');
    wire();
  }

  // ---------- rush ----------
  // Modes: 3 minutes, 5 minutes, or Survival (no clock, three strikes).
  const RUSH_MODES = { 3: { label: '3 minutes', ms: 180000 }, 5: { label: '5 minutes', ms: 300000 }, survival: { label: 'Survival', ms: Infinity } };

  function startRushIntro() {
    puzzle = null;
    board.setInteractive(false);
    board.setPosition(new Chess());
    const bests = storage.get('rush-best', {});
    render(`<p>Solve as many puzzles as you can. Three mistakes and you’re out.</p>
      <div class="rush-modes">${Object.entries(RUSH_MODES).map(([key, info]) => `<button class="btn btn-green" data-rush="${key}"><span>${info.label}</span><small>Best: ${bests[key] || 0}</small></button>`).join('')}</div>`);
    panel.querySelectorAll('[data-rush]').forEach(button => button.addEventListener('click', () => {
      const key = button.dataset.rush, info = RUSH_MODES[key];
      rush = { mode: key, left: info.ms, score: 0, strikes: 0, end: Date.now() + info.ms };
      if (info.ms !== Infinity) {
        rushTimer = setInterval(() => {
          rush.left = rush.end - Date.now();
          const el = $('#rushTime', panel);
          if (el) el.textContent = formatClock(rush.left);
          if (rush.left <= 0) rushFinish();
        }, 200);
      }
      load();
    }));
  }

  function rushStrike() {
    rush.strikes++;
    if (rush.strikes >= 3) { rushFinish(); return; }
    toast(`Strike ${rush.strikes} of 3`);
    rushNext();
  }

  function rushNext() { if (rush && rush.left > 0) load(); }

  function rushFinish() {
    clearInterval(rushTimer);
    const score = rush?.score || 0, key = rush?.mode || '3';
    rush = null;
    locked = true;
    board.setInteractive(false);
    const bests = storage.get('rush-best', {});
    const record = score > (bests[key] || 0);
    if (record) { bests[key] = score; storage.set('rush-best', bests); window.dispatchEvent(new Event('chess-next-progress')); }
    play('end');
    render(`<div class="result-card"><h3>Rush over · ${RUSH_MODES[key].label}</h3><p>You solved <strong>${score}</strong> puzzle${score === 1 ? '' : 's'}.</p>${record ? '<div class="rating-change up">New personal best!</div>' : ''}</div>`, '<button class="btn btn-green" data-act="rush-again">Play again</button>');
    panel.querySelector('[data-act="rush-again"]').addEventListener('click', () => switchMode('rush'));
  }

  // load() in rush needs timer-aware rendering; start according to mode.
  if (mode === 'rush') startRushIntro(); else load();

  return () => { alive = false; clearInterval(rushTimer); board.destroy(); };
}
