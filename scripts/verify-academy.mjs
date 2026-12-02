// Verifies the Openings Academy: every line is legal, notes point at real plies, quizzes are well-formed,
// and Stockfish agrees that openings are balanced and traps really win.   node scripts/verify-academy.mjs [--no-engine]
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from '../vendor/chess.js';
import { ACADEMY, parseLine } from '../js/academy-data.js';

const useEngine = !process.argv.includes('--no-engine');
const onlyNew = process.argv.includes('--new'); // only entries built with gambit-kit (faster while editing)
const enginePath = fileURLToPath(new URL('../vendor/stockfish-19-lite-single.js', import.meta.url));
let proc, buffer = '', waiter = null;
function startEngine() {
  proc = spawn('node', [enginePath]);
  proc.stdout.on('data', chunk => { buffer += chunk; let i; while ((i = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1); waiter?.(line); } });
  proc.stdin.write('uci\nsetoption name Threads value 1\nsetoption name Hash value 64\n');
}
function evaluate(fen, depth = 14) {
  return new Promise(resolve => {
    let last = null;
    waiter = line => {
      if (line.startsWith('info') && / pv /.test(line)) { const m = /score (cp|mate) (-?\d+)/.exec(line); if (m) last = { type: m[1], value: Number(m[2]) }; }
      else if (line.startsWith('bestmove')) { waiter = null; resolve(last); }
    };
    proc.stdin.write(`position fen ${fen}\ngo depth ${depth}\n`);
  });
}
const whiteCp = (score, fen) => { if (!score) return 0; const sign = fen.split(' ')[1] === 'w' ? 1 : -1; return (score.type === 'mate' ? (score.value > 0 ? 10000 - score.value : -10000 - score.value) : score.value) * sign; };

let errors = 0, warnings = 0, checked = 0;
const bad = (where, m) => { errors++; console.log(`✖ ${where}: ${m}`); };
const warn = (where, m) => { warnings++; console.log(`! ${where}: ${m}`); };
function play(line, where) {
  const game = new Chess(), moves = parseLine(line);
  for (const [i, san] of moves.entries()) { try { game.move(san); } catch { bad(where, `illegal move #${i + 1} "${san}" in: ${line}`); return null; } }
  return game;
}

if (useEngine) startEngine();
const ids = new Set();
for (const entry of ACADEMY) {
  if (onlyNew && !entry.main.noteMoves) continue;
  const w = entry.id;
  if (ids.has(w)) bad(w, 'duplicate id'); ids.add(w);
  for (const key of ['name', 'eco', 'side', 'kind', 'level', 'start', 'summary']) if (!entry[key]) bad(w, `missing ${key}`);
  for (const key of ['ideas', 'pros', 'cons', 'mistakes', 'variations', 'quiz']) if (!Array.isArray(entry[key]) || !entry[key].length) bad(w, `missing ${key}`);
  if (!Array.isArray(entry.traps)) bad(w, 'traps must be an array (it may be empty)');
  const main = play(entry.main.line, `${w}/main`), start = play(entry.start, `${w}/start`);
  if (main && start && !main.history().join(' ').startsWith(start.history().join(' '))) bad(w, 'main line does not begin with the defining position');
  const plies = parseLine(entry.main.line).length;
  for (const [ply, text] of entry.main.notes) if (!(ply >= 1 && ply <= plies) || !text) bad(w, `note at ply ${ply} is outside the main line (${plies} plies)`);
  if (main && entry.main.noteMoves) { const hist = main.history(); for (const [ply, san] of entry.main.noteMoves) if (hist[ply - 1] !== san) bad(w, `note "${san}" does not match move ${ply} of the main line (${hist[ply - 1]})`); }
  for (const q of entry.quiz) if (new Set(q.options).size !== q.options.length) bad(w, `quiz "${q.q}" has duplicate options`);
  for (const q of entry.quiz) if (!(q.answer >= 0 && q.answer < q.options.length) || !q.why) bad(w, `quiz "${q.q}" is malformed`);
  if (entry.kind === 'gambit') for (const key of ['compensation', 'accept', 'decline']) if (!entry[key]) bad(w, `gambit missing ${key}`);
  const limit = entry.kind === 'gambit' ? 260 : 170;
  const lines = [['main', entry.main.line], ...entry.variations.map(v => [`variation "${v.name}"`, v.line])];
  for (const [label, line] of lines) {
    const game = play(line, `${w}/${label}`);
    if (!game) continue;
    checked++;
    if (useEngine) {
      const fen = game.fen(), cp = whiteCp(await evaluate(fen), fen);
      if (Math.abs(cp) > limit + 150) bad(`${w}/${label}`, `evaluation ${(cp / 100).toFixed(2)} is far from balanced`);
      else if (Math.abs(cp) > limit) warn(`${w}/${label}`, `evaluation ${(cp / 100).toFixed(2)} is a bit lopsided`);
    }
  }
  for (const trap of entry.traps) {
    const game = play(trap.line, `${w}/trap "${trap.name}"`);
    if (!game) continue;
    checked++;
    if (useEngine) {
      const fen = game.fen(), victimIsWhite = trap.victim === 'white';
      // A mated position has no engine score; the side that just moved wins.
      const cp = game.isCheckmate() ? (game.turn() === 'w' ? -10000 : 10000) : whiteCp(await evaluate(fen, 16), fen);
      const gain = victimIsWhite ? -cp : cp; // advantage for the side that set the trap
      if (gain < 150) bad(`${w}/trap "${trap.name}"`, `trap does not win: eval ${(cp / 100).toFixed(2)} (victim ${trap.victim})`);
    }
  }
}
proc?.stdin.write('quit\n');
console.log(`\n${ACADEMY.length} entries, ${checked} lines checked, ${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
