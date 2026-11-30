// Small reusable widgets: evaluation bar, sparkline, eval graph.
import { winPercent } from './engine.js';

export function createEvalBar(container) {
  container.classList.add('eval-bar');
  container.innerHTML = '<div class="eval-black"></div><div class="eval-white"></div><span class="eval-label">0.0</span>';
  const white = container.querySelector('.eval-white'), label = container.querySelector('.eval-label');
  return {
    /** cp is centipawns from White's view; `text` overrides the label (e.g. "M3"). */
    set(cp, text, orientation = 'w') {
      const percent = Math.max(3, Math.min(97, winPercent(cp)));
      white.style.height = `${percent}%`;
      container.classList.toggle('flipped', orientation === 'b');
      const shown = text ?? (Math.abs(cp) >= 9000 ? 'M' : (Math.abs(cp) / 100).toFixed(1));
      label.textContent = shown.replace(/^[+-]/, '');
      label.classList.toggle('dark-label', cp >= 0);
      label.style.top = cp >= 0 ? 'auto' : '4px';
      label.style.bottom = cp >= 0 ? '4px' : 'auto';
    },
  };
}

/** Tiny line chart. points: numbers. Returns an SVG string. */
export function sparkline(points, { width = 220, height = 60, color = '#81b64c' } = {}) {
  if (points.length < 2) return `<svg viewBox="0 0 ${width} ${height}" class="spark"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#8b8987" font-size="11">Play games to build a graph</text></svg>`;
  const low = Math.min(...points), high = Math.max(...points), span = Math.max(1, high - low);
  const coords = points.map((value, i) => `${(i / (points.length - 1)) * (width - 8) + 4},${height - 6 - ((value - low) / span) * (height - 12)}`);
  return `<svg viewBox="0 0 ${width} ${height}" class="spark" preserveAspectRatio="none"><polyline points="${coords.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

/** Evaluation graph: values are White win percentages per ply (0-100). */
export function evalGraph(values, onClick) {
  const width = 600, height = 90;
  const points = values.map((value, i) => [(i / Math.max(1, values.length - 1)) * width, height - (value / 100) * height]);
  const line = points.map(point => point.join(',')).join(' ');
  const wrapper = document.createElement('div');
  wrapper.className = 'eval-graph';
  wrapper.innerHTML = `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><rect width="${width}" height="${height}" fill="#3a3835"/><polygon points="0,${height} ${line} ${width},${height}" fill="#f2f2f2"/><line x1="0" x2="${width}" y1="${height / 2}" y2="${height / 2}" stroke="#81b64c" stroke-opacity=".6" stroke-dasharray="4 4"/><line class="cursor" x1="0" x2="0" y1="0" y2="${height}" stroke="#81b64c" stroke-width="2"/></svg>`;
  const cursor = wrapper.querySelector('.cursor');
  wrapper.addEventListener('click', event => {
    const rect = wrapper.getBoundingClientRect();
    onClick?.(Math.round(((event.clientX - rect.left) / rect.width) * (values.length - 1)));
  });
  wrapper.setCursor = index => { const x = (index / Math.max(1, values.length - 1)) * width; cursor.setAttribute('x1', x); cursor.setAttribute('x2', x); };
  return wrapper;
}
