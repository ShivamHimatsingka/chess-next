// Piece sets: original SVG artwork drawn for this project, in two silhouettes
// ("staunton" and "geometric") combined with several colour treatments.
// Images are generated as data URIs and cached.

const A = {
  // Detailed, traditional silhouettes
  p: p => `<circle cx="22.5" cy="13" r="5.2" ${p.f}/><path d="M17.2 19.5c2.8 1.5 7.8 1.5 10.6 0v1.6c-1.6.6-2.3 1.8-2.6 3.2 2.3 3 3.8 7.3 3.8 13.2h-13.2c0-5.900 1.500-10.200 3.800-13.200-.3-1.400-1-2.600-2.600-3.200z" ${p.f}/><rect x="12.500" y="36.500" width="20" height="4" rx="1.600" ${p.f}/>`,
  r: p => `<path d="M13 11h4.500v3.500h3V11h4v3.500h3V11H32v9H13z" ${p.f}/><path d="M15.500 20h14l1.200 15.500H14.300z" ${p.f}/><rect x="11.500" y="35.500" width="22" height="5.500" rx="1.600" ${p.f}/><path d="M15 25h15" ${p.l}/>`,
  n: p => `<path d="M12 37c.5-8 3-12.500 7.500-15.500-2.500 0-5 1-7 3-1.500-1-3.500-2.500-4-4 1-3 3.500-6 7.500-8l1-4 3 2.500c1.500-.5 2.500-.5 4-.2 7 1.700 11 7.700 11 15.200 0 4-.5 7.500-.5 11z" ${p.f}/><circle cx="18.500" cy="15.500" r="1.400" ${p.e}/><path d="M10 20.500l3 .8" ${p.l}/><rect x="11.500" y="36.500" width="23" height="4.500" rx="1.600" ${p.f}/>`,
  b: p => `<circle cx="22.500" cy="8.500" r="2.800" ${p.f}/><path d="M22.500 11c6 4.500 7 10 4 13.500h-8c-3-3.500-2-9 4-13.500z" ${p.f}/><path d="M22.500 15v4M20.500 17h4" ${p.l}/><rect x="16" y="24" width="13" height="3.200" rx="1.600" ${p.f}/><path d="M19 27h7l1.800 9H17.200z" ${p.f}/><rect x="12" y="35.500" width="21" height="5" rx="1.600" ${p.f}/>`,
  q: p => `<circle cx="11.500" cy="13" r="2.400" ${p.f}/><circle cx="17" cy="9.500" r="2.400" ${p.f}/><circle cx="22.500" cy="8.500" r="2.400" ${p.f}/><circle cx="28" cy="9.500" r="2.400" ${p.f}/><circle cx="33.500" cy="13" r="2.400" ${p.f}/><path d="M12.500 15.500L17 28l2.600-13 2.900 13 2.900-13L28 28l4.500-12.500L31 33H14z" ${p.f}/><rect x="13.500" y="32" width="18" height="4" rx="1.600" ${p.f}/><rect x="12" y="36" width="21" height="4.500" rx="1.600" ${p.f}/>`,
  k: p => `<path d="M21 3h3v3h3v3h-3v3h-3V9h-3V6h3z" ${p.f}/><path d="M22.500 13c7.500 0 12 6 10 14-1 3.500-1.500 5.500-1.500 8.500H14c0-3-.5-5-1.500-8.500-2-8 2.500-14 10-14z" ${p.f}/><path d="M16 24c2 2 11 2 13 0" ${p.l}/><rect x="13.500" y="32" width="18" height="4" rx="1.600" ${p.f}/><rect x="12" y="36" width="21" height="4.500" rx="1.600" ${p.f}/>`,
};

const B = {
  // Flat, geometric silhouettes
  p: p => `<circle cx="22.500" cy="14.500" r="6.500" ${p.f}/><path d="M15 36l4-13h7l4 13z" ${p.f}/><rect x="12.500" y="36" width="20" height="4" rx="1" ${p.f}/>`,
  r: p => `<path d="M13 9h19v8l-3 3v14h3v5H13v-5h3V20l-3-3z" ${p.f}/><path d="M13 13h19" ${p.l}/>`,
  n: p => `<path d="M14 37V30l6-8-7-1 5-12 5-3 3 3c7 1 11 8 11 19v9z" ${p.f}/><circle cx="21" cy="14.500" r="1.500" ${p.e}/>`,
  b: p => `<path d="M22.500 6l9 16-5 3 3 12H15.500l3-12-5-3z" ${p.f}/><circle cx="22.500" cy="6" r="2.500" ${p.f}/><path d="M22.500 13v7M19 16.500h7" ${p.l}/>`,
  q: p => `<path d="M9 13l6.500 16L22.500 9l7 20L36 13l-3 24H12z" ${p.f}/><circle cx="9" cy="12" r="2.400" ${p.f}/><circle cx="22.500" cy="8" r="2.400" ${p.f}/><circle cx="36" cy="12" r="2.400" ${p.f}/>`,
  k: p => `<path d="M20.500 3h4v4h4v4h-4v4h-4v-4h-4V7h4z" ${p.f}/><path d="M22.500 16l11 10-3 11H14.500l-3-11z" ${p.f}/>`,
};

