// Learn: a course catalogue and an interactive lesson player.
import { Chess } from '../../vendor/chess.js';
import { Board } from '../board.js';
import { COURSES, ALL_LESSONS, lessonById } from '../lessons-data.js';
import { play, soundForMove } from '../sound.js';
import { storage } from '../store.js';
import { $, $$, esc, sleep } from '../util.js';

const readProgress = () => storage.get('lesson-progress', {});
const saveProgress = progress => { storage.set('lesson-progress', progress); window.dispatchEvent(new Event('chess-next-progress')); };
const stripCheck = san => san.replace(/[+#]/g, '');

export function nextLessonId() {
  const progress = readProgress();
  return ALL_LESSONS.find(lesson => !progress[lesson.id]?.done)?.id || null;
}

export function mount(root) {
  const lessonId = new URLSearchParams(location.hash.split('?')[1] || '').get('l');
  if (lessonId && lessonById(lessonId)) return mountLesson(root, lessonById(lessonId));
  return mountCatalog(root);
}

// ---------- catalogue ----------
function mountCatalog(root) {
  const progress = readProgress(), done = ALL_LESSONS.filter(lesson => progress[lesson.id]?.done).length, next = nextLessonId();
  root.innerHTML = `
    <div class="page-head"><h1>Learn</h1><p class="muted">Short interactive lessons: read, play the moves on the board, then check your understanding.</p></div>
    <div class="card progress-card"><div><strong>${done} of ${ALL_LESSONS.length} lessons complete</strong><div class="progress"><i style="width:${(done / ALL_LESSONS.length) * 100}%"></i></div></div>
      ${next ? `<a class="btn btn-green" href="#learn?l=${next}">${done ? 'Continue' : 'Start'}: ${esc(lessonById(next).title)}</a>` : '<span class="good">🎓 All lessons complete!</span>'}</div>
    ${COURSES.map(course => {
      const finished = course.lessons.filter(lesson => progress[lesson.id]?.done).length;
      return `<section class="course"><div class="course-head"><span class="course-icon">${course.icon}</span><div><h2>${esc(course.title)} <span class="tag">${esc(course.level)}</span></h2><p class="muted">${esc(course.blurb)}</p></div><div class="course-count">${finished}/${course.lessons.length}</div></div>
        <div class="lesson-list">${course.lessons.map((lesson, i) => {
          const state = progress[lesson.id];
          return `<a class="lesson-row ${state?.done ? 'done' : ''}" href="#learn?l=${lesson.id}"><span class="lesson-num">${state?.done ? '✔' : i + 1}</span><span><strong>${esc(lesson.title)}</strong><small>${lesson.steps.length} steps${state && !state.done && state.step ? ` · resume at ${state.step + 1}` : ''}</small></span><span class="round-arrow">›</span></a>`;
        }).join('')}</div></section>`;
    }).join('')}`;
  return () => {};
}

// ---------- lesson player ----------
function mountLesson(root, lesson) {
  const progress = readProgress();
  let index = Math.min(progress[lesson.id]?.step || 0, lesson.steps.length - 1);
  if (progress[lesson.id]?.done) index = 0;
  let game = null, board = null, alive = true, tries = 0, stepDone = false, token = 0, seqPos = 0, selectedTargets = new Set();

  root.innerHTML = `
    <div class="page-head"><a class="btn small" href="#learn">← All lessons</a><h1>${esc(lesson.title)}</h1></div>
    <div class="game-layout"><section class="board-col"><div class="board-holder"><div id="board"></div></div></section>
    <aside class="side-col card lesson-panel"><div class="lesson-progress"><div class="progress"><i id="bar"></i></div><small class="muted" id="stepLabel"></small></div>
      <div class="lesson-text" id="text"></div><div id="work"></div><div class="status" id="feedback" role="status"></div>
      <div class="lesson-nav"><button class="btn" id="backBtn">← Back</button><button class="btn btn-green" id="nextBtn">Continue →</button></div></aside></div>`;
  const canMovePiece = piece => {
    const step = currentStep();
    if (!game || stepDone) return false;
    if (step.t === 'move') return piece.color === game.turn();
    if (step.t === 'seq') return piece.color === step.side && game.turn() === step.side;
    return false;
  };
  board = new Board($('#board', root), { onMove: move => onMove(move), canMove: canMovePiece });
  const currentStep = () => lesson.steps[index];
  const setFeedback = html => { $('#feedback', root).innerHTML = html; };
  const setNext = (enabled, label = 'Continue →') => { const button = $('#nextBtn', root); button.disabled = !enabled; button.textContent = label; };

  function save(doneFlag = false) {
    const all = readProgress();
    all[lesson.id] = { done: doneFlag || all[lesson.id]?.done || false, step: doneFlag ? lesson.steps.length : Math.max(index, all[lesson.id]?.step || 0) };
    saveProgress(all);
  }

  async function renderStep() {
    const step = currentStep(), mine = ++token;
    tries = 0; stepDone = false; seqPos = 0; selectedTargets = new Set();
    $('#bar', root).style.width = `${(index / lesson.steps.length) * 100}%`;
    $('#stepLabel', root).textContent = `Step ${index + 1} of ${lesson.steps.length}`;
    $('#backBtn', root).disabled = index === 0;
    setFeedback('');
    $('#work', root).innerHTML = '';
    $('#text', root).textContent = step.text;
    game = new Chess(step.fen || undefined);
    board.setOrientation(step.t === 'move' ? game.turn() : step.t === 'seq' ? step.side : 'w');
    board.setPosition(game);
    board.setInteractive(false);
    board.clearMarks();
    board.selected = null;
    board.targets = [];
    board.setHints(step.marks || []);
    board.setEngineArrows((step.arrows || []).map(([from, to, color]) => ({ from, to, color: color ?? 5, opacity: 0.8, width: 14 })));
    const isLast = index === lesson.steps.length - 1;
    const nextLabel = isLast ? 'Finish lesson ✓' : 'Continue →';
    switch (step.t) {
      case 'info': setNext(true, nextLabel); stepDone = true; break;
      case 'quiz': renderQuiz(step); setNext(false, nextLabel); break;
      case 'find': setNext(false, nextLabel); setFeedback('<span class="muted">Click the square on the board.</span>'); break;
      case 'tap': {
        board.selected = step.from;
        board.render();
        setNext(false, nextLabel);
        setFeedback(`<span class="muted">Click each square the piece can move to (<span id="tapCount">0</span>/${targetsOf(step).length}).</span>`);
        break;
      }
      case 'move': board.setInteractive(true); setNext(false, nextLabel); setFeedback(`<span class="muted">Your move${game.turn() === 'w' ? ' (White)' : ' (Black)'}.</span> <button class="link-btn" id="hintBtn">Hint</button>`); wireHint(step); break;
      case 'seq': board.setInteractive(true); setNext(false, nextLabel); setFeedback(`<span class="muted">You play ${step.side === 'w' ? 'White' : 'Black'}.</span> <button class="link-btn" id="hintBtn">Hint</button>`); wireHint(step); await autoPlay(mine); break;
      default: break;
    }
  }

  const targetsOf = step => [...new Set(new Chess(step.fen).moves({ square: step.from, verbose: true }).map(move => move.to))];

  function wireHint(step) {
    $('#hintBtn', root)?.addEventListener('click', () => {
      if (step.t === 'seq') {
        const san = step.moves[seqPos];
        const found = san && game.moves({ verbose: true }).find(move => move.san === san);
        if (found) { board.setHints([found.from]); setFeedback(`<span class="muted">Hint: move the piece on ${found.from}.</span>`); }
        return;
      }
      const answer = step.mate ? game.moves({ verbose: true }).find(move => { const t = new Chess(game.fen()); t.move(move.san); return t.isCheckmate(); }) : game.moves({ verbose: true }).find(move => stepOk(step, move.san));
      if (answer) board.setHints([answer.from]);
      setFeedback(`<span class="muted">${esc(step.hint || 'Look at the highlighted piece.')}</span>`);
    });
  }

  const stepOk = (step, san) => (step.ok || []).some(ok => stripCheck(ok) === stripCheck(san));

  // ----- interactions -----
  async function onMove({ from, to, promotion }) {
    const step = currentStep();
    if (stepDone) return;
    const trial = new Chess(game.fen());
    const made = trial.move({ from, to, promotion });
    if (step.t === 'seq') {
      if (made.san === step.moves[seqPos]) {
        game = trial; seqPos++;
        board.setPosition(game, { lastMove: { from, to } });
        play(soundForMove(made, game));
        if (seqPos >= step.moves.length) return completeStep('<span class="good">✔ Line complete!</span>');
        board.setHints([]);
        setFeedback('<span class="good">✔ Correct.</span>');
        await autoPlay(token);
      } else {
        tries++;
        play('illegal');
        board.setPosition(game, { lastMove: null });
        setFeedback(`<span class="bad">That is not the move in this line.</span> <button class="link-btn" id="hintBtn">Hint</button>`);
        wireHint(step);
      }
      return;
    }
    const correct = step.mate ? trial.isCheckmate() : stepOk(step, made.san);
    if (correct) {
      game = trial;
      board.setPosition(game, { lastMove: { from, to } });
      board.setHints([]);
      play(soundForMove(made, game));
      completeStep(`<span class="good">✔ ${esc(made.san)} — correct!</span>${step.why ? ` <span class="why">${esc(step.why)}</span>` : ''}`);
    } else {
      tries++;
      play('illegal');
      board.setPosition(game);
      setFeedback(`<span class="bad">Not quite — try again.</span> ${tries >= 2 ? '<button class="link-btn" id="hintBtn">Hint</button>' : ''} ${tries >= 3 ? '<button class="link-btn" id="showBtn">Show answer</button>' : ''}`);
      wireHint(step);
      $('#showBtn', root)?.addEventListener('click', async () => {
        const answer = step.mate ? game.moves({ verbose: true }).find(move => { const t = new Chess(game.fen()); t.move(move.san); return t.isCheckmate(); }) : game.moves({ verbose: true }).find(move => stepOk(step, move.san));
        if (!answer) return;
        board.setInteractive(false);
        game.move(answer.san);
        board.setPosition(game, { lastMove: { from: answer.from, to: answer.to }, animate: true });
        completeStep(`The answer is <b>${esc(answer.san)}</b>.${step.why ? ` <span class="why">${esc(step.why)}</span>` : ''}`);
      });
    }
  }

  async function autoPlay(mine) {
    const step = currentStep();
    while (alive && mine === token && seqPos < step.moves.length && game.turn() !== step.side) {
      await sleep(550);
      if (!alive || mine !== token) return;
      const move = game.move(step.moves[seqPos]);
      seqPos++;
      board.setPosition(game, { lastMove: { from: move.from, to: move.to }, animate: true });
      play(soundForMove(move, game));
    }
    if (alive && mine === token && seqPos >= step.moves.length && !stepDone) completeStep('<span class="good">✔ Line complete!</span>');
  }

  function completeStep(html) {
    stepDone = true;
    board.setInteractive(false);
    setFeedback(html);
    const isLast = index === lesson.steps.length - 1;
    setNext(true, isLast ? 'Finish lesson ✓' : 'Continue →');
    $('#nextBtn', root).focus();
  }

  function renderQuiz(step) {
    $('#work', root).innerHTML = step.options.map((option, i) => `<button class="option" data-i="${i}">${esc(option)}</button>`).join('');
    $$('.option', root).forEach(button => button.addEventListener('click', () => {
      if (stepDone) return;
      const choice = Number(button.dataset.i);
      if (choice === step.answer) {
        button.classList.add('correct');
        play('win');
        completeStep(`<span class="good">✔ Correct.</span> <span class="why">${esc(step.why)}</span>`);
      } else {
        button.classList.add('wrong');
        button.disabled = true;
        play('illegal');
        setFeedback('<span class="bad">Not quite — try another answer.</span>');
      }
    }));
  }

  // click handling for "find" and "tap" steps
  $('#board', root).addEventListener('pointerdown', event => {
    const step = currentStep();
    if (stepDone || (step.t !== 'find' && step.t !== 'tap')) return;
    const square = document.elementFromPoint(event.clientX, event.clientY)?.closest('.square')?.dataset.square;
    if (!square) return;
    if (step.t === 'find') {
      if (step.squares.includes(square)) { board.setHints([square]); play('move'); completeStep('<span class="good">✔ Right!</span>'); }
      else { play('illegal'); setFeedback(`<span class="bad">That is ${square}. Try again.</span>`); }
      return;
    }
    const targets = targetsOf(step);
    if (!targets.includes(square)) { play('illegal'); setFeedback(`<span class="bad">The piece can’t move to ${square}.</span>`); return; }
    selectedTargets.add(square);
    board.setHints([...selectedTargets]);
    play('move');
    if (selectedTargets.size === targets.length) completeStep(`<span class="good">✔ All ${targets.length} squares found!</span>`);
    else $('#tapCount', root).textContent = selectedTargets.size;
  });

  $('#nextBtn', root).addEventListener('click', () => {
    if (!stepDone) return;
    if (index < lesson.steps.length - 1) { index++; save(); renderStep(); }
    else finish();
  });
  $('#backBtn', root).addEventListener('click', () => { if (index > 0) { index--; renderStep(); } });

  function finish() {
    save(true);
    play('win');
    const nextId = nextLessonId();
    board.setHints([]);
    board.setEngineArrows([]);
    $('.lesson-panel', root).innerHTML = `<div class="result-card"><h3>🎉 Lesson complete!</h3><p>${esc(lesson.title)}</p>
      <div class="result-actions">${nextId && nextId !== lesson.id ? `<a class="btn btn-green" href="#learn?l=${nextId}">Next: ${esc(lessonById(nextId).title)}</a>` : ''}<button class="btn" id="redo">Replay lesson</button><a class="btn" href="#learn">All lessons</a></div></div>`;
    $('#redo', root)?.addEventListener('click', () => { location.hash = `#learn?l=${lesson.id}`; location.reload(); });
  }

  renderStep();
  return () => { alive = false; token++; board.destroy(); };
}
