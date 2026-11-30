// Stockfish (WASM, single thread) running in a Web Worker, driven over UCI.
// One request runs at a time; starting a new one stops the previous one cleanly.

const ENGINE_URL = new URL('../vendor/stockfish-19-lite-single.js', import.meta.url).href;

export class Engine {
  constructor() {
    this.worker = null;
    this.ready = null;
    this.job = null;       // currently running search
    this.queued = null;    // next search, waiting for bestmove of the current one
    this.waiters = [];
  }

  start() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      let settled = false;
      const fail = error => { if (!settled) { settled = true; this.ready = null; reject(error); } };
      const timer = setTimeout(() => fail(new Error('Engine start timed out')), 25000);
      try {
        this.worker = new Worker(ENGINE_URL);
      } catch (error) { clearTimeout(timer); fail(error); return; }
      this.worker.onerror = () => { clearTimeout(timer); fail(new Error('Engine failed to load')); };
      this.worker.onmessage = ({ data }) => this.#onLine(String(data).trim());
      this.#expect('uciok').then(() => {
        this.#send('setoption name Threads value 1');
        this.#send('setoption name Hash value 32');
        return this.#sync();
      }).then(() => { clearTimeout(timer); settled = true; resolve(); }).catch(fail);
      this.#send('uci');
    });
    return this.ready;
  }

  #send(command) { this.worker?.postMessage(command); }

  #expect(token) { return new Promise(resolve => this.waiters.push({ token, resolve })); }

  #sync() { const promise = this.#expect('readyok'); this.#send('isready'); return promise; }

  #onLine(line) {
    if (!line) return;
    const index = this.waiters.findIndex(waiter => line === waiter.token);
    if (index >= 0) this.waiters.splice(index, 1)[0].resolve();
    if (line.startsWith('info ') && this.job) this.#onInfo(line);
    else if (line.startsWith('bestmove ')) this.#onBestmove(line);
  }

  #onInfo(line) {
    const job = this.job;
    const score = line.match(/\bscore (cp|mate) (-?\d+)/);
    const pv = line.match(/\bpv (.+)$/)?.[1]?.trim().split(/\s+/);
    if (!score || !pv) return;
    const depth = Number(line.match(/\bdepth (\d+)/)?.[1] || 0), multipv = Number(line.match(/\bmultipv (\d+)/)?.[1] || 1);
    const previous = job.lines.get(multipv);
    if (previous && depth < previous.depth) return;
    job.lines.set(multipv, { multipv, depth, score: { type: score[1], value: Number(score[2]) }, pv });
    job.options.onInfo?.(this.#result(job));
  }

  #result(job) {
    return { fen: job.fen, lines: [...job.lines.values()].sort((a, b) => a.multipv - b.multipv), bestmove: null };
  }

  #onBestmove(line) {
    const job = this.job;
    if (!job) return;
    clearTimeout(job.timer);
    this.job = null;
    const result = this.#result(job);
    result.bestmove = line.match(/^bestmove (\S+)/)?.[1];
    if (result.bestmove === '(none)') result.bestmove = null;
    job.resolve(job.cancelled ? { ...result, cancelled: true } : result);
    if (this.queued) { const next = this.queued; this.queued = null; this.#begin(next); }
  }

  /**
   * Search a position.
   * options: depth, movetime (ms), multiPV (1-5), elo (limit strength), onInfo(result)
   */
  async analyze(fen, options = {}) {
    await this.start();
    return new Promise(resolve => {
      const job = { fen, options, lines: new Map(), resolve, cancelled: false, timer: null };
      if (this.job) {
        // Replace whatever is queued, stop the running search; bestmove will start ours.
        if (this.queued) { this.queued.cancelled = true; this.queued.resolve({ fen: this.queued.fen, lines: [], bestmove: null, cancelled: true }); }
        this.queued = job;
        this.job.cancelled = true;
        this.#send('stop');
      } else this.#begin(job);
    });
  }

  async #begin(job) {
    const { options, fen } = job;
    this.job = job;
    const elo = options.elo ? Math.max(1320, Math.min(3190, Math.round(options.elo))) : null;
    this.#send(`setoption name UCI_LimitStrength value ${elo ? 'true' : 'false'}`);
    if (elo) this.#send(`setoption name UCI_Elo value ${elo}`);
    this.#send(`setoption name MultiPV value ${Math.max(1, Math.min(5, options.multiPV || 1))}`);
    this.#send(`position fen ${fen}`);
    const limit = options.movetime ? `movetime ${Math.round(options.movetime)}` : `depth ${Math.max(1, Math.min(24, options.depth || 12))}`;
    this.#send(`go ${limit}`);
    // Safety net: never hang forever.
    job.timer = setTimeout(() => { if (this.job === job) this.#send('stop'); }, (options.movetime || 0) + 30000);
  }

  /** Abort the running and queued searches. */
  stop() {
    if (this.queued) { this.queued.resolve({ fen: this.queued.fen, lines: [], bestmove: null, cancelled: true }); this.queued = null; }
    if (this.job) { this.job.cancelled = true; this.#send('stop'); }
  }

  newGame() { this.#send('ucinewgame'); }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.job = null;
    this.queued = null;
  }
}

const instances = {};
/** Named shared engines so play, analysis and review never interrupt each other. */
export function getEngine(name = 'analysis') {
  return (instances[name] ||= new Engine());
}

// ---------- score helpers ----------

/** Centipawns from White's point of view (mate is mapped to a large value). */
export function whiteCp(line, fen) {
  if (!line) return 0;
  const sign = (fen.split(' ')[1] || 'w') === 'w' ? 1 : -1;
  const value = line.score.type === 'mate' ? (line.score.value > 0 ? 10000 - line.score.value : -10000 - line.score.value) : line.score.value;
  return value * sign;
}

/** Win probability (0-100) for White from centipawns, same curve Lichess uses. */
export function winPercent(cp) {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
}

export function formatScore(line, fen) {
  if (!line) return '—';
  const sign = (fen.split(' ')[1] || 'w') === 'w' ? 1 : -1;
  if (line.score.type === 'mate') {
    const mate = line.score.value * sign;
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const value = (line.score.value * sign) / 100;
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
}
