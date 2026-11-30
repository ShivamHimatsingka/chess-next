// Interactive chessboard: click-to-move, drag-and-drop, promotion picker,
// slide animation, user arrows/marks (right-drag) and engine arrows.
import { settings } from './store.js';
import { PIECE_SETS, pieceUrl } from './pieces.js';
import { Chess } from '../vendor/chess.js';
import { $ } from './util.js';

// U+FE0E forces text (not emoji) presentation, which matters for the pawn on Apple platforms.
export const GLYPH = { k: '♚\uFE0E', q: '♛\uFE0E', r: '♜\uFE0E', b: '♝\uFE0E', n: '♞\uFE0E', p: '♟\uFE0E' };
const FILES = 'abcdefgh';
const MARK_COLORS = ['#eb6150', '#f0b429', '#4aa3ff', '#6bc46d'];
const SVG_NS = 'http://www.w3.org/2000/svg';

export const squareName = (file, rank) => FILES[file] + (rank + 1);
const fileOf = sq => FILES.indexOf(sq[0]);
const rankOf = sq => Number(sq[1]) - 1;

/** Style a span as a piece image for the user's chosen set (or a text glyph for the glyph set). */
export function stylePiece(span, piece, setKey = settings.pieces) {
  if (PIECE_SETS[setKey]?.glyph || !PIECE_SETS[setKey]) {
    span.classList.add('glyph');
    span.textContent = GLYPH[piece.type];
  } else {
    span.classList.add('svg');
    span.style.backgroundImage = pieceUrl(setKey, piece.color, piece.type);
  }
  return span;
}

export function pieceElement(piece, extra = '', setKey = settings.pieces) {
  const span = document.createElement('span');
  span.className = `piece ${piece.color} ${extra}`.trim();
  span.dataset.type = piece.type;
  span.setAttribute('aria-hidden', 'true');
  return stylePiece(span, piece, setKey);
}

/** HTML string version, for templates (captured pieces etc.). */
export function pieceHtml(piece, extra = '', setKey = settings.pieces) {
  return pieceElement(piece, extra, setKey).outerHTML;
}

/**
 * Options:
 *  - onMove({from,to,promotion}): called when the user completes a move.
 *  - canMove(piece, square): whether the user may pick up this piece (default: side to move).
 *  - interactive: boolean
 */
export class Board {
  constructor(root, options = {}) {
    this.root = root;
    this.options = options;
    this.game = null;
    this.orientation = options.orientation || 'w';
    this.interactive = options.interactive !== false;
    this.selected = null;
    this.targets = [];
    this.lastMove = null;
    this.marks = [];
    this.engineArrows = [];
    this.hints = [];
    this.premove = null;       // {from,to} queued move, shown in red
    this.premoveMode = false;  // current selection is for a premove
    this.drag = null;
    this.rightStart = null;
    this.squares = new Map();
    this.#build();
  }

