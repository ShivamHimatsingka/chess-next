// News: links to established chess publishers (no articles are copied).
import { esc } from '../util.js';

const SOURCES = [
  { name: 'Chess.com News', cat: 'events', label: 'Tournaments · match coverage', text: 'Tournament reports, recaps, interviews and stories.', url: 'https://www.chess.com/news' },
  { name: 'FIDE News', cat: 'official', label: 'Official · federation', text: 'Announcements, championship updates and results.', url: 'https://www.fide.com/news' },
  { name: 'FIDE Calendar', cat: 'events', label: 'Events · calendar', text: 'Upcoming international events.', url: 'https://calendar.fide.com/' },
  { name: 'Lichess Blog', cat: 'community', label: 'Community · product', text: 'Open-source chess news from the Lichess team.', url: 'https://lichess.org/blog' },
  { name: 'Chess.com Articles', cat: 'community', label: 'Features · players', text: 'Long-form features and chess culture.', url: 'https://www.chess.com/articles' },
  { name: 'TWIC', cat: 'events', label: 'Weekly · games', text: 'The Week in Chess: weekly results and games.', url: 'https://theweekinchess.com/' },
];

export function mount(root) {
  let filter = 'all', query = '';
  function render() {
    const list = SOURCES.filter(source => (filter === 'all' || source.cat === filter) && `${source.name} ${source.label} ${source.text}`.toLowerCase().includes(query));
    root.innerHTML = `
      <div class="page-head"><h1>News</h1><p class="muted">Follow the chess world at the source. CHESS NEXT links out and does not republish articles.</p></div>
      <div class="toolbar"><div class="seg">${['all', 'events', 'official', 'community'].map(f => `<button class="${filter === f ? 'selected' : ''}" data-f="${f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</div><input type="search" id="q" placeholder="Find a source" value="${esc(query)}"/></div>
      <div class="cards">${list.map(source => `<a class="card news-card" href="${source.url}" target="_blank" rel="noopener noreferrer"><small class="tag">${esc(source.label)}</small><h3>${esc(source.name)}</h3><p class="muted">${esc(source.text)}</p><span class="link">Open ↗</span></a>`).join('') || '<div class="muted">No sources match.</div>'}</div>`;
    root.querySelectorAll('[data-f]').forEach(button => button.addEventListener('click', () => { filter = button.dataset.f; render(); }));
    const input = root.querySelector('#q');
    input.addEventListener('input', event => { query = event.target.value.trim().toLowerCase(); const pos = event.target.selectionStart; render(); const next = root.querySelector('#q'); next.focus(); next.setSelectionRange(pos, pos); });
  }
  render();
  return () => {};
}
