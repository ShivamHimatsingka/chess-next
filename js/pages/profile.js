// Profile: ratings per category, badges, leaderboard, and public profiles of other players.
import { getRatings, readGames, storage, CATEGORIES, settings } from '../store.js';
import { LESSONS_FLAT_COUNT } from '../lessons-data.js';
import { sparkline } from '../ui.js';
import { account, fetchProfile, fetchLeaderboard } from '../account.js';
import { openAuthDialog } from '../auth-ui.js';
import { computeInsights, scorePercent } from '../insights.js';
import { $, esc } from '../util.js';

const LABELS = { bullet: '⚡ Bullet', blitz: '🔥 Blitz', rapid: '⏱ Rapid', bots: '🤖 Computer', puzzles: '🧩 Puzzles', classical: '♟ Classical' };

export function mount(root) {
  let tab = 'overview', alive = true;
  const viewing = new URLSearchParams(location.hash.split('?')[1] || '').get('u');

  async function renderPublic(name) {
    root.innerHTML = '<div class="muted"><span class="spinner"></span> Loading profile…</div>';
    try {
      const { user, games } = await fetchProfile(name);
      if (!alive) return;
      root.innerHTML = `
        <div class="page-head profile-head"><div class="avatar big">${esc(user.username[0].toUpperCase())}</div><div><h1>${esc(user.username)}</h1><p class="muted">Joined ${new Date(user.joined).toLocaleDateString()}${games != null ? ` · ${games} games synced` : ''}</p></div></div>
        <div class="cards rating-cards">${['bullet', 'blitz', 'rapid'].map(key => `<div class="card rating-card"><small>${LABELS[key]}</small><strong>${user.ratings[key].value}</strong><small class="muted">${user.ratings[key].games} rated games</small></div>`).join('')}</div>
        <a class="btn" href="#profile">← Back</a>`;
    } catch (error) {
      root.innerHTML = `<div class="card empty"><h3>${esc(error.message)}</h3><a class="btn" href="#profile">Back</a></div>`;
    }
  }

  async function renderLeaderboard(category = 'blitz') {
    $('#tabBody', root).innerHTML = '<div class="muted"><span class="spinner"></span> Loading…</div>';
    try {
      const { rows } = await fetchLeaderboard(category);
      if (!alive) return;
      $('#tabBody', root).innerHTML = `
        <div class="seg" id="lbCats">${['bullet', 'blitz', 'rapid'].map(key => `<button class="${category === key ? 'selected' : ''}" data-cat="${key}">${LABELS[key]}</button>`).join('')}</div>
        <div class="card table-card">${rows.length ? `<table class="games"><thead><tr><th>#</th><th>Player</th><th>Rating</th><th>Games</th></tr></thead><tbody>${rows.map((row, i) => `<tr><td>${i + 1}</td><td><a href="#profile?u=${encodeURIComponent(row.id ?? row.username)}">${esc(row.username)}</a></td><td><strong>${row.rating}</strong></td><td>${row.games}</td></tr>`).join('')}</tbody></table>` : '<div class="empty"><p class="muted">No rated games yet. Sign in and play a rated game to get on the board.</p></div>'}</div>`;
      $('#lbCats', root).onclick = event => { const button = event.target.closest('[data-cat]'); if (button) renderLeaderboard(button.dataset.cat); };
    } catch (error) { $('#tabBody', root).innerHTML = `<div class="bad">${esc(error.message)}</div>`; }
  }

  function renderInsights() {
    const insights = computeInsights(readGames()), t = insights.total;
    const bar = b => `<span class="wdl-bar" title="${b.win}W ${b.draw}D ${b.loss}L"><i class="w" style="width:${b.total ? (b.win / b.total) * 100 : 0}%"></i><i class="d" style="width:${b.total ? (b.draw / b.total) * 100 : 0}%"></i><i class="b" style="width:${b.total ? (b.loss / b.total) * 100 : 0}%"></i></span>`;
    const row = (label, b) => `<tr><td>${esc(label)}</td><td>${b.total}</td><td>${b.win}/${b.draw}/${b.loss}</td><td>${scorePercent(b)}%</td><td>${bar(b)}</td></tr>`;
    const list = counts => Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([reason, n]) => `<li>${esc(reason)} <b>${n}</b></li>`).join('') || '<li class="muted">—</li>';
    if (!t.total) { $('#tabBody', root).innerHTML = '<div class="card empty"><div class="empty-icon">📊</div><h3>No finished games yet</h3><p class="muted">Play a few games (against the computer, a friend, or online) and your statistics will appear here.</p><a class="btn btn-green" href="#play">Play a game</a></div>'; return; }
    $('#tabBody', root).innerHTML = `
      <div class="cards rating-cards"><div class="card rating-card"><small>Games</small><strong>${t.total}</strong></div><div class="card rating-card"><small>Score</small><strong>${scorePercent(t)}%</strong><small class="muted">${t.win}W ${t.draw}D ${t.loss}L</small></div><div class="card rating-card"><small>Best win streak</small><strong>${insights.bestStreak}</strong><small class="muted">current ${insights.currentStreak}</small></div><div class="card rating-card"><small>Average length</small><strong>${insights.avgMoves}</strong><small class="muted">moves</small></div></div>
      <div class="card"><div class="panel-title">Recent form <small class="muted">newest first</small></div><div class="form-row">${insights.form.map(o => `<span class="outcome ${o}" title="${o}">${o === 'win' ? 'W' : o === 'loss' ? 'L' : 'D'}</span>`).join('')}</div></div>
      <div class="card table-card"><table class="games"><thead><tr><th></th><th>Games</th><th>W / D / L</th><th>Score</th><th></th></tr></thead><tbody>
        ${row('As White', insights.byColor.w)}${row('As Black', insights.byColor.b)}${Object.entries(insights.byMode).map(([mode, b]) => row(mode, b)).join('')}</tbody></table></div>
      <div class="cards two"><div class="card"><div class="panel-title">How you win</div><ul class="bullets">${list(insights.wonBy)}</ul></div><div class="card"><div class="panel-title">How you lose</div><ul class="bullets">${list(insights.lostBy)}</ul></div></div>
      <div class="card table-card"><div class="panel-title">Your openings</div><table class="games"><thead><tr><th>Opening</th><th>Games</th><th>W / D / L</th><th>Score</th><th></th></tr></thead><tbody>${insights.openings.map(o => row(`${o.eco ? o.eco + ' · ' : ''}${o.name}`, o.bucket)).join('')}</tbody></table></div>
      <p class="muted small">Based on the ${t.total} finished games saved in this browser${account.user ? ' and your account' : ''}.</p>`;
  }

  function overview() {
    const ratings = getRatings(), games = readGames();
    const solved = storage.get('solved-puzzles', []).length, lessonsDone = Object.values(storage.get('lesson-progress', {})).filter(item => item.done).length;
    const rush = storage.get('rush-best', {})[3] || 0, vision = storage.get('vision', { best: 0 }).best || 0;
    const repertoire = storage.get('opening-favorites', []).length, tournament = storage.get('local-tournament', null) ? 1 : 0;
    const tally = games.reduce((acc, game) => {
      if (!game.userColor || game.result === '*') return acc;
      if (game.result === '1/2-1/2') acc.d++; else if ((game.result === '1-0') === (game.userColor === 'w')) acc.w++; else acc.l++;
      return acc;
    }, { w: 0, d: 0, l: 0 });
    const badges = [
      ['♟', 'First game', 'Finish a game.', games.length >= 1],
      ['♜', 'Game keeper', 'Finish ten games.', games.length >= 10],
      ['🏆', 'First win', 'Win a game.', tally.w >= 1],
      ['🔥', 'Winning habit', 'Win ten games.', tally.w >= 10],
      ['🧩', 'Tactical eye', 'Solve a puzzle.', solved >= 1],
      ['✦', 'Puzzle apprentice', 'Solve 25 puzzles.', solved >= 25],
      ['⚡', 'Rush hour', 'Score 10 in Puzzle Rush.', rush >= 10],
      ['📚', 'Curious student', 'Complete a lesson.', lessonsDone >= 1],
      ['🎓', 'Chess scholar', 'Complete every lesson.', lessonsDone >= LESSONS_FLAT_COUNT],
      ['📖', 'Opening notebook', 'Save an opening.', repertoire >= 1],
      ['♛', 'Club organizer', 'Create a tournament.', tournament >= 1],
      ['👁', 'Board reader', 'Score 20 in the Vision trainer.', vision >= 20],
      ['📈', 'Rising star', 'Reach 1000 in any rating.', CATEGORIES.some(key => ratings[key].value >= 1000)],
    ];
    const earned = badges.filter(badge => badge[3]).length;
    $('#tabBody', root).innerHTML = `
      ${account.user ? '' : '<div class="card cta"><div><strong>Save your progress</strong><div class="muted">Create a free account to sync across devices, play rated games and join the leaderboard.</div></div><button class="btn btn-green" id="ctaSignIn">Sign in / Sign up</button></div>'}
      <div class="cards rating-cards">${CATEGORIES.map(key => `<div class="card rating-card"><small>${LABELS[key]}</small><strong>${ratings[key].value}</strong>${sparkline(ratings[key].history.map(point => point.value))}<small class="muted">${ratings[key].games} ${key === 'puzzles' ? 'puzzles rated' : 'rated games'}</small></div>`).join('')}</div>
      <div class="section-title">Badges <span class="muted">${earned} of ${badges.length}</span></div>
      <div class="cards badges">${badges.map(([icon, name, text, got]) => `<div class="card badge ${got ? 'got' : ''}"><span class="badge-icon">${got ? icon : '🔒'}</span><strong>${name}</strong><small>${text}</small></div>`).join('')}</div>
      <p class="muted small">${account.user ? 'Online ratings are kept by the server. Computer and puzzle ratings sync from your devices.' : 'Guest ratings are local to this browser.'} Ratings start at 800 (puzzles 1000).</p>`;
    $('#ctaSignIn', root)?.addEventListener('click', () => openAuthDialog('register'));
    return { tally, games: games.length, solved };
  }

  function render() {
    if (viewing) return renderPublic(viewing);
    const games = readGames();
    const name = account.user?.username || settings.name || 'Guest';
    root.innerHTML = `
      <div class="page-head profile-head"><div class="avatar big">${esc(name[0].toUpperCase())}</div><div><h1>${esc(name)}</h1><p class="muted" id="headline">${account.user ? 'Signed in' : 'Guest'} · ${games.length} games</p></div></div>
      <div class="tabs" id="profTabs"><button class="${tab === 'overview' ? 'selected' : ''}" data-tab="overview">Overview</button><button class="${tab === 'insights' ? 'selected' : ''}" data-tab="insights">Insights</button><button class="${tab === 'leaderboard' ? 'selected' : ''}" data-tab="leaderboard">Leaderboard</button></div>
      <div id="tabBody"></div>`;
    $('#profTabs', root).onclick = event => { const button = event.target.closest('[data-tab]'); if (button) { tab = button.dataset.tab; render(); } };
    if (tab === 'overview') {
      const info = overview();
      $('#headline', root).textContent = `${account.user ? 'Signed in' : 'Guest'} · ${info.games} games · ${info.tally.w}W ${info.tally.d}D ${info.tally.l}L · ${info.solved} puzzles solved`;
    } else if (tab === 'insights') renderInsights();
    else renderLeaderboard();
  }

  render();
  const onProgress = () => { if (tab === 'overview' && !viewing) render(); };
  window.addEventListener('chess-next-progress', onProgress);
  account.addEventListener('change', onProgress);
  return () => { alive = false; window.removeEventListener('chess-next-progress', onProgress); account.removeEventListener('change', onProgress); };
}
