// Exercises sw.js against fake Cache/fetch objects.   node scripts/test-sw.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
let failed = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) failed++; };

const stores = new Map(); let online = true; const network = new Map([['http://app.test/precache.json', JSON.stringify({ files: ['index.html', 'js/main.js'] })], ['http://app.test/index.html', '<html>'], ['http://app.test/js/main.js', 'main'], ['http://app.test/extra.js', 'extra']]);
class FakeResponse { constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.ok = this.status === 200; } clone() { return new FakeResponse(this.body, { status: this.status }); } async json() { return JSON.parse(this.body); } }
class FakeRequest { constructor(url, init = {}) { this.url = new URL(url, 'http://app.test/').href; this.method = init.method || 'GET'; this.mode = init.mode || 'cors'; } }
const fetchFn = async req => { const url = typeof req === 'string' ? new URL(req, 'http://app.test/').href : req.url; if (!online) throw new Error('offline'); if (!network.has(url)) return new FakeResponse('nf', { status: 404 }); return new FakeResponse(network.get(url)); };
const caches = { async open(name) { if (!stores.has(name)) stores.set(name, new Map()); const s = stores.get(name); return { async addAll(reqs) { for (const r of reqs) { const res = await fetchFn(r); s.set(r.url, res); } }, async put(r, res) { s.set(r.url, res); }, async match(r) { const url = typeof r === 'string' ? new URL(r, 'http://app.test/').href : r.url; return s.get(url) || s.get(url.split('?')[0]); } }; }, async keys() { return [...stores.keys()]; }, async delete(k) { stores.delete(k); } };
const handlers = {};
const self = { location: new URL('http://app.test/sw.js'), addEventListener: (t, fn) => { handlers[t] = fn; }, skipWaiting() {}, clients: { claim: async () => {} } };
vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), { self, caches, fetch: fetchFn, Request: FakeRequest, Response: FakeResponse, URL });
const run = async (type, req) => { let p; const event = { request: req, waitUntil: q => { p = q; }, respondWith: q => { p = q; } }; handlers[type](event); return p ? await p : undefined; };

await run('install'); const cache = stores.get('chess-next-v1');
ok(cache.size === 2 && cache.has('http://app.test/index.html') && cache.has('http://app.test/js/main.js'), 'install precaches every file in precache.json');
let res = await run('fetch', new FakeRequest('extra.js')); ok(res.body === 'extra', 'online: served from the network');
ok(cache.has('http://app.test/extra.js'), 'online: response is cached for later');
network.set('http://app.test/js/main.js', 'main v2'); res = await run('fetch', new FakeRequest('js/main.js')); ok(res.body === 'main v2', 'online: network-first returns the fresh version');
online = false;
res = await run('fetch', new FakeRequest('js/main.js')); ok(res.body === 'main v2', 'offline: falls back to the cached copy (latest one seen)');
res = await run('fetch', new FakeRequest('index.html?x=1')); ok(res.body === '<html>', 'offline: query strings are ignored when matching');
res = await run('fetch', new FakeRequest('somepage', { mode: 'navigate' })); ok(res.body === '<html>', 'offline: unknown navigations get the app shell');
res = await run('fetch', new FakeRequest('missing.js')); ok(res.status === 503, 'offline: uncached asset returns 503');
ok((await run('fetch', new FakeRequest('api/online/health'))) === undefined, 'API calls bypass the worker');
ok((await run('fetch', new FakeRequest('https://lichess.org/api/puzzle/daily'))) === undefined, 'cross-origin requests bypass the worker');
ok((await run('fetch', new FakeRequest('x', { method: 'POST' }))) === undefined, 'non-GET requests bypass the worker');
stores.set('old-cache', new Map()); await run('activate'); ok(!stores.has('old-cache') && stores.has('chess-next-v1'), 'activate removes outdated caches');
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
