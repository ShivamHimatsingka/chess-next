// Verifies every lesson: legal positions, legal answers, and that "find the move" answers are
// what Stockfish actually recommends.   node scripts/verify-lessons.mjs [--no-engine]
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from '../vendor/chess.js';
import { COURSES } from '../js/lessons-data.js';

const useEngine = !process.argv.includes('--no-engine');
const enginePath = fileURLToPath(new URL('../vendor/stockfish-19-lite-single.js', import.meta.url));
let proc, buffer = '', waiter = null;
function startEngine() {
  proc = spawn('node', [enginePath]);
  proc.stdout.on('data', chunk => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, index).trim(); buffer = buffer.slice(index + 1); waiter?.(line); }
  });
  proc.stdin.write('uci\nsetoption name Threads value 1\nsetoption name Hash value 64\n');
}
function search(fen, depth = 16, multipv = 4) {
  return new Promise(resolve => {
    const lines = new Map();
    waiter = line => {
      if (line.startsWith('info') && / pv /.test(line)) {
        const mpv = Number(/multipv (\d+)/.exec(line)?.[1] || 1), score = /score (cp|mate) (-?\d+)/.exec(line);
        if (score) lines.set(mpv, { type: score[1], value: Number(score[2]), pv: line.split(' pv ')[1].split(' ') });
      } else if (line.startsWith('bestmove')) { waiter = null; resolve([...lines.entries()].sort((a, b) => a[0] - b[0]).map(entry => entry[1])); }
    };
    proc.stdin.write(`setoption name MultiPV value ${multipv}\nposition fen ${fen}\ngo depth ${depth}\n`);
  });
}

const squareOk = sq => /^[a-h][1-8]$/.test(sq);
let errors = 0, warnings = 0, steps = 0;
const fail = (where, message) => { errors++; console.log(`✖ ${where}: ${message}`); };
const warn = (where, message) => { warnings++; console.log(`! ${where}: ${message}`); };

if (useEngine) startEngine();
for (const course of COURSES) for (const lesson of course.lessons) {
  lesson.steps.forEach(async () => {});
  for (const [index, step] of lesson.steps.entries()) {
    steps++;
    const where = `${course.id}/${lesson.id}#${index + 1} (${step.t})`;
    let game;
    if (step.fen) { try { game = new Chess(step.fen); } catch (error) { fail(where, `bad FEN: ${error.message}`); continue; } }
    for (const sq of [...(step.marks || []), ...(step.arrows || []).flatMap(a => a.slice(0, 2))]) if (!squareOk(sq)) fail(where, `bad square ${sq}`);
    if (step.t === 'quiz' && !(step.answer >= 0 && step.answer < step.options.length)) fail(where, 'quiz answer out of range');
    if (step.t === 'find') for (const sq of step.squares) if (!squareOk(sq)) fail(where, `bad square ${sq}`);
    if (step.t === 'tap') {
      const piece = game.get(step.from);
      if (!piece || piece.color !== game.turn()) fail(where, 'no movable piece on from-square');
      else if (!game.moves({ square: step.from }).length) fail(where, 'piece has no moves');
    }
    if (step.t === 'seq') {
      const g = new Chess(step.fen);
      if (g.turn() !== step.side && step.moves.length && false) fail(where, 'side mismatch');
      for (const [i, san] of step.moves.entries()) { try { g.move(san); } catch { fail(where, `illegal move #${i + 1} ${san}`); break; } }
      // The first move should belong to White (or the side to move in the start FEN).
    }
    if (step.t === 'move') {
      const legal = game.moves();
      const mating = legal.filter(san => { const g = new Chess(step.fen); g.move(san); return g.isCheckmate(); });
      if (step.mate) { if (!mating.length) fail(where, 'no mating move exists'); }
      else for (const san of step.ok) if (!legal.includes(san)) fail(where, `answer ${san} is not legal (legal: ${legal.join(' ')})`);
      if (useEngine && !step.free) {
        const lines = await search(step.fen);
        const best = lines[0], bestSan = (() => { const g = new Chess(step.fen); const uci = best.pv[0]; try { return g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return '?'; } })();
        const accepted = step.mate ? mating : step.ok;
        const okBest = accepted.some(san => san.replace(/[+#]/g, '') === bestSan.replace(/[+#]/g, ''));
        const score = best.type === 'mate' ? `M${best.value}` : (best.value / 100).toFixed(2);
        if (!okBest) fail(where, `engine prefers ${bestSan} (${score}) over ${accepted.join('/')}`);
        else console.log(`✔ ${where}: ${bestSan} (${score})`);
      }
    }
  }
}
proc?.stdin.write('quit\n');
console.log(`\n${steps} steps checked, ${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
