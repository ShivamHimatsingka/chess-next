// Accounts: registration, login (scrypt-hashed passwords, HttpOnly session cookie),
// per-user data sync, server-side ratings for online games, public profiles, leaderboard.
// Storage is a single JSON file under data/ (written atomically).
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scryptAsync = promisify(scrypt);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : resolve(root, 'data');
const DATA_FILE = resolve(DATA_DIR, 'accounts.json');

const SESSION_DAYS = 30;
const COOKIE = 'cn_session';
const CATEGORIES = ['bullet', 'blitz', 'rapid', 'classical'];
const START_RATING = 800;
const MAX_BLOB = 2_000_000;

let db = { users: {}, sessions: {} };
let saveTimer = null;
let loaded = null;

function load() {
  loaded ||= (async () => {
    try { db = JSON.parse(await readFile(DATA_FILE, 'utf8')); } catch { /* first run */ }
    db.users ||= {};
    db.sessions ||= {};
    const now = Date.now();
    for (const [key, session] of Object.entries(db.sessions)) if (session.expires < now) delete db.sessions[key];
  })();
  return loaded;
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await mkdir(DATA_DIR, { recursive: true });
      const tmp = `${DATA_FILE}.tmp`;
      await writeFile(tmp, JSON.stringify(db), { mode: 0o600 });
      await rename(tmp, DATA_FILE);
    } catch (error) { console.error('Could not save accounts:', error.message); }
  }, 300);
}

/** Flush pending writes (used on shutdown and in tests). */
export async function flushAccounts() {
  clearTimeout(saveTimer);
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(db), { mode: 0o600 });
}

const key = name => String(name).toLowerCase();
const hashToken = token => createHash('sha256').update(token).digest('hex');
const publicRatings = user => Object.fromEntries(CATEGORIES.map(cat => [cat, user.ratings?.[cat] || { value: START_RATING, games: 0 }]));

function profile(user) {
  return { username: user.username, joined: user.created, ratings: publicRatings(user) };
}

async function hashPassword(password, salt = randomBytes(16)) {
  const derived = await scryptAsync(password, salt, 64);
  return { salt: salt.toString('hex'), hash: derived.toString('hex') };
}

async function verifyPassword(password, record) {
  const derived = await scryptAsync(password, Buffer.from(record.salt, 'hex'), 64);
  const expected = Buffer.from(record.hash, 'hex');
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

// ---------- rate limiting ----------
const attempts = new Map();
function limited(bucket, max, windowMs) {
  const now = Date.now(), entry = attempts.get(bucket);
  if (!entry || entry.reset < now) { attempts.set(bucket, { count: 1, reset: now + windowMs }); return false; }
  entry.count++;
  return entry.count > max;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k); }, 600000).unref();

// ---------- helpers ----------
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

function cookieHeader(token, maxAgeSeconds) {
  return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function readJson(req, limit = 100_000) {
  if (!String(req.headers['content-type'] || '').includes('application/json')) throw new HttpError(415, 'Send JSON');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Request too large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw new HttpError(400, 'Invalid JSON'); }
}

/** The signed-in user record for a request, or null. */
export async function userFromReq(req) {
  await load();
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  const session = db.sessions[hashToken(token)];
  if (!session || session.expires < Date.now()) return null;
  return db.users[session.user] || null;
}

async function startSession(res, user) {
  const token = randomBytes(32).toString('hex');
  db.sessions[hashToken(token)] = { user: key(user.username), expires: Date.now() + SESSION_DAYS * 86400000 };
  scheduleSave();
  return cookieHeader(token, SESSION_DAYS * 86400);
}

function validateUsername(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(name)) throw new HttpError(400, 'Username must be 3–20 letters, numbers or underscores.');
}
function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new HttpError(400, 'Password must be at least 8 characters.');
}

// ---------- ratings for online games ----------
export function currentRating(user, category) {
  return user?.ratings?.[category]?.value ?? START_RATING;
}

/** Apply an Elo result between two accounts. score is White's score (1, 0.5, 0). Returns {w:{before,after}, b:{...}}. */
export function applyOnlineResult(whiteName, blackName, category, score) {
  const white = db.users[key(whiteName)], black = db.users[key(blackName)];
  if (!white || !black || !CATEGORIES.includes(category)) return null;
  const entry = user => (user.ratings ||= {})[category] ||= { value: START_RATING, games: 0 };
  const w = entry(white), b = entry(black), result = {};
  const expectedW = 1 / (1 + 10 ** ((b.value - w.value) / 400));
  const kFor = games => (games < 20 ? 40 : 24);
  result.w = { before: w.value };
  result.b = { before: b.value };
  w.value = Math.max(100, Math.round(w.value + kFor(w.games) * (score - expectedW)));
  b.value = Math.max(100, Math.round(b.value + kFor(b.games) * ((1 - score) - (1 - expectedW))));
  w.games++; b.games++;
  result.w.after = w.value;
  result.b.after = b.value;
  scheduleSave();
  return result;
}

