// A game with variations: a tree of moves from a starting position. Pure logic (no DOM), unit-tested.
import { Chess } from '../vendor/chess.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export class MoveTree {
  constructor(startFen = START) {
    this.startFen = startFen;
    this.root = { id: 0, parent: null, children: [], san: null, from: null, to: null, promotion: undefined, ply: 0 };
    this.nextId = 1;
    this.current = this.root;
    this.byId = new Map([[0, this.root]]);
  }

  /** Moves from the root to `node` (root excluded). */
  path(node = this.current) {
    const nodes = [];
    for (let n = node; n && n.parent; n = n.parent) nodes.unshift(n);
    return nodes;
  }

  /** Chess position after `node`. */
  positionAt(node = this.current) {
    const game = new Chess(this.startFen);
    for (const step of this.path(node)) game.move({ from: step.from, to: step.to, promotion: step.promotion });
    return game;
  }

  /** The first side to move is read from the starting FEN. */
  get startsWithBlack() { return this.startFen.split(' ')[1] === 'b'; }
  get startMoveNumber() { return Number(this.startFen.split(' ')[5] || 1); }

  /** Add (or step into) a move from the current node. Returns the node, or null if illegal. */
  add({ from, to, promotion }) {
    const existing = this.current.children.find(child => child.from === from && child.to === to && (child.promotion || '') === (promotion || ''));
    if (existing) { this.current = existing; return existing; }
    const game = this.positionAt(this.current);
    let made;
    try { made = game.move({ from, to, promotion }); } catch { return null; }
    if (!made) return null;
    const node = { id: this.nextId++, parent: this.current, children: [], san: made.san, from: made.from, to: made.to, promotion: made.promotion, ply: this.current.ply + 1 };
    this.current.children.push(node);
    this.byId.set(node.id, node);
    this.current = node;
    return node;
  }

  goto(node) { if (node) this.current = node; }
  back() { if (this.current.parent) this.current = this.current.parent; }
  forward() { if (this.current.children[0]) this.current = this.current.children[0]; }
  toStart() { this.current = this.root; }
  /** Follow the main continuation to the end of the current line. */
  toEnd() { while (this.current.children[0]) this.current = this.current.children[0]; }

  /** Nodes of the main line from the root. */
  mainline() {
    const nodes = [];
    for (let n = this.root.children[0]; n; n = n.children[0]) nodes.push(n);
    return nodes;
  }

  /** Is `node` on the main line? */
  isMain(node) { for (let n = node; n.parent; n = n.parent) if (n.parent.children[0] !== n) return false; return true; }

  /** Delete `node` and everything after it. The current position moves to its parent if it was inside. */
  remove(node) {
    if (!node.parent) return;
    const inside = this.path(this.current).includes(node);
    node.parent.children = node.parent.children.filter(child => child !== node);
    const drop = n => { this.byId.delete(n.id); n.children.forEach(drop); };
    drop(node);
    if (inside) this.current = node.parent;
  }

  /** Make `node`'s line the preferred (first) continuation among its siblings. */
  promote(node) {
    const siblings = node.parent?.children;
    if (!siblings || siblings[0] === node) return;
    siblings.splice(siblings.indexOf(node), 1);
    siblings.unshift(node);
  }

  /** Build from a plain list of moves. */
  static fromMoves(startFen, moves) {
    const tree = new MoveTree(startFen);
    for (const move of moves) if (!tree.add(move)) break;
    tree.toStart();
    return tree;
  }

  // ---------- PGN with variations ----------
  #moveNumber(ply) { return this.startMoveNumber + Math.floor((ply - 1 + (this.startsWithBlack ? 1 : 0)) / 2); }
  #isWhitePly(ply) { return (ply - 1 + (this.startsWithBlack ? 1 : 0)) % 2 === 0; }
  #token(node, forceNumber) {
    const white = this.#isWhitePly(node.ply), number = this.#moveNumber(node.ply);
    if (white) return `${number}. ${node.san}`;
    return forceNumber ? `${number}... ${node.san}` : node.san;
  }
  #emit(parent, forceNumber) {
    if (!parent.children.length) return '';
    const [main, ...alternatives] = parent.children;
    let text = this.#token(main, forceNumber);
    for (const alt of alternatives) text += ` (${this.#token(alt, true)}${this.#emit(alt, false) ? ' ' + this.#emit(alt, false) : ''})`;
    const rest = this.#emit(main, alternatives.length > 0);
    return rest ? `${text} ${rest}` : text;
  }

  /** Movetext only, e.g. "1. e4 e5 (1... c5 2. Nf3) 2. Nf3". */
  movetext() { return this.#emit(this.root, this.startsWithBlack); }

  /** Full PGN with variations. */
  toPgn(headers = {}) {
    const lines = Object.entries(headers).map(([key, value]) => `[${key} "${value}"]`);
    if (this.startFen !== START) lines.push('[SetUp "1"]', `[FEN "${this.startFen}"]`);
    return `${lines.join('\n')}${lines.length ? '\n\n' : ''}${this.movetext()}${headers.Result ? ` ${headers.Result}` : ' *'}`;
  }

  /** Mainline-only PGN (what the game review expects). */
  mainlinePgn() {
    const game = new Chess(this.startFen);
    for (const node of this.mainline()) game.move({ from: node.from, to: node.to, promotion: node.promotion });
    return game.pgn();
  }
}
