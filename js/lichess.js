// Read-only lookups against Lichess's public APIs (CORS-enabled, no key): masters opening database and endgame tablebase.
const cache = new Map();

async function getJson(url) {
  if (cache.has(url)) return cache.get(url);
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Lichess returned ${response.status}`);
  const data = await response.json();
  cache.set(url, data);
  return data;
}

/** Opening explorer statistics from the masters database for a position. */
export const mastersExplorer = fen => getJson(`https://explorer.lichess.ovh/masters?moves=12&topGames=4&fen=${encodeURIComponent(fen)}`);

/** Number of pieces on the board (tablebases cover 7 or fewer). */
export const pieceCount = fen => fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;

/** Tablebase verdict for positions with at most 7 pieces. */
export async function tablebase(fen) {
  if (pieceCount(fen) > 7) return null;
  return getJson(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`);
}

export function describeTablebase(result, turn) {
  if (!result) return '';
  const who = turn === 'w' ? 'White' : 'Black', opp = turn === 'w' ? 'Black' : 'White';
  const category = result.category;
  const dtm = result.dtm != null ? ` · mate in ${Math.ceil(Math.abs(result.dtm) / 2)}` : '';
  if (category === 'win') return `${who} wins${dtm}`;
  if (category === 'loss') return `${opp} wins${dtm}`;
  if (category === 'draw') return 'Draw';
  if (category === 'cursed-win') return `${who} wins, but the 50-move rule makes it a draw`;
  if (category === 'blessed-loss') return `${opp} wins, but the 50-move rule makes it a draw`;
  return category;
}
