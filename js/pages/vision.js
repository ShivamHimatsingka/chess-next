// Board vision trainer: find named squares against the clock (coordinates, or knight/piece destinations).
import { Chess } from '../../vendor/chess.js';
import { Board } from '../board.js';
import { play } from '../sound.js';
import { storage } from '../store.js';
import { $, formatClock } from '../util.js';

export function mount(root) {
  let running = false, score = 0, streak = 0, target = null, left = 0, timer = null, mistakes = 0;
  let mode = storage.get('vision-mode', 'coordinates');
  const best = () => storage.get('vision', { best: 0 }).best || 0;

  root.innerHTML = `
    <div class="page-head"><h1>Vision trainer</h1><p class="muted">Know the board without thinking. Click the named square before time runs out.</p></div>
    <div class="game-layout"><section class="board-col"><div class="prompt-big" id="prompt">Press start</div><div class="board-holder"><div id="board"></div></div></section>
    <aside class="side-col card">
      <div class="setup-row"><label>Drill</label><select id="vMode"><option value="coordinates">Find the square</option><option value="name">Name the square</option></select></div>
      <div class="setup-row"><label>Orientation</label><select id="vSide"><option value="w">White</option><option value="b">Black</option><option value="mix">Mixed</option></select></div>
      <div class="setup-row"><label>Duration</label><select id="vTime"><option value="30">30 s</option><option value="60" selected>60 s</option><option value="90">90 s</option></select></div>
      <label class="switch"><input type="checkbox" id="vCoords" checked/><span>Show coordinates</span></label>
      <button class="btn btn-green btn-xl" id="vStart">Start</button>
      <div class="stat-row"><div><strong id="vTimer">60</strong><small>Seconds</small></div><div><strong id="vScore">0</strong><small>Score</small></div><div><strong id="vStreak">0</strong><small>Streak</small></div><div><strong id="vBest">${best()}</strong><small>Best</small></div></div>
      <div class="status" id="vFeedback" role="status"></div>
      <div class="name-answer" id="nameAnswer" hidden></div>
    </aside></div>`;
  const board = new Board($('#board', root), { interactive: false });
  board.setPosition(new Chess('8/8/8/8/8/8/8/8 w - - 0 1', { skipValidation: true }));
  $('#vMode', root).value = mode;
  const board_el = $('#board', root);
  const files = 'abcdefgh';
  const randomSquare = () => files[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8));

  function next() {
    const side = $('#vSide', root).value;
    board.setOrientation(side === 'mix' ? (Math.random() < 0.5 ? 'w' : 'b') : side);
    target = randomSquare();
    board_el.classList.toggle('hide-coords', !$('#vCoords', root).checked || mode === 'name');
    if (mode === 'coordinates') {
      $('#prompt', root).textContent = target;
      $('#nameAnswer', root).hidden = true;
      board.setHints([]);
    } else {
      $('#prompt', root).textContent = 'Which square is highlighted?';
      board.setHints([target]);
      const answers = $('#nameAnswer', root);
      answers.hidden = false;
      const options = new Set([target]);
      while (options.size < 4) options.add(randomSquare());
      answers.innerHTML = [...options].sort(() => Math.random() - 0.5).map(sq => `<button class="btn" data-sq="${sq}">${sq}</button>`).join('');
    }
  }

  function answer(square) {
    if (!running) return;
    if (square === target) {
      score++; streak++;
      play('move');
      $('#vFeedback', root).innerHTML = '<span class="good">Correct</span>';
      next();
    } else {
      streak = 0; mistakes++;
      play('illegal');
      $('#vFeedback', root).innerHTML = '<span class="bad">Not that one</span>';
    }
    $('#vScore', root).textContent = score;
    $('#vStreak', root).textContent = streak;
  }

  board_el.addEventListener('pointerdown', event => {
    if (mode !== 'coordinates') return;
    const square = document.elementFromPoint(event.clientX, event.clientY)?.closest('.square')?.dataset.square;
    if (square) answer(square);
  });
  $('#nameAnswer', root).addEventListener('click', event => { const button = event.target.closest('[data-sq]'); if (button) answer(button.dataset.sq); });

  function finish() {
    running = false;
    clearInterval(timer);
    const stats = storage.get('vision', { best: 0 });
    const record = score > (stats.best || 0);
    if (record) storage.set('vision', { best: score });
    window.dispatchEvent(new Event('chess-next-progress'));
    $('#vBest', root).textContent = best();
    $('#vStart', root).textContent = 'Start';
    $('#prompt', root).textContent = `Time! Score: ${score}`;
    $('#vFeedback', root).innerHTML = record ? '<span class="good">New personal best!</span>' : `Accuracy ${score + mistakes ? Math.round((score / (score + mistakes)) * 100) : 0}%`;
    board.setHints([]);
    $('#nameAnswer', root).hidden = true;
    play('end');
  }

  $('#vStart', root).addEventListener('click', () => {
    if (running) { finish(); return; }
    mode = $('#vMode', root).value;
    storage.set('vision-mode', mode);
    running = true; score = 0; streak = 0; mistakes = 0;
    left = Number($('#vTime', root).value) * 1000;
    const end = Date.now() + left;
    $('#vScore', root).textContent = 0; $('#vStreak', root).textContent = 0;
    $('#vStart', root).textContent = 'End round';
    $('#vFeedback', root).textContent = '';
    next();
    timer = setInterval(() => { const remaining = end - Date.now(); $('#vTimer', root).textContent = Math.max(0, Math.ceil(remaining / 1000)); if (remaining <= 0) finish(); }, 200);
  });

  return () => { clearInterval(timer); board.destroy(); };
}