const GEOMETRY = { staunton: A, geometric: B };

export const PIECE_SETS = {
  classic: { label: 'Classic', geometry: 'staunton', w: { fill: '#ffffff', stroke: '#2b2b2b' }, b: { fill: '#2a2a2a', stroke: '#000000', detail: '#bdbdbd' }, width: 1.3 },
  ivory: { label: 'Ivory & Ebony', geometry: 'staunton', w: { fill: '#f1e2bd', stroke: '#5b4528' }, b: { fill: '#3b2b1d', stroke: '#150d06', detail: '#d6b98a' }, width: 1.3 },
  royal: { label: 'Royal', geometry: 'staunton', w: { fill: '#f6e7a1', stroke: '#6b5300' }, b: { fill: '#3d2a73', stroke: '#1a0f3d', detail: '#e5d58a' }, width: 1.3 },
  blueprint: { label: 'Blueprint', geometry: 'staunton', w: { fill: '#dce9f8', stroke: '#27508f' }, b: { fill: '#27508f', stroke: '#0e2447', detail: '#dce9f8' }, width: 1.2 },
  neon: { label: 'Neon', geometry: 'staunton', w: { fill: '#7ff3ff', stroke: '#007c91' }, b: { fill: '#ff5fd9', stroke: '#7a0b60', detail: '#fff0fb' }, width: 1.3 },
  flat: { label: 'Flat', geometry: 'geometric', w: { fill: '#f4f4f4', stroke: '#4a4a4a' }, b: { fill: '#3a3a3a', stroke: '#111111', detail: '#dddddd' }, width: 1 },
  wood: { label: 'Wood', geometry: 'geometric', w: { fill: '#e7c58b', stroke: '#6f4a1e' }, b: { fill: '#6b4423', stroke: '#2a1808', detail: '#e2c08a' }, width: 1.2 },
  mono: { label: 'Monochrome', geometry: 'geometric', w: { fill: 'none', stroke: '#f0f0f0', detail: '#f0f0f0' }, b: { fill: 'none', stroke: '#111111', detail: '#111111' }, width: 2, outlineOnly: true },
  glyph: { label: 'Text glyphs', glyph: true },
};
export const DEFAULT_SET = 'classic';

const cache = new Map();

export function pieceSvg(setKey, color, type) {
  const set = PIECE_SETS[setKey] && !PIECE_SETS[setKey].glyph ? PIECE_SETS[setKey] : PIECE_SETS[DEFAULT_SET];
  const side = set[color];
  const attrs = {
    f: `fill="${side.fill}" stroke="${side.stroke}" stroke-width="${set.width}" stroke-linejoin="round" stroke-linecap="round"`,
    l: `fill="none" stroke="${side.detail || side.stroke}" stroke-width="${set.outlineOnly ? 1.4 : 1}" stroke-linecap="round"`,
    e: `fill="${side.detail || side.stroke}" stroke="none"`,
  };
  // Eyes and slits read best in the opposite tone of the piece body.
  if (!set.outlineOnly) attrs.l = `fill="none" stroke="${color === 'w' ? side.stroke : side.detail}" stroke-width="1" stroke-linecap="round"`;
  if (!set.outlineOnly) attrs.e = `fill="${color === 'w' ? side.stroke : side.detail}" stroke="none"`;
  const shapes = GEOMETRY[set.geometry][type](attrs);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">${shapes}</svg>`;
}

/** CSS `url(...)` value for a piece image (cached). */
export function pieceUrl(setKey, color, type) {
  const key = `${setKey}:${color}${type}`;
  let url = cache.get(key);
  if (!url) {
    url = `url("data:image/svg+xml;utf8,${encodeURIComponent(pieceSvg(setKey, color, type))}")`;
    cache.set(key, url);
  }
  return url;
}
