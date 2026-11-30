// Opening book: ECO code, name and main line in SAN. Used for opening names,
// "Book" move labels in review, the explorer and the trainer.
import { Chess } from '../vendor/chess.js';

export const OPENINGS = [
  // Open games
  ['C20', 'King’s Pawn Game', '1. e4 e5', 'white'],
  ['C23', 'Bishop’s Opening', '1. e4 e5 2. Bc4', 'white'],
  ['C21', 'Danish Gambit', '1. e4 e5 2. d4 exd4 3. c3', 'white'],
  ['C30', 'King’s Gambit', '1. e4 e5 2. f4', 'white'],
  ['C33', 'King’s Gambit Accepted', '1. e4 e5 2. f4 exf4', 'white'],
  ['C25', 'Vienna Game', '1. e4 e5 2. Nc3', 'white'],
  ['C44', 'Scotch Game', '1. e4 e5 2. Nf3 Nc6 3. d4', 'white'],
  ['C45', 'Scotch Game: Main Line', '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4', 'white'],
  ['C44', 'Scotch Gambit', '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Bc4', 'white'],
  ['C46', 'Four Knights Game', '1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6', 'white'],
  ['C47', 'Four Knights: Scotch', '1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 4. d4', 'white'],
  ['C50', 'Italian Game', '1. e4 e5 2. Nf3 Nc6 3. Bc4', 'white'],
  ['C51', 'Evans Gambit', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4', 'white'],
  ['C53', 'Giuoco Piano', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3', 'white'],
  ['C54', 'Giuoco Piano: Main Line', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4', 'white'],
  ['C55', 'Two Knights Defense', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6', 'black'],
  ['C57', 'Two Knights: Fried Liver Attack', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7', 'white'],
  ['C60', 'Ruy Lopez', '1. e4 e5 2. Nf3 Nc6 3. Bb5', 'white'],
  ['C65', 'Ruy Lopez: Berlin Defense', '1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6', 'black'],
  ['C68', 'Ruy Lopez: Exchange Variation', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6', 'white'],
  ['C78', 'Ruy Lopez: Morphy Defense', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O', 'white'],
  ['C88', 'Ruy Lopez: Closed', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3', 'white'],
  ['C42', 'Petrov’s Defense', '1. e4 e5 2. Nf3 Nf6', 'black'],
  ['C40', 'Latvian Gambit', '1. e4 e5 2. Nf3 f5', 'black'],
  ['C41', 'Philidor Defense', '1. e4 e5 2. Nf3 d6', 'black'],
  // Semi-open games
  ['B20', 'Sicilian Defense', '1. e4 c5', 'black'],
  ['B21', 'Smith-Morra Gambit', '1. e4 c5 2. d4 cxd4 3. c3', 'white'],
  ['B22', 'Sicilian: Alapin Variation', '1. e4 c5 2. c3', 'white'],
  ['B23', 'Sicilian: Closed', '1. e4 c5 2. Nc3', 'white'],
  ['B27', 'Sicilian: Open', '1. e4 c5 2. Nf3', 'white'],
  ['B30', 'Sicilian: Old Sicilian', '1. e4 c5 2. Nf3 Nc6', 'black'],
  ['B40', 'Sicilian: French Variation', '1. e4 c5 2. Nf3 e6', 'black'],
  ['B50', 'Sicilian: Modern Variations', '1. e4 c5 2. Nf3 d6', 'black'],
  ['B90', 'Sicilian: Najdorf Variation', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6', 'black'],
  ['B70', 'Sicilian: Dragon Variation', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6', 'black'],
  ['B80', 'Sicilian: Scheveningen', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e6', 'black'],
  ['B60', 'Sicilian: Richter-Rauzer', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 Nc6 6. Bg5', 'white'],
  ['B33', 'Sicilian: Sveshnikov', '1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5', 'black'],
  ['C00', 'French Defense', '1. e4 e6', 'black'],
  ['C02', 'French: Advance Variation', '1. e4 e6 2. d4 d5 3. e5', 'white'],
  ['C03', 'French: Tarrasch Variation', '1. e4 e6 2. d4 d5 3. Nd2', 'white'],
  ['C10', 'French: Rubinstein Variation', '1. e4 e6 2. d4 d5 3. Nc3 dxe4', 'black'],
  ['C11', 'French: Classical', '1. e4 e6 2. d4 d5 3. Nc3 Nf6', 'black'],
  ['C15', 'French: Winawer Variation', '1. e4 e6 2. d4 d5 3. Nc3 Bb4', 'black'],
  ['C01', 'French: Exchange Variation', '1. e4 e6 2. d4 d5 3. exd5', 'white'],
  ['B10', 'Caro-Kann Defense', '1. e4 c6', 'black'],
  ['B12', 'Caro-Kann: Advance Variation', '1. e4 c6 2. d4 d5 3. e5', 'white'],
  ['B13', 'Caro-Kann: Exchange Variation', '1. e4 c6 2. d4 d5 3. exd5 cxd5', 'white'],
  ['B15', 'Caro-Kann: Main Line', '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4', 'black'],
  ['B01', 'Scandinavian Defense', '1. e4 d5', 'black'],
  ['B01', 'Scandinavian: Main Line', '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5', 'black'],
  ['B02', 'Alekhine’s Defense', '1. e4 Nf6', 'black'],
  ['B06', 'Modern Defense', '1. e4 g6', 'black'],
  ['B07', 'Pirc Defense', '1. e4 d6 2. d4 Nf6 3. Nc3', 'black'],
  // Closed and semi-closed games
  ['D00', 'Queen’s Pawn Game', '1. d4 d5', 'white'],
  ['D00', 'London System', '1. d4 d5 2. Bf4', 'white'],
  ['D02', 'London System: Main', '1. d4 d5 2. Nf3 Nf6 3. Bf4', 'white'],
  ['D01', 'Veresov Attack', '1. d4 d5 2. Nc3', 'white'],
  ['D06', 'Queen’s Gambit', '1. d4 d5 2. c4', 'white'],
  ['D20', 'Queen’s Gambit Accepted', '1. d4 d5 2. c4 dxc4', 'black'],
  ['D30', 'Queen’s Gambit Declined', '1. d4 d5 2. c4 e6', 'black'],
  ['D35', 'QGD: Exchange Variation', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5', 'white'],
  ['D43', 'Semi-Slav Defense', '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6', 'black'],
  ['D10', 'Slav Defense', '1. d4 d5 2. c4 c6', 'black'],
  ['D08', 'Albin Countergambit', '1. d4 d5 2. c4 e5', 'black'],
  ['D50', 'QGD: Classical', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5', 'white'],
  ['E00', 'Indian Defense', '1. d4 Nf6', 'black'],
  ['A45', 'Trompowsky Attack', '1. d4 Nf6 2. Bg5', 'white'],
  ['E10', 'Indian Game: Catalan', '1. d4 Nf6 2. c4 e6 3. g3', 'white'],
  ['E20', 'Nimzo-Indian Defense', '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4', 'black'],
  ['E12', 'Queen’s Indian Defense', '1. d4 Nf6 2. c4 e6 3. Nf3 b6', 'black'],
  ['E60', 'King’s Indian Defense', '1. d4 Nf6 2. c4 g6', 'black'],
  ['E70', 'King’s Indian: Classical', '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O', 'black'],
  ['D70', 'Grünfeld Defense', '1. d4 Nf6 2. c4 g6 3. Nc3 d5', 'black'],
  ['A57', 'Benko Gambit', '1. d4 Nf6 2. c4 c5 3. d5 b5', 'black'],
  ['A51', 'Budapest Gambit', '1. d4 Nf6 2. c4 e5', 'black'],
  ['A80', 'Dutch Defense', '1. d4 f5', 'black'],
  ['D00', 'Blackmar-Diemer Gambit', '1. d4 d5 2. e4 dxe4 3. Nc3', 'white'],
  ['A40', 'Englund Gambit', '1. d4 e5', 'black'],
  // Flank openings
  ['A10', 'English Opening', '1. c4', 'white'],
  ['A20', 'English: Reversed Sicilian', '1. c4 e5', 'black'],
  ['A30', 'English: Symmetrical', '1. c4 c5', 'black'],
  ['A04', 'Réti Opening', '1. Nf3', 'white'],
  ['A06', 'Réti: Queen’s Gambit Reversed', '1. Nf3 d5 2. c4', 'white'],
  ['A07', 'King’s Indian Attack', '1. Nf3 d5 2. g3', 'white'],
  ['A00', 'Bird Opening', '1. f4', 'white'],
  ['A01', 'Nimzowitsch-Larsen Attack', '1. b3', 'white'],
  ['A00', 'Polish Opening', '1. b4', 'white'],
  ['A00', 'Grob Opening', '1. g4', 'white'],
  ['A00', 'Van’t Kruijs Opening', '1. e3', 'white'],
  ['A00', 'Sokolsky Opening', '1. a3', 'white'],
].map(([eco, name, line, side]) => ({ eco, name, line, side }));

// Resolve SAN lines to move arrays once, and validate them.
const resolved = [];
for (const opening of OPENINGS) {
  const game = new Chess();
  const moves = [];
  try {
    for (const token of opening.line.replace(/\d+\./g, '').split(/\s+/).filter(Boolean)) moves.push(game.move(token).san);
    resolved.push({ ...opening, moves });
    opening.moves = moves;
  } catch {
    opening.moves = null; // an invalid line is skipped instead of breaking the app
  }
}

/** Most specific opening matching the start of `sanMoves`, or null. */
export function detectOpening(sanMoves) {
  let best = null;
  for (const opening of resolved) {
    if (opening.moves.length > sanMoves.length) continue;
    if (opening.moves.every((move, index) => move === sanMoves[index]) && (!best || opening.moves.length >= best.moves.length)) best = opening;
  }
  return best;
}

/** True if `sanMoves` is still inside known theory (the first `sanMoves.length` moves are a prefix of some line). */
export function isBook(sanMoves) {
  return resolved.some(opening => opening.moves.length >= sanMoves.length && sanMoves.every((move, index) => move === opening.moves[index]));
}

export const validOpenings = () => resolved;