  #build() {
    this.root.classList.add('board');
    this.root.replaceChildren();
    this.root.tabIndex = 0;
    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        const name = squareName(file, rank), el = document.createElement('div');
        el.className = `square ${(file + rank) % 2 === 0 ? 'dark' : 'light'}`;
        el.dataset.square = name;
        this.squares.set(name, el);
        this.root.append(el);
      }
    }
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'board-arrows');
    this.svg.setAttribute('viewBox', '0 0 800 800');
    this.svg.setAttribute('aria-hidden', 'true');
    this.root.append(this.svg);
    this.#layout();
    this.root.addEventListener('pointerdown', event => this.#pointerDown(event));
    this.root.addEventListener('contextmenu', event => event.preventDefault());
    this.moveHandler = event => this.#pointerMove(event);
    this.upHandler = event => this.#pointerUp(event);
    window.addEventListener('pointermove', this.moveHandler);
    window.addEventListener('pointerup', this.upHandler);
    // Touch scrolling or a system gesture can cancel a drag; never leave a ghost piece behind.
    this.cancelHandler = () => this.#cancelDrag();
    window.addEventListener('pointercancel', this.cancelHandler);
  }

  #cancelDrag() {
    if (this.drag?.ghost) { this.drag.ghost.remove(); this.drag.source.style.opacity = ''; }
    this.drag = null;
    this.rightStart = null;
  }

  destroy() {
    window.removeEventListener('pointermove', this.moveHandler);
    window.removeEventListener('pointerup', this.upHandler);
    window.removeEventListener('pointercancel', this.cancelHandler);
    this.drag?.ghost.remove();
  }

  #layout() {
    const flipped = this.orientation === 'b';
    for (const [name, el] of this.squares) {
      const file = fileOf(name), rank = rankOf(name);
      el.style.gridColumn = String((flipped ? 7 - file : file) + 1);
      el.style.gridRow = String((flipped ? rank : 7 - rank) + 1);
      el.classList.toggle('coord-rank', flipped ? file === 7 : file === 0);
      el.classList.toggle('coord-file', flipped ? rank === 7 : rank === 0);
    }
  }

  setOrientation(color) {
    this.orientation = color;
    this.#layout();
    this.render();
  }

  flip() { this.setOrientation(this.orientation === 'w' ? 'b' : 'w'); }

  /** Show a position. `lastMove` is {from,to}; `animate` slides the moved piece. */
  setPosition(game, { lastMove = null, animate = false } = {}) {
    const previous = this.game ? this.#snapshot() : null;
    this.game = game;
    this.lastMove = lastMove;
    this.clearSelection(false);
    this.render();
    if (animate && previous && lastMove && settings.animation) this.#animate(lastMove, previous);
  }

  #snapshot() {
    const snapshot = new Map();
    for (const row of this.game.board()) for (const piece of row) if (piece) snapshot.set(piece.square, piece);
    return snapshot;
  }

  setInteractive(value) { this.interactive = value; if (!value) this.clearSelection(); }
  setEngineArrows(arrows) { this.engineArrows = arrows || []; this.#drawArrows(); }
  setHints(squares) { this.hints = squares || []; this.render(); }
  setPremove(move) { this.premove = move; this.render(); }
  clearMarks() { this.marks = []; this.#drawArrows(); }

  clearSelection(render = true) {
    this.selected = null;
    this.targets = [];
    if (render) this.render();
  }

  render() {
    if (!this.game) return;
    const turn = this.game.turn(), inCheck = this.game.isCheck();
    for (const [name, el] of this.squares) {
      el.querySelector('.piece')?.remove();
      el.querySelector('.legal')?.remove();
      const piece = this.game.get(name);
      el.className = `square ${(fileOf(name) + rankOf(name)) % 2 === 0 ? 'dark' : 'light'}`;
      el.classList.toggle('coord-rank', this.orientation === 'b' ? fileOf(name) === 7 : fileOf(name) === 0);
      el.classList.toggle('coord-file', this.orientation === 'b' ? rankOf(name) === 7 : rankOf(name) === 0);
      el.dataset.rank = name[1];
      el.dataset.file = name[0];
      if (piece) el.append(pieceElement(piece));
      if (settings.highlights && this.lastMove && (name === this.lastMove.from || name === this.lastMove.to)) el.classList.add('last-move');
      if (name === this.selected) el.classList.add('selected');
      if (inCheck && piece?.type === 'k' && piece.color === turn) el.classList.add('in-check');
      if (this.hints.includes(name)) el.classList.add('hint');
      if (this.premove && (name === this.premove.from || name === this.premove.to)) el.classList.add('premove');
      if (this.targets.includes(name) && settings.legalMoves) {
        el.classList.add(piece ? 'target-capture' : 'target');
        el.append(Object.assign(document.createElement('i'), { className: 'legal' }));
      }
      const mark = this.marks.find(item => item.type === 'square' && item.square === name);
      if (mark) { el.classList.add('marked'); el.style.setProperty('--mark', MARK_COLORS[mark.color]); } else el.style.removeProperty('--mark');
    }
    this.#drawArrows();
  }

  // ----- animation -----
  #animate(move, previous) {
    const to = this.squares.get(move.to), piece = to?.querySelector('.piece');
    const movedFrom = previous.get(move.from);
    if (!piece || !movedFrom) return;
    const [dx, dy] = this.#delta(move.from, move.to);
    piece.style.transition = 'none';
    piece.style.transform = `translate(${dx * 100}%, ${dy * 100}%)`;
    piece.style.zIndex = '6';
    void piece.offsetWidth;
    piece.style.transition = 'transform 140ms ease-out';
    piece.style.transform = '';
    setTimeout(() => { piece.style.transition = ''; piece.style.zIndex = ''; }, 180);
  }

  #delta(from, to) {
    const sign = this.orientation === 'b' ? -1 : 1;
    return [sign * (fileOf(from) - fileOf(to)), -sign * (rankOf(from) - rankOf(to))];
  }

  // ----- pointer handling -----
  #squareAt(event) {
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.square');
    return el && this.root.contains(el) ? el.dataset.square : null;
  }

  #pointerDown(event) {
    if (this.promotionPicker) {
      if (!event.target.closest('.promotion-picker')) this.#closePromotion();
      return;
    }
    const square = this.#squareAt(event);
    if (!square) return;
    if (event.button === 2) {
      event.preventDefault();
      this.rightStart = square;
      return;
    }
    if (event.button !== 0) return;
    if (this.marks.length) { this.marks = []; this.#drawArrows(); this.render(); }
    if (!this.interactive || !this.game) return;
    if (this.selected && this.targets.includes(square)) { this.#attemptMove(this.selected, square); return; }
    const piece = this.game.get(square);
    let allowed = Boolean(piece) && (this.options.canMove ? this.options.canMove(piece, square) : piece.color === this.game.turn());
    let premove = false;
    if (!allowed && piece && this.options.canPremove?.(piece, square)) { allowed = true; premove = true; }
    if (!allowed) {
      if (this.premove) { this.premove = null; this.options.onPremove?.(null); }
      this.clearSelection();
      return;
    }
    this.premoveMode = premove;
    this.selected = square;
    this.targets = premove ? this.#premoveTargets(square) : this.game.moves({ square, verbose: true }).map(move => move.to);
    this.render();
    const el = this.squares.get(square).querySelector('.piece');
    if (el) this.drag = { from: square, startX: event.clientX, startY: event.clientY, started: false, source: el, piece };
  }

  #pointerMove(event) {
    if (!this.drag) return;
    const drag = this.drag;
    if (!drag.started) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
      drag.started = true;
      const size = this.root.getBoundingClientRect().width / 8;
      drag.ghost = pieceElement(drag.piece, 'ghost');
      drag.ghost.style.cssText = `position:fixed;width:${size}px;height:${size}px;pointer-events:none;z-index:50;font-size:${size * 0.82}px`;
      document.body.append(drag.ghost);
      drag.source.style.opacity = '0.25';
    }
    const size = this.root.getBoundingClientRect().width / 8;
    drag.ghost.style.left = `${event.clientX - size / 2}px`;
    drag.ghost.style.top = `${event.clientY - size / 2}px`;
  }

  #pointerUp(event) {
    if (this.rightStart) {
      const from = this.rightStart;
      this.rightStart = null;
      const to = this.#squareAt(event);
      if (to) this.#toggleMark(from === to ? { type: 'square', square: from } : { type: 'arrow', from, to });
      return;
    }
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    if (!drag.started) return;
    drag.ghost.remove();
    drag.source.style.opacity = '';
    const to = this.#squareAt(event);
    if (to && to !== drag.from && this.targets.includes(to)) this.#attemptMove(drag.from, to);
  }

  #toggleMark(mark) {
    const same = item => item.type === mark.type && (mark.type === 'square' ? item.square === mark.square : item.from === mark.from && item.to === mark.to);
    const index = this.marks.findIndex(same);
    if (index < 0) this.marks.push({ ...mark, color: 0 });
    else if (this.marks[index].color < MARK_COLORS.length - 1) this.marks[index].color++;
    else this.marks.splice(index, 1);
    this.render();
  }

  /** Squares a piece could reach if it were its side's turn (used for premoves). */
  #premoveTargets(square) {
    try {
      const parts = this.game.fen().split(' ');
      parts[1] = parts[1] === 'w' ? 'b' : 'w';
      parts[3] = '-';
      return new Chess(parts.join(' '), { skipValidation: true }).moves({ square, verbose: true }).map(move => move.to);
    } catch { return []; }
  }

  #attemptMove(from, to) {
    if (this.premoveMode) {
      const piece = this.game.get(from), lastRank = (piece?.color === 'w' && to[1] === '8') || (piece?.color === 'b' && to[1] === '1');
      const move = { from, to, ...(piece?.type === 'p' && lastRank ? { promotion: 'q' } : {}) };
      this.premove = { from, to };
      this.clearSelection(false);
      this.premoveMode = false;
      this.options.onPremove?.(move);
      this.render();
      return;
    }
    const move = this.game.moves({ square: from, verbose: true }).find(item => item.to === to);
    if (!move) return;
    if (move.promotion) {
      if (settings.autoQueen) { this.#commit({ from, to, promotion: 'q' }); return; }
      this.#showPromotion(from, to, move.color);
      return;
    }
    this.#commit({ from, to });
  }

  #commit(move) {
    this.clearSelection(false);
    this.options.onMove?.(move);
  }

  #showPromotion(from, to, color) {
    this.#closePromotion();
    const picker = document.createElement('div');
    picker.className = 'promotion-picker';
    const target = this.squares.get(to), flipped = this.orientation === 'b';
    const atTop = (flipped ? rankOf(to) === 0 : rankOf(to) === 7);
    picker.style.gridColumn = target.style.gridColumn;
    picker.style.gridRow = atTop ? '1 / span 4' : '5 / span 4';
    const order = atTop ? ['q', 'n', 'r', 'b'] : ['b', 'r', 'n', 'q'];
    for (const type of order) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', `Promote to ${type}`);
      button.append(pieceElement({ color, type }));
      button.addEventListener('click', event => {
        event.stopPropagation();
        this.#closePromotion();
        this.#commit({ from, to, promotion: type });
      });
      picker.append(button);
    }
    this.promotionPicker = picker;
    this.root.append(picker);
  }

  #closePromotion() {
    this.promotionPicker?.remove();
    this.promotionPicker = null;
  }

  // ----- arrows -----
  #center(square) {
    const flipped = this.orientation === 'b', file = fileOf(square), rank = rankOf(square);
    return { x: ((flipped ? 7 - file : file) + 0.5) * 100, y: ((flipped ? rank : 7 - rank) + 0.5) * 100 };
  }

  #drawArrows() {
    this.svg.replaceChildren();
    const defs = document.createElementNS(SVG_NS, 'defs');
    const colors = [...MARK_COLORS, '#3b8ee6', '#f58b2a'];
    colors.forEach((color, index) => {
      const marker = document.createElementNS(SVG_NS, 'marker');
      marker.setAttribute('id', `arrowhead-${this.root.id || 'b'}-${index}`);
      marker.setAttribute('viewBox', '0 0 10 10');
      marker.setAttribute('refX', '6');
      marker.setAttribute('refY', '5');
      marker.setAttribute('markerWidth', '3.4');
      marker.setAttribute('markerHeight', '3.4');
      marker.setAttribute('orient', 'auto');
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M0 0L10 5L0 10z');
      path.setAttribute('fill', color);
      marker.append(path);
      defs.append(marker);
    });
    this.svg.append(defs);
    const drawArrow = (from, to, colorIndex, opacity, width) => {
      const a = this.#center(from), b = this.#center(to), line = document.createElementNS(SVG_NS, 'line');
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1, trim = 22;
      line.setAttribute('x1', a.x);
      line.setAttribute('y1', a.y);
      line.setAttribute('x2', b.x - ((b.x - a.x) / length) * trim);
      line.setAttribute('y2', b.y - ((b.y - a.y) / length) * trim);
      line.setAttribute('stroke', colors[colorIndex]);
      line.setAttribute('stroke-width', width);
      line.setAttribute('stroke-opacity', opacity);
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('marker-end', `url(#arrowhead-${this.root.id || 'b'}-${colorIndex})`);
      this.svg.append(line);
    };
    for (const arrow of this.engineArrows) drawArrow(arrow.from, arrow.to, arrow.color ?? 4, arrow.opacity ?? 0.75, arrow.width ?? 16);
    for (const mark of this.marks) {
      if (mark.type === 'arrow') drawArrow(mark.from, mark.to, mark.color, 0.8, 17);
    }
  }
}

export function boardFrame(id = 'board') {
  return `<div class="board-wrap"><div class="board" id="${id}"></div></div>`;
}

export { $ };