// ---------- HTTP ----------
export async function handleAccounts(req, res, url) {
  if (!url.pathname.startsWith('/api/account/')) return false;
  await load();
  const route = url.pathname.slice('/api/account/'.length);
  const ip = req.socket.remoteAddress || 'unknown';
  try {
    if (req.method === 'GET') {
      if (route === 'me') {
        const user = await userFromReq(req);
        return send(res, 200, { user: user ? profile(user) : null }), true;
      }
      if (route === 'data') {
        const user = await userFromReq(req);
        if (!user) throw new HttpError(401, 'Sign in first');
        return send(res, 200, { data: user.blob || null }), true;
      }
      if (route === 'user') {
        const user = db.users[key(url.searchParams.get('name') || '')];
        if (!user) throw new HttpError(404, 'No such player');
        return send(res, 200, { user: profile(user), games: user.blob?.games?.length || 0 }), true;
      }
      if (route === 'leaderboard') {
        const cat = CATEGORIES.includes(url.searchParams.get('cat')) ? url.searchParams.get('cat') : 'blitz';
        const rows = Object.values(db.users)
          .map(user => ({ username: user.username, rating: publicRatings(user)[cat] }))
          .filter(row => row.rating.games > 0)
          .sort((a, b) => b.rating.value - a.rating.value)
          .slice(0, 25)
          .map(row => ({ username: row.username, rating: row.rating.value, games: row.rating.games }));
        return send(res, 200, { category: cat, rows }), true;
      }
      throw new HttpError(404, 'Unknown endpoint');
    }
    if (req.method !== 'POST') throw new HttpError(405, 'Use GET or POST');

    if (route === 'register') {
      if (limited(`reg:${ip}`, 20, 3600000)) throw new HttpError(429, 'Too many sign-ups. Try again later.');
      const { username, password } = await readJson(req);
      validateUsername(username);
      validatePassword(password);
      if (db.users[key(username)]) throw new HttpError(409, 'That username is taken.');
      const user = { username, ...(await hashPassword(password)), created: Date.now(), ratings: {}, blob: null };
      db.users[key(username)] = user;
      const cookie = await startSession(res, user);
      return send(res, 200, { user: profile(user) }, { 'Set-Cookie': cookie }), true;
    }
    if (route === 'login') {
      const { username, password } = await readJson(req);
      if (limited(`login:${ip}`, 15, 600000) || limited(`login:${key(username || '')}`, 8, 600000)) throw new HttpError(429, 'Too many attempts. Wait a few minutes.');
      const user = db.users[key(username || '')];
      // Always run a hash so timing does not reveal whether the username exists.
      const ok = user ? await verifyPassword(String(password || ''), user) : (await hashPassword(String(password || 'x')), false);
      if (!ok) throw new HttpError(401, 'Wrong username or password.');
      const cookie = await startSession(res, user);
      return send(res, 200, { user: profile(user) }, { 'Set-Cookie': cookie }), true;
    }
    if (route === 'logout') {
      const token = parseCookies(req)[COOKIE];
      if (token) { delete db.sessions[hashToken(token)]; scheduleSave(); }
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', 0) }), true;
    }

    const user = await userFromReq(req);
    if (!user) throw new HttpError(401, 'Sign in first');
    if (route === 'sync') {
      const body = await readJson(req, MAX_BLOB);
      if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) throw new HttpError(400, 'Invalid data');
      // Keep one older copy (at most one per hour) so a bad client sync can be recovered by hand.
      if (user.blob && (!user.blobBackupAt || Date.now() - user.blobBackupAt > 3600000)) { user.blobBackup = user.blob; user.blobBackupAt = Date.now(); }
      user.blob = body.data;
      user.updated = Date.now();
      scheduleSave();
      return send(res, 200, { ok: true }), true;
    }
    if (route === 'password') {
      const { current, next } = await readJson(req);
      if (limited(`pw:${key(user.username)}`, 8, 600000)) throw new HttpError(429, 'Too many attempts.');
      if (!(await verifyPassword(String(current || ''), user))) throw new HttpError(401, 'Current password is wrong.');
      validatePassword(next);
      Object.assign(user, await hashPassword(next));
      // Sign out every other device.
      const keep = hashToken(parseCookies(req)[COOKIE]);
      for (const token of Object.keys(db.sessions)) if (db.sessions[token].user === key(user.username) && token !== keep) delete db.sessions[token];
      scheduleSave();
      return send(res, 200, { ok: true }), true;
    }
    if (route === 'delete') {
      const { password } = await readJson(req);
      if (!(await verifyPassword(String(password || ''), user))) throw new HttpError(401, 'Password is wrong.');
      delete db.users[key(user.username)];
      for (const token of Object.keys(db.sessions)) if (db.sessions[token].user === key(user.username)) delete db.sessions[token];
      scheduleSave();
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', 0) }), true;
    }
    throw new HttpError(404, 'Unknown endpoint');
  } catch (error) {
    send(res, error.status || 500, { error: error.status ? error.message : 'Server error' });
    if (!error.status) console.error(error);
  }
  return true;
}
