// Game history: search, filter, replay in review, export and import PGN.
import { Chess } from '../../vendor/chess.js';
import { readGames, saveGame, deleteGame } from '../store.js';
import { $, esc, toast, downloadFile, modal, uid } from '../util.js';

export function mount(root) {
  let query = '', filter = 'all';

  function outcome(game) {
    if (game.result === '1/2-1/2') return 'draw';
    if (game.result === '*' || !game.userColor) return 'other';
    return (game.result === '1-0') === (game.userColor === 'w') ? 'win' : 'loss';
  }

  function render() {
    const games = readGames();
    const list = games.filter(game => (filter === 'all' || outcome(game) === filter) && `${game.white} ${game.black} ${game.mode} ${game.result} ${game.reason}`.toLowerCase().includes(query));
    const tally = { win: 0, draw: 0, loss: 0 };
    games.forEach(game => { const o = outcome(game); if (tally[o] !== undefined) tally[o]++; });
    root.innerHTML = `
      <div class="page-head"><h1>Game history</h1><p class="muted">${games.length} game${games.length === 1 ? '' : 's'} saved in this browser · ${tally.win}W ${tally.draw}D ${tally.loss}L</p></div>
      <div class="toolbar"><input type="search" id="q" placeholder="Search games" value="${esc(query)}"/>
        <div class="seg">${['all', 'win', 'draw', 'loss'].map(f => `<button class="${filter === f ? 'selected' : ''}" data-f="${f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</div>
        <button class="btn" id="exportAll">⬇ Export all</button><button class="btn" id="importBtn">⬆ Import PGN</button><input type="file" id="importFile" accept=".pgn,.txt" hidden/></div>
      <div class="card table-card">${list.length ? `<table class="games"><thead><tr><th></th><th>Players</th><th>Result</th><th>Moves</th><th>Date</th><th></th></tr></thead><tbody>${list.map(game => `
        <tr><td><span class="outcome ${outcome(game)}">${outcome(game) === 'win' ? 'W' : outcome(game) === 'loss' ? 'L' : outcome(game) === 'draw' ? 'D' : '•'}</span></td>
        <td>${esc(game.white)} <span class="muted">vs</span> ${esc(game.black)}<small class="muted block">${esc(game.mode)}${game.reason ? ' · ' + esc(game.reason) : ''}</small></td>
        <td>${esc(game.result)}</td><td>${Math.ceil(game.plies / 2)}</td><td>${new Date(game.date).toLocaleDateString()}</td>
        <td class="row-actions"><button class="btn small" data-review="${game.id}">Review</button><button class="btn small" data-analyze="${game.id}">Analyze</button><button class="btn small" data-delete="${game.id}" aria-label="Delete">🗑</button></td></tr>`).join('')}</tbody></table>`
        : `<div class="empty"><div class="empty-icon">♟</div><h3>${games.length ? 'No games match' : 'No games yet'}</h3><p class="muted">${games.length ? 'Try another search or filter.' : 'Finished games are saved here automatically. You can also import a PGN.'}</p><a class="btn btn-green" href="#play">Play a game</a></div>`}</div>`;
    $('#q', root).oninput = event => { query = event.target.value.trim().toLowerCase(); const pos = event.target.selectionStart; render(); const input = $('#q', root); input.focus(); input.setSelectionRange(pos, pos); };
    root.querySelectorAll('[data-f]').forEach(button => button.addEventListener('click', () => { filter = button.dataset.f; render(); }));
    $('#exportAll', root).onclick = () => { if (!games.length) { toast('No games to export'); return; } downloadFile('chess-next-games.pgn', games.map(game => game.pgn).join('\n\n'), 'application/x-chess-pgn'); };
    $('#importBtn', root).onclick = () => $('#importFile', root).click();
    $('#importFile', root).onchange = async event => { const file = event.target.files[0]; if (file) importPgn(await file.text()); };
    root.querySelectorAll('[data-review]').forEach(button => button.addEventListener('click', () => open(button.dataset.review, '#review')));
    root.querySelectorAll('[data-analyze]').forEach(button => button.addEventListener('click', () => open(button.dataset.analyze, '#analysis')));
    root.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', async () => {
      if (await modal({ title: 'Delete this game?', body: '<p>This cannot be undone.</p>', buttons: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }] })) { deleteGame(button.dataset.delete); render(); }
    }));
  }

  function open(id, hash) {
    const game = readGames().find(item => item.id === id);
    if (!game) return;
    if (hash === '#review') { sessionStorage.setItem('chess-next-review-pgn', game.pgn); sessionStorage.setItem('chess-next-review-color', game.userColor || 'w'); }
    else sessionStorage.setItem('chess-next-analysis-pgn', game.pgn);
    location.hash = hash;
  }

  function importPgn(text) {
    // A file may contain many games separated by blank lines before each [Event tag.
    const chunks = text.split(/\n\s*\n(?=\[Event )/).map(chunk => chunk.trim()).filter(Boolean);
    let added = 0;
    for (const chunk of chunks) {
      try {
        const game = new Chess();
        game.loadPgn(chunk);
        const headers = game.getHeaders();
        if (!game.history().length) continue;
        const ok = saveGame({ id: uid(), pgn: game.pgn(), date: headers.Date && headers.Date !== '????.??.??' ? new Date(headers.Date.replaceAll('.', '-')).toISOString() : new Date().toISOString(), result: headers.Result || '*', reason: '', mode: 'Imported', plies: game.history().length, userColor: null, white: headers.White || 'White', black: headers.Black || 'Black' });
        if (ok) added++;
      } catch { /* skip unreadable game */ }
    }
    toast(added ? `Imported ${added} game${added === 1 ? '' : 's'}` : 'No readable games found');
    render();
  }

  render();
  return () => {};
}
