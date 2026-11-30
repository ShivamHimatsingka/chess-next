// node scripts/test-variants.mjs
import { Chess } from '../vendor/chess.js';
import { GameSession } from '../js/game.js';
import { random960Fen, countChecks, variantWin, adjustBotMove } from '../js/variants.js';
let failed = 0;
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) failed++; };
for (let i = 0; i < 300; i++) {
  const fen = random960Fen(), rank = fen.split('/')[0];
  const bishops = [...rank].map((p, k) => p === 'b' ? k : -1).filter(k => k >= 0);
  const kingAt = rank.indexOf('k'), rooks = [...rank].map((p, k) => p === 'r' ? k : -1).filter(k => k >= 0);
  if (rank.length !== 8 || bishops.length !== 2 || bishops[0] % 2 === bishops[1] % 2 || !(rooks[0] < kingAt && kingAt < rooks[1]) || [...rank].sort().join('') !== 'bbknnqrr') { ok(false, 'bad 960 ' + fen); break; }
  new Chess(fen);
  if (i === 299) ok(true, '300 valid Chess960 positions');
}
ok(JSON.stringify(countChecks(['e4', 'f5', 'Qh5+', 'g6', 'Qxg6+'])) === '{"w":2,"b":0}', 'countChecks');
// King of the hill: white king walks to e4.
let s = new GameSession({ variant: 'koth', fen: '4k3/8/8/8/8/8/4K3/8 w - - 0 1' });
s.makeMove({ from: 'e2', to: 'e3' }); s.makeMove({ from: 'e8', to: 'e7' }); s.makeMove({ from: 'e3', to: 'e4' });
ok(s.result?.winner === 'w' && s.result.reason === 'king in the centre', 'koth win');
s = new GameSession({ variant: 'koth', fen: '4k3/8/8/8/8/8/4K3/8 w - - 0 1' });
ok(!s.over && s.moves.length === 0, 'koth not over at start');
// Three-check: white gives three checks.
s = new GameSession({ variant: '3check', fen: '4k3/8/8/8/8/8/R7/4K3 w - - 0 1' });
s.makeMove({ from: 'a2', to: 'e2' }); s.makeMove({ from: 'e8', to: 'd8' });
s.makeMove({ from: 'e2', to: 'd2' }); ok(!s.over, 'two checks not enough');
s.makeMove({ from: 'd8', to: 'c8' }); s.makeMove({ from: 'd2', to: 'c2' });
ok(s.result?.winner === 'w' && s.result.reason === 'three checks', 'three-check win');
// Takeback recomputes checks.
s = new GameSession({ variant: '3check', fen: '4k3/8/8/8/8/8/R7/4K3 w - - 0 1' });
s.makeMove({ from: 'a2', to: 'e2' }); s.takeback('b'); ok(s.checks().w === 0, 'takeback clears check count');
// Standard session unaffected, kings in the centre do not end it.
s = new GameSession({ fen: '4k3/p7/8/8/8/8/P3K3/8 w - - 0 1' });
s.makeMove({ from: 'e2', to: 'e3' }); s.makeMove({ from: 'e8', to: 'e7' }); s.makeMove({ from: 'e3', to: 'e4' });
ok(!s.over, 'standard game continues with king on e4');
// Bot safety net: takes the immediate win; avoids stepping aside when the hill is one step away.
let fen = '4k3/8/8/4K3/8/8/8/8 b - - 0 1'; // white king already on e5 is a win only after its move; here black to move
let m = adjustBotMove('koth', '8/8/8/8/8/3k4/8/4K3 b - - 0 1', [], { from: 'd3', to: 'c3' });
ok(m.to === 'd4' || m.to === 'e4', 'bot walks into the hill when it wins immediately');
m = adjustBotMove('koth', '4k3/8/8/8/8/8/4K3/8 w - - 0 1', [], { from: 'e2', to: 'd1' });
ok(m.from === 'e2', 'bot returns a legal move');
// Bot avoids allowing an immediate hill win: white king on e3 threatens e4; black Qa7 can stop by controlling e4? just check unsafe is avoided if possible.
m = adjustBotMove('koth', '7k/q7/8/8/8/4K3/8/8 b - - 0 1', [], { from: 'h8', to: 'g8' });
const g = new Chess('7k/q7/8/8/8/4K3/8/8 b - - 0 1'); g.move(m);
const stops = g.moves({ verbose: true }).every(r => { const h = new Chess(g.fen()); h.move(r); return !variantWin('koth', h, 'w'); });
ok(stops, 'bot stops an immediate king-of-the-hill threat');
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
