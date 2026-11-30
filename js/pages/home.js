// Home dashboard.
import { Chess } from '../../vendor/chess.js';
import { Board } from '../board.js';
import { getRatings, readGames, storage, settings } from '../store.js';
import { lessonById, COURSES } from '../lessons-data.js';
import { nextLessonId } from './learn.js';
import { esc } from '../util.js';

export function mount(root) {
  const hour = new Date().getHours(), greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const ratings = getRatings(), games = readGames().slice(0, 4);
  const nextId = nextLessonId(), nextLesson = nextId ? lessonById(nextId) : null;
  const course = nextLesson ? COURSES.find(item => item.lessons.some(lesson => lesson.id === nextId)) : null;
  root.innerHTML = `
    <div class="hero">
      <div class="hero-board"><div id="heroBoard"></div></div>
      <div class="hero-copy"><small class="eyebrow">${greeting}</small><h1>${esc(settings.name || 'Guest')}, ready to play?</h1><p class="muted">Play online, face the computer, solve puzzles, and review every game with an engine.</p>
        <div class="hero-actions"><a class="btn btn-green btn-xl" href="#play">♟ Play</a><a class="btn btn-xl" href="#puzzles">🧩 Puzzles</a><a class="btn btn-xl" href="#review">📊 Review a game</a></div></div>
    </div>
    <div class="cards rating-cards">${[['bullet', '⚡ Bullet'], ['blitz', '🔥 Blitz'], ['rapid', '⏱ Rapid'], ['bots', '🤖 Computer'], ['puzzles', '🧩 Puzzles']].map(([key, label]) => `<a class="card rating-card" href="#profile"><small>${label}</small><strong>${ratings[key].value}</strong></a>`).join('')}</div>
    <div class="cards two">
      <div class="card"><div class="panel-title">Continue learning</div>${!nextLesson ? '<p class="muted">You completed every lesson. 🎓</p>' : `<p><strong>${esc(nextLesson.title)}</strong><br/><span class="muted">${esc(course.title)} · ${nextLesson.steps.length} steps</span></p>`}<a class="btn" href="#learn${nextLesson ? '?l=' + nextId : ''}">${!nextLesson ? 'Review lessons' : 'Start lesson'}</a></div>
      <div class="card"><div class="panel-title">Recent games</div>${games.length ? games.map(game => `<a class="recent" href="#history"><span>${esc(game.white)} vs ${esc(game.black)}</span><b>${esc(game.result)}</b></a>`).join('') : '<p class="muted">No games yet. Your first one starts here.</p>'}<a class="btn" href="#history">All games</a></div>
    </div>
    <div class="cards three">
      <a class="card feature" href="#analysis"><span>🔬</span><strong>Analysis board</strong><small>Stockfish lines, import PGN or FEN</small></a>
      <a class="card feature" href="#openings"><span>📖</span><strong>Openings</strong><small>Explore, drill and save lines</small></a>
      <a class="card feature" href="#tournaments"><span>🏆</span><strong>Tournaments</strong><small>Run a club night</small></a>
    </div>`;
  const board = new Board(root.querySelector('#heroBoard'), { interactive: false });
  const game = new Chess();
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5']) game.move(san);
  board.setPosition(game, { lastMove: { from: 'e4', to: 'd5' } });
  return () => board.destroy();
}
