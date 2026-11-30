// App shell: hash router, sidebar, theme.
import { applySettings, settings, updateSettings } from './store.js';
import { $, $$, toast } from './util.js';
import { onlineClient, socialClient } from './online.js';
import { refresh as refreshAccount, account } from './account.js';
import { initBackend, backend } from './backend.js';
import { renderAccountChip } from './auth-ui.js';

const ROUTES = {
  home: { title: 'Home', load: () => import('./pages/home.js') },
  play: { title: 'Play', load: () => import('./pages/play.js') },
  puzzles: { title: 'Puzzles', load: () => import('./pages/puzzles.js') },
  learn: { title: 'Learn', load: () => import('./pages/learn.js') },
  academy: { title: 'Openings Academy', load: () => import('./pages/academy.js') },
  openings: { title: 'Openings', load: () => import('./pages/openings.js') },
  vision: { title: 'Vision', load: () => import('./pages/vision.js') },
  analysis: { title: 'Analysis', load: () => import('./pages/analysis.js') },
  review: { title: 'Game Review', load: () => import('./pages/review.js') },
  history: { title: 'History', load: () => import('./pages/history.js') },
  friends: { title: 'Friends', load: () => import('./pages/friends.js') },
  live: { title: 'Live', load: () => import('./pages/live.js') },
  forum: { title: 'Forum', load: () => import('./pages/forum.js') },
  clubs: { title: 'Clubs', load: () => import('./pages/clubs.js') },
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

/** Friends and Live only exist when the backend supports them; a badge shows new requests and invites. */
function setupSocial() {
  const available = Boolean(backend.features.social);
  $$('.social-only').forEach(item => { item.hidden = !available; });
  if (!available) return;
  const refreshBadge = () => {
    const client = socialClient(), count = client?.notifications || 0, badge = $('#friendsBadge');
    if (badge) { badge.textContent = String(count); badge.hidden = count === 0; }
  };
  const start = () => {
    const client = socialClient();
    if (!account.user || !client || client.started) return;
    client.start();
    client.addEventListener('update', refreshBadge);
    refreshBadge();
  };
  start();
  account.addEventListener('change', start);
  onlineClient().addEventListener('matched', () => toast('A game has started — open Play to join it'));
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
      setupSocial();
      onlineClient().addEventListener('online-count', event => { const el = $('#onlineCount'); if (el) el.textContent = `${event.detail.players} online`; });
      navigate();
    });
}

// Offline support (needs https or localhost).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

init();
