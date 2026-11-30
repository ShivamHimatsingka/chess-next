// Settings: profile, board look, sounds and behaviour.
import { Chess } from '../../vendor/chess.js';
import { Board, pieceHtml } from '../board.js';
import { PIECE_SETS } from '../pieces.js';
import { settings, updateSettings, BOARD_THEMES } from '../store.js';
import { play } from '../sound.js';
import { $, esc, toast, modal } from '../util.js';
import { account, logout, changePassword, deleteAccount, setUsername, sendPasswordReset } from '../account.js';
import { backend } from '../backend.js';
import { openAuthDialog } from '../auth-ui.js';

export function mount(root) {
  const toggle = (key, label, hint = '') => `<label class="setting"><span><strong>${label}</strong>${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" data-key="${key}" ${settings[key] ? 'checked' : ''}/></label>`;
  root.innerHTML = `
    <div class="page-head"><h1>Settings</h1></div>
    <div class="settings-grid">
      <div class="card"><div class="panel-title">Profile</div>
        <label class="setting stack"><strong>Display name</strong><input id="nameInput" maxlength="24" value="${esc(settings.name)}" placeholder="Guest" ${account.user && !backend.features.username ? 'disabled' : ''}/>${account.user ? `<small class="muted">${backend.features.username ? 'Your public username (3–20 letters, numbers or underscores).' : 'Your display name is your account username.'}</small>` : ''}</label>
        <label class="setting"><span><strong>Appearance</strong></span><select data-key="appearance"><option value="dark">Dark</option><option value="light">Light</option></select></label></div>
      <div class="card"><div class="panel-title">Board</div>
        <div class="theme-row" id="themes">${Object.entries(BOARD_THEMES).map(([key, theme]) => `<button class="theme-swatch ${settings.board === key ? 'selected' : ''}" data-theme="${key}" title="${theme.label}"><i style="background:${theme.light}"></i><i style="background:${theme.dark}"></i><i style="background:${theme.dark}"></i><i style="background:${theme.light}"></i></button>`).join('')}</div>
        <div class="panel-subtitle">Piece set</div>
        <div class="set-grid" id="sets">${Object.entries(PIECE_SETS).map(([key, set]) => `<button class="set-card ${settings.pieces === key ? 'selected' : ''}" data-set="${key}" aria-label="${set.label}"><span class="set-preview">${[['w', 'k'], ['w', 'q'], ['w', 'n'], ['b', 'r'], ['b', 'b'], ['b', 'p']].map(([color, type]) => pieceHtml({ color, type }, '', key)).join('')}</span><span>${set.label}</span></button>`).join('')}</div>
        <div class="board-holder preview"><div id="preview"></div></div>
        ${toggle('coordinates', 'Show coordinates')}${toggle('highlights', 'Highlight last move')}${toggle('legalMoves', 'Show legal moves')}${toggle('animation', 'Animate moves')}${toggle('autoQueen', 'Always promote to queen', 'Skip the promotion picker')}${toggle('bestMoveArrows', 'Show best-move arrows', 'In analysis and review')}</div>
      <div class="card"><div class="panel-title">Sound &amp; play</div>
        ${toggle('sound', 'Sound effects')}
        <label class="setting stack"><strong>Volume</strong><input type="range" min="0" max="1" step="0.05" id="volume" value="${settings.volume}"/></label>
        ${toggle('confirmResign', 'Confirm before resigning')}
        <div class="controls"><button class="btn" id="testSound">🔊 Test sound</button></div></div>
      <div class="card" id="accountCard"><div class="panel-title">Account</div>${account.user
        ? `<p>Signed in as <strong>${esc(account.user.username)}</strong>.<br/><span class="muted small">Your games, ratings and progress sync across devices.</span></p>
           <div class="controls">${backend.features.password ? '<button class="btn" id="pwBtn">Change password</button>' : ''}${backend.authMethod?.() === 'password' ? '<button class="btn" id="resetBtn">Email me a password reset</button>' : ''}<button class="btn" id="outBtn">Sign out</button><button class="btn" id="delBtn">Delete account</button></div>`
        : `<p class="muted">You are playing as a guest. ${backend.kind === 'none' ? 'Accounts are not set up on this site, so your progress is saved in this browser only.' : 'Sign in to save progress across devices, play rated games and appear on the leaderboard.'}</p>${backend.kind === 'none' ? '' : '<div class="controls"><button class="btn btn-green" id="inBtn">Sign in / Create account</button></div>'}`}</div>
      <div class="card"><div class="panel-title">Your data</div><p class="muted">Games, ratings and progress are stored only in this browser.</p>
        <div class="controls"><button class="btn" id="resetData">Reset all local data</button></div></div>
    </div>`;
  $('[data-key="appearance"]', root).value = settings.appearance;
  const board = new Board($('#preview', root), { interactive: false });
  const showPreview = () => {
    const game = new Chess();
    for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']) game.move(san);
    board.setPosition(game, { lastMove: { from: 'f1', to: 'b5' } });
  };
  showPreview();
  root.addEventListener('change', event => {
    const key = event.target.dataset?.key;
    if (!key) return;
    updateSettings({ [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value });
    showPreview();
  });
  $('#nameInput', root).addEventListener('input', event => { if (!account.user) updateSettings({ name: event.target.value.trim().slice(0, 24) || 'Guest' }); });
  if (account.user && backend.features.username) {
    $('#nameInput', root).addEventListener('change', async event => {
      try { await setUsername(event.target.value); toast('Username updated'); } catch (error) { toast(error.message); event.target.value = account.user.username; }
    });
  }
  $('#volume', root).addEventListener('input', event => updateSettings({ volume: Number(event.target.value) }));
  $('#themes', root).addEventListener('click', event => {
    const button = event.target.closest('[data-theme]');
    if (!button) return;
    updateSettings({ board: button.dataset.theme });
    root.querySelectorAll('.theme-swatch').forEach(item => item.classList.toggle('selected', item === button));
  });
  $('#sets', root).addEventListener('click', event => {
    const button = event.target.closest('[data-set]');
    if (!button) return;
    updateSettings({ pieces: button.dataset.set });
    root.querySelectorAll('.set-card').forEach(item => item.classList.toggle('selected', item === button));
    showPreview();
  });
  $('#inBtn', root)?.addEventListener('click', () => openAuthDialog('login'));
  $('#outBtn', root)?.addEventListener('click', () => logout());
  $('#pwBtn', root)?.addEventListener('click', async () => {
    const result = await passwordDialog();
    if (!result) return;
    try { await changePassword(result.current, result.next); toast('Password changed'); } catch (error) { toast(error.message); }
  });
  $('#resetBtn', root)?.addEventListener('click', async () => { try { await sendPasswordReset(backend.userEmail()); toast('Reset email sent'); } catch (error) { toast(error.message); } });
  $('#delBtn', root)?.addEventListener('click', async () => {
    let secret = true;
    if (backend.features.password || backend.authMethod?.() === 'password') {
      secret = await askPassword('Delete your account?', 'This permanently deletes your account and synced data. Enter your password to confirm.');
    } else if (!(await modal({ title: 'Delete your account?', body: '<p class="muted">This permanently deletes your account and synced data. You will be asked to confirm with Google.</p>', buttons: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }] }))) secret = null;
    if (!secret) return;
    try { await deleteAccount(secret === true ? undefined : secret); } catch (error) { toast(error.message); }
  });
  $('#testSound', root).addEventListener('click', () => { play('capture'); setTimeout(() => play('check'), 250); });
  $('#resetData', root).addEventListener('click', () => {
    if (!confirm('Delete all games, ratings and progress stored in this browser?')) return;
    Object.keys(localStorage).filter(key => key.startsWith('chess-next-')).forEach(key => localStorage.removeItem(key));
    toast('Local data cleared');
    setTimeout(() => location.reload(), 600);
  });
  return () => board.destroy();
}

async function askPassword(title, text) {
  const value = await modal({
    title,
    body: `<p class="muted">${esc(text)}</p><label class="field"><span>Password</span><input id="pwAsk" type="password" autocomplete="current-password"/></label>`,
    buttons: [{ label: 'Cancel', value: null }, { label: 'Confirm', value: true, primary: true }],
    read: root => root.querySelector('#pwAsk').value || null,
  });
  return value || null;
}

async function passwordDialog() {
  const values = await modal({
    title: 'Change password',
    body: '<label class="field"><span>Current password</span><input id="pwOld" type="password" autocomplete="current-password"/></label><label class="field"><span>New password (8+ characters)</span><input id="pwNew" type="password" autocomplete="new-password"/></label>',
    buttons: [{ label: 'Cancel', value: null }, { label: 'Change', value: true, primary: true }],
    read: root => ({ current: root.querySelector('#pwOld').value, next: root.querySelector('#pwNew').value }),
  });
  return values && typeof values === 'object' ? values : null;
}
