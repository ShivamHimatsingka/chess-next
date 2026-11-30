// Small DOM and formatting helpers shared by every page.

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Parse an HTML string into a single element. */
export function html(markup) {
  const template = document.createElement('template');
  template.innerHTML = markup.trim();
  return template.content.firstElementChild;
}

/** Escape text for safe insertion into an HTML string. */
export function esc(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

/** Format milliseconds as a chess clock: 1:05, or 0:07.3 when under ten seconds. */
export function formatClock(ms) {
  ms = Math.max(0, ms);
  if (ms < 10000) return `0:${(Math.floor(ms / 100) / 10).toFixed(1).padStart(4, '0')}`;
  const total = Math.ceil(ms / 1000), hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), seconds = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function timeControlLabel(base, inc) {
  if (!base) return 'Untimed';
  const minutes = base / 60000;
  return `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)}${inc ? ` | ${inc / 1000}` : ' min'}`;
}

/** Chess.com-style speed category from base minutes and increment seconds. */
export function categoryFor(base, inc) {
  if (!base) return 'untimed';
  const estimate = base / 1000 + 40 * (inc / 1000);
  return estimate < 180 ? 'bullet' : estimate < 600 ? 'blitz' : estimate < 1800 ? 'rapid' : 'classical';
}

export const sideName = color => (color === 'w' ? 'White' : 'Black');
export const other = color => (color === 'w' ? 'b' : 'w');

export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2400);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for non-secure contexts where the async clipboard API is unavailable.
    const area = Object.assign(document.createElement('textarea'), { value: text });
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    area.remove();
    return ok;
  }
}

export function downloadFile(name, content, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** A modal dialog resolved with the clicked button's value. */
/** `read(root)` runs before the dialog closes when the primary button is pressed; its return value resolves the promise. */
export function modal({ title, body = '', buttons = [{ label: 'OK', value: true, primary: true }], className = '', read = null }) {
  return new Promise(resolve => {
    const root = html(`<div class="modal-backdrop"><div class="modal ${className}" role="dialog" aria-modal="true"><h2>${esc(title)}</h2><div class="modal-body">${body}</div><div class="modal-actions"></div></div></div>`);
    const actions = $('.modal-actions', root);
    const close = value => { root.remove(); document.removeEventListener('keydown', onKey); resolve(value); };
    const onKey = event => { if (event.key === 'Escape') close(null); };
    buttons.forEach(({ label, value, primary }) => {
      const button = html(`<button class="btn ${primary ? 'btn-green' : ''}">${esc(label)}</button>`);
      button.addEventListener('click', () => close(primary && read ? read(root) : value));
      actions.append(button);
    });
    root.addEventListener('pointerdown', event => { if (event.target === root) close(null); });
    document.addEventListener('keydown', onKey);
    document.body.append(root);
    actions.querySelector('.btn-green, .btn')?.focus();
  });
}
