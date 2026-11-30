// Unit tests for the variation tree.   node scripts/test-movetree.mjs
import { MoveTree } from '../js/movetree.js';
import { Chess } from '../vendor/chess.js';
let failed = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(ok ? 'PASS' : 'FAIL', m, ok ? '' : `\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`); if (!ok) failed++; };
const mv = (from, to, promotion) => ({ from, to, promotion });

const t = new MoveTree();
for (const m of [mv('e2', 'e4'), mv('e7', 'e5'), mv('g1', 'f3')]) t.add(m);
eq(t.movetext(), '1. e4 e5 2. Nf3', 'simple mainline');
t.back(); t.back();                              // after 1.e4
t.add(mv('c7', 'c5')); t.add(mv('g1', 'f3'));      // variation 1...c5 2.Nf3
eq(t.movetext(), '1. e4 e5 (1... c5 2. Nf3) 2. Nf3', 'variation after black move');
eq(t.mainline().map(n => n.san), ['e4', 'e5', 'Nf3'], 'main line unaffected by variation');
t.goto(t.root); t.add(mv('d2', 'd4'));            // variation at the very first move
eq(t.movetext(), '1. e4 (1. d4) 1... e5 (1... c5 2. Nf3) 2. Nf3'.replace('1. e4 (1. d4) 1... e5', '1. e4 (1. d4) 1... e5'), 'variation to the first move');
// re-entering an existing move does not duplicate it
const before = t.byId.size; t.goto(t.root); t.add(mv('e2', 'e4')); eq(t.byId.size, before, 're-playing an existing move reuses the node');
eq(t.add(mv('e7', 'e4')), null, 'illegal move refused');
eq(t.current.san, 'e4', 'current unchanged after illegal move');

// position and navigation
t.goto(t.root); t.toEnd(); eq(t.current.san, 'Nf3', 'toEnd follows main line');
eq(t.positionAt().fen(), new Chess('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2').fen(), 'position after 1.e4 e5 2.Nf3');
t.toStart(); t.forward(); eq(t.current.san, 'e4', 'forward from root'); t.back(); eq(t.current === t.root, true, 'back to root');

// promote and remove
const e4 = t.root.children[0], d4 = t.root.children[1];
t.promote(d4); eq(t.root.children.map(n => n.san), ['d4', 'e4'], 'promote variation to main');
eq(t.isMain(d4) && !t.isMain(e4), true, 'isMain follows first children');
t.goto(e4); t.remove(e4); eq(t.root.children.map(n => n.san), ['d4'], 'remove deletes subtree'); eq(t.current === t.root, true, 'current moves to parent when its line is deleted');
eq(t.byId.has(e4.id), false, 'removed nodes are forgotten');

// black to move start position numbering
const b = new MoveTree('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
b.add(mv('e7', 'e5')); b.add(mv('g1', 'f3'));
eq(b.movetext(), '1... e5 2. Nf3', 'numbering when Black moves first');
eq(b.toPgn({ Result: '*' }).includes('[FEN "'), true, 'PGN includes SetUp/FEN for custom start');

// promotion and PGN round-trip through chess.js
const p = new MoveTree('8/P7/8/8/8/8/4k1K1/8 w - - 0 1'); p.add(mv('a7', 'a8', 'q'));
eq(p.current.san, 'a8=Q', 'promotion SAN'); 
const rt = new MoveTree(); for (const m of [mv('e2','e4'), mv('e7','e5')]) rt.add(m); rt.add(mv('g1','f3'));
const g = new Chess(); g.loadPgn(rt.mainlinePgn()); eq(g.history(), ['e4', 'e5', 'Nf3'], 'mainline PGN loads in chess.js');
const withVars = new MoveTree(); for (const m of [mv('e2','e4'), mv('e7','e5')]) withVars.add(m); withVars.back(); withVars.add(mv('c7','c5'));
const g2 = new Chess(); g2.loadPgn(withVars.toPgn({ Result: '*' })); eq(g2.history(), ['e4', 'e5'], 'PGN with variations is valid for chess.js (variation ignored)');
const rebuilt = MoveTree.fromMoves(undefined, [mv('d2','d4'), mv('d7','d5')]); eq(rebuilt.movetext(), '1. d4 d5', 'fromMoves');
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED'); process.exit(failed ? 1 : 0);
