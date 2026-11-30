// Chess variants layered on chess.js (pure logic, no DOM).
//  - koth:   King of the Hill — move your king to d4, e4, d5 or e5 to win.
//  - 3check: Three-check — give check three times to win.
//  - 960:    Chess960 start positions. chess.js cannot castle from them, so castling is switched off.
import { Chess } from '../vendor/chess.js';

export const VARIANTS = [
  { id: 'standard', name: 'Standard', blurb: 'Regular chess.' },
  { id: 'koth', name: 'King of the Hill', blurb: 'Walk your king to d4, e4, d5 or e5 to win.' },
  { id: '3check', name: 'Three-check', blurb: 'Give check three times to win.' },
  { id: '960', name: 'Chess960 (no castling)', blurb: 'Shuffled back rank. Castling is disabled in this version.' },
];
export const variantName = id => VARIANTS.find(v => v.id === id)?.name || 'Standard';

const CENTER = new Set(['d4', 'e4', 'd5', 'e5']);

/** Random Chess960 back rank: bishops on opposite colours, king between the rooks. */
export function random960Fen(random = Math.random) {
  const rank = Array(8).fill(null);
  const free = () => rank.map((p, i) => (p ? -1 : i)).filter(i => i >= 0);
  const pick = list => list[Math.floor(random() * list.length)];
  rank[pick([0, 2, 4, 6])] = 'b';
  rank[pick([1, 3, 5, 7])] = 'b';
  rank[pick(free())] = 'q';
  rank[pick(free())] = 'n';
  rank[pick(free())] = 'n';
  const [a, b, c] = free();
  rank[a] = 'r'; rank[b] = 'k'; rank[c] = 'r';
  const back = rank.join('');
  return `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()} w - - 0 1`;
}

export const startFenFor = variant => (variant === '960' ? random960Fen() : null);

/** Checks given so far, from the SAN of each move (so it survives takebacks). */
export function countChecks(sans) {
  const checks = { w: 0, b: 0 };
  sans.forEach((san, i) => { if (/[+#]$/.test(san)) checks[i % 2 === 0 ? 'w' : 'b']++; });
  return checks;
}

/** Did `mover` just win by the variant's own rule? `chess` is the position after the move. */
export function variantWin(variant, chess, mover, checksBefore = { w: 0, b: 0 }) {
  if (variant === 'koth') {
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const piece = chess.board()[r][f];
      if (piece && piece.type === 'k' && piece.color === mover && CENTER.has('abcdefgh'[f] + (8 - r))) return 'king in the centre';
    }
  }
  if (variant === '3check' && chess.inCheck() && checksBefore[mover] + 1 >= 3) return 'three checks';
  return null;
}

/**
 * Bots use a standard engine, so give them a one-move safety net: take an immediate variant win if there is
 * one, and avoid a move that lets the opponent win at once. Returns a {from,to,promotion} move.
 */
export function adjustBotMove(variant, fen, sans, move) {
  if (variant !== 'koth' && variant !== '3check') return move;
  const side = fen.split(' ')[1], opp = side === 'w' ? 'b' : 'w';
  const checks = countChecks(sans);
  const base = new Chess(fen);
  const legal = base.moves({ verbose: true });
  const play = m => { const g = new Chess(fen); g.move({ from: m.from, to: m.to, promotion: m.promotion }); return g; };
  const wins = legal.filter(m => variantWin(variant, play(m), side, checks));
  if (wins.length) return { from: wins[0].from, to: wins[0].to, promotion: wins[0].promotion };
  const unsafe = m => {
    const after = play(m);
    if (after.isGameOver()) return false;
    const nextChecks = { ...checks, [side]: checks[side] + (after.inCheck() ? 1 : 0) };
    return after.moves({ verbose: true }).some(r => {
      const g = new Chess(after.fen()); g.move({ from: r.from, to: r.to, promotion: r.promotion });
      return variantWin(variant, g, opp, nextChecks);
    });
  };
  if (!unsafe(move)) return move;
  const safe = legal.filter(m => !unsafe(m));
  if (!safe.length) return move;
  // Among safe moves prefer the one that gets our king closest to the centre / gives a check.
  const score = m => (variant === 'koth' && m.piece === 'k' ? 1 : 0) + (m.san.includes('+') ? 1 : 0) + (m.captured ? 0.5 : 0);
  safe.sort((a, b) => score(b) - score(a));
  return { from: safe[0].from, to: safe[0].to, promotion: safe[0].promotion };
}
