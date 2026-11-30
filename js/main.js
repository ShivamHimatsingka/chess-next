// App shell: hash router, sidebar, theme.
import { applySettings, settings, updateSettings } from './store.js';
import { $, $$, toast } from './util.js';
import { onlineClient } from './online.js';
import { refresh as refreshAccount } from './account.js';
import { initBackend } from './backend.js';
import { renderAccountChip } from './auth-ui.js';

const ROUTES = {
  home: { title: 'Home', load: () => import('./pages/home.js') },
  play: { title: 'Play', load: () => import('./pages/play.js') },
  puzzles: { title: 'Puzzles', load: () => import('./pages/puzzles.js') },
  learn: { title: 'Learn', load: () => import('./pages/learn.js') },
  openings: { title: 'Openings', load: () => import('./pages/openings.js') },
  vision: { title: 'Vision', load: () => import('./pages/vision.js') },
  analysis: { title: 'Analysis', load: () => import('./pages/analysis.js') },
  review: { title: 'Game Review', load: () => import('./pages/review.js') },
  history: { title: 'History', load: () => import('./pages/history.js') },
  profile: { title: 'Profile', load: () => import('./pages/profile.js') },
  tournaments: { title: 'Tournaments', load: () => import('./pages/tournaments.js') },
  news: { title: 'News', load: () => import('./pages/news.js') },
  settings: { title: 'Settings', load: () => import('./pages/settings.js') },
};
// Old bookmarks from the previous version.
const ALIASES = { online: 'play', coach: 'analysis', gambits: 'openings', 'opening-trainer': 'openings', repertoire: 'openings', database: 'history', progress: 'profile' };

let cleanup = null, navToken = 0;

function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0] || 'home';
  const name = ALIASES[raw] || raw;
  return ROUTES[name] ? name : 'home';
}

async function navigate() {
  const name = currentRoute(), token = ++navToken;
  const view = $('#view');
  cleanup?.();
  cleanup = null;
  view.replaceChildren();
  view.className = `view page-${name}`;
  $$('.nav-item, .bottom-nav a').forEach(item => item.classList.toggle('active', item.dataset.route === name));
  document.title = `${ROUTES[name].title} · CHESS NEXT`;
  $('#sidebar').classList.remove('open');
  try {
    const module = await ROUTES[name].load();
    if (token !== navToken) return;
    cleanup = module.mount(view) || null;
    window.scrollTo(0, 0);
  } catch (error) {
    console.error(error);
    view.innerHTML = `<div class="card empty"><h3>Something went wrong loading this page</h3><p class="muted">${String(error.message || error).replace(/[<>&]/g, '')}</p><a class="btn btn-green" href="#home">Back home</a></div>`;
  }
}

function init() {
  applySettings();
  $('#themeToggle').addEventListener('click', () => updateSettings({ appearance: settings.appearance === 'light' ? 'dark' : 'light' }));
  $('#menuToggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#moreBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  document.addEventListener('pointerdown', event => { if (!event.target.closest('#sidebar, #menuToggle, #moreBtn')) $('#sidebar').classList.remove('open'); });
  $('#navSearch').addEventListener('input', event => {
    const query = event.target.value.trim().toLowerCase();
    $$('.nav-item').forEach(item => { item.hidden = Boolean(query) && !item.textContent.toLowerCase().includes(query); });
  });
  window.addEventListener('keydown', event => {
    if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) { event.preventDefault(); $('#navSearch').focus(); }
  });
  window.addEventListener('hashchange', navigate);
  renderAccountChip();
  // Learn who is signed in before the first page renders (but never wait long).
  initBackend()
    .then(() => Promise.race([refreshAccount(), new Promise(resolve => setTimeout(resolve, 4000))]))
    .finally(() => {
      renderAccountChip();
      onlineClient().addEventListener('online-count', event => { const el = $('#onlineCount'); if (el) el.textContent = `${event.detail.players} online`; });
      navigate();
    });
}

init();
