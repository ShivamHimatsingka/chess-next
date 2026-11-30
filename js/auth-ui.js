// Sign-in dialog and the account chip in the sidebar. Adapts to the active backend:
// Google sign-in (Firebase), username + password (Node server), or neither (guest-only site).
import { account, login, register, logout, signInWithGoogle, signInWithEmail, registerWithEmail, sendPasswordReset } from './account.js';
import { backend } from './backend.js';
import { $, esc, html, toast } from './util.js';

const GOOGLE_LOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.5l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.200.8-4.700l-7.900-6.100C.9 16.400 0 20.100 0 24s.9 7.600 2.600 10.800l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.500-5.800c-2.100 1.400-4.800 2.300-8.400 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/></svg>';

export function openAuthDialog(initialTab = 'login') {
  let tab = initialTab;
  const features = backend.features;
  const root = html('<div class="modal-backdrop"><div class="modal auth" role="dialog" aria-modal="true" aria-label="Sign in"></div></div>');
  const box = $('.modal', root);
  const close = () => { root.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = event => { if (event.key === 'Escape') close(); };

  function render(error = '') {
    if (!features.google && !features.password && !features.email) {
      box.innerHTML = `<div class="auth-brand">♞ CHESS NEXT</div><h2>Accounts aren’t set up here</h2>
        <p class="muted">This copy of the site has no account service connected, so you’re playing as a guest. Everything except online games and cloud sync still works, and your progress is saved in this browser.</p>
        <p class="muted small">Site owner: see <b>FIREBASE_SETUP.md</b> to switch on Google sign-in.</p>
        <button class="btn btn-green btn-xl" id="authCancel">OK</button>`;
      $('#authCancel', box).onclick = close;
      return;
    }
    const signup = tab === 'register';
    box.innerHTML = `
      <div class="auth-brand">♞ CHESS NEXT</div>
      ${features.google ? `<button class="btn btn-xl google-btn" id="googleBtn" type="button">${GOOGLE_LOGO}<span>Continue with Google</span></button>` : ''}
      ${features.google && (features.password || features.email) ? '<div class="or"><span>or</span></div>' : ''}
      ${features.email ? `
        <div class="tabs"><button class="${signup ? '' : 'selected'}" data-tab="login">Sign in</button><button class="${signup ? 'selected' : ''}" data-tab="register">Create account</button></div>
        <form id="emailForm" novalidate>
          <label class="field"><span>Email</span><input name="email" type="email" autocomplete="email" required autocapitalize="none" spellcheck="false"/></label>
          ${signup ? '<label class="field"><span>Username (shown to other players)</span><input name="username" autocomplete="nickname" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+" autocapitalize="none" spellcheck="false"/></label>' : ''}
          <label class="field"><span>Password</span><input name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6"/></label>
          <button class="btn btn-green btn-xl" type="submit">${signup ? 'Create account' : 'Sign in'}</button>
          ${signup ? '' : '<button class="link-btn" type="button" id="forgotBtn">Forgot password?</button>'}
        </form>` : ''}
      ${features.password ? `
        <div class="tabs"><button class="${signup ? '' : 'selected'}" data-tab="login">Sign in</button><button class="${signup ? 'selected' : ''}" data-tab="register">Create account</button></div>
        <form id="authForm" autocomplete="on" novalidate>
          <label class="field"><span>Username</span><input name="username" autocomplete="username" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]+" autocapitalize="none" spellcheck="false"/></label>
          <label class="field"><span>Password</span><input name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="8"/></label>
          ${signup ? '<label class="field"><span>Confirm password</span><input name="confirm" type="password" autocomplete="new-password" required/></label><p class="muted small">3–20 letters, numbers or underscores. Password: at least 8 characters.</p>' : ''}
          <button class="btn btn-green btn-xl" type="submit">${signup ? 'Create account' : 'Sign in'}</button>
        </form>` : ''}
      <div class="bad auth-error" role="alert">${esc(error)}</div>
      <p class="muted small">Your games, ratings and lesson progress sync across devices. We only receive your name and profile picture${features.google ? ' from Google' : ''}.</p>
      <button class="btn" type="button" id="authCancel">Continue as guest</button>`;
    $('.tabs', box)?.addEventListener('click', event => { const button = event.target.closest('[data-tab]'); if (button) { tab = button.dataset.tab; render(); } });
    $('#authCancel', box).onclick = close;
    $('#googleBtn', box)?.addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try { await signInWithGoogle(); close(); toast(`Welcome, ${account.user.username}!`); } catch (error) { render(error.message); }
    });
    const emailForm = $('#emailForm', box);
    if (emailForm) emailForm.onsubmit = async event => {
      event.preventDefault();
      const data = new FormData(emailForm), email = String(data.get('email') || '').trim(), password = String(data.get('password') || '');
      const submit = $('button[type=submit]', box);
      submit.disabled = true;
      submit.textContent = 'Please wait…';
      try {
        if (signup) await registerWithEmail(email, password, String(data.get('username') || '')); else await signInWithEmail(email, password);
        close();
        toast(`Welcome, ${account.user.username}!`);
      } catch (error) { render(error.message); }
    };
    $('#forgotBtn', box)?.addEventListener('click', async () => {
      const email = String(new FormData(emailForm).get('email') || '').trim();
      if (!email) { render('Enter your email first, then press “Forgot password?”.'); return; }
      try { await sendPasswordReset(email); render(''); toast('Password reset email sent'); } catch (error) { render(error.message); }
    });
    const form = $('#authForm', box);
    if (form) form.onsubmit = async event => {
      event.preventDefault();
      const data = new FormData(form), username = String(data.get('username') || '').trim(), password = String(data.get('password') || '');
      if (signup && password !== data.get('confirm')) { render('Passwords do not match.'); return; }
      const submit = $('button[type=submit]', box);
      submit.disabled = true;
      submit.textContent = 'Please wait…';
      try {
        if (signup) await register(username, password); else await login(username, password);
        close();
        toast(`Welcome, ${username}!`);
      } catch (error) { render(error.message); }
    };
    $('input', box)?.focus();
  }

  root.addEventListener('pointerdown', event => { if (event.target === root) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(root);
  render();
}

export function renderAccountChip() {
  const host = $('#accountChip');
  if (!host) return;
  const user = account.user;
  if (!user) {
    if (backend.kind === 'none') { host.innerHTML = '<span class="muted small">Guest · saved in this browser</span>'; return; }
    host.innerHTML = '<button class="btn btn-green small" id="signInBtn">Sign in / Sign up</button>';
    $('#signInBtn', host).onclick = () => openAuthDialog('login');
    return;
  }
  const avatar = user.photo ? `<img class="avatar-img" src="${esc(user.photo)}" alt="" referrerpolicy="no-referrer"/>` : `<span class="avatar">${esc(user.username[0].toUpperCase())}</span>`;
  host.innerHTML = `<a class="account-chip" href="#profile" title="Your profile">${avatar}<span class="account-name">${esc(user.username)}</span></a><button class="btn small" id="signOutBtn" aria-label="Sign out" title="Sign out">⏻</button>`;
  $('#signOutBtn', host).onclick = () => logout();
}

account.addEventListener('change', renderAccountChip);
