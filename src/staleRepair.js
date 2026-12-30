// Boxes left behind by their flies (server: stale_boxes.py), the parts of StaleBoxes.js without a screen: what is missing
// before the repair can be previewed, which part of the frame to show, which chunks to ask about again after a save.

// the flies the two ends name otherwise: [[fragment, name in the first, name in the last]]
export const endsDiffer = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])]
  .filter((f) => (a?.[f] || '') !== (b?.[f] || '')).map((f) => [f, a?.[f] || '', b?.[f] || '']);

// why the repair cannot be previewed yet (null: it can). names: {fragment: label} of each end, checked: [first, last],
// frames: [first, last]; unsaved: there are changes not saved in these frames
export const notReady = (names, checked, frames, unsaved) => {
  for (const i of [0, 1]) {
    const given = Object.values(names[i] || {});
    if (!given.length || given.some((x) => !x)) return `Name every fly in frame ${frames[i]}`;
    if (new Set(given).size < given.length) return `Two flies have the same name in frame ${frames[i]}`;
  }
  const differ = endsDiffer(names[0], names[1]);
  if (differ.length) {
    return `The two frames give different names (${differ.map(([, a, b]) => `${a} / ${b}`).join(', ')}): one of them is wrong, or the flies `
      + 'swapped in between. Nothing is repaired from them: open the wrong one in the editor, or correct its names here';
  }
  if (unsaved) return 'There are changes not saved in these frames: Save all (Ctrl+S) first';
  const open = [0, 1].filter((i) => !checked[i]);
  if (open.length) return `Check frame ${open.map((i) => frames[i]).join(' and frame ')} first: is each name on the right fly?`;
  return null;
};

// a square of the frame (its width and height: size) holding these rectangles [x0, y0, x1, y1] with room around them
export const regionOf = (rects, size, { pad = 120, min = 500 } = {}) => {
  const [w, h] = size;
  const list = rects.filter(Boolean);
  if (!list.length) return { x: 0, y: 0, w, h };
  const x0 = Math.min(...list.map((r) => r[0])) - pad;
  const y0 = Math.min(...list.map((r) => r[1])) - pad;
  const x1 = Math.max(...list.map((r) => r[2])) + pad;
  const y1 = Math.max(...list.map((r) => r[3])) + pad;
  const side = Math.min(Math.max(x1 - x0, y1 - y0, min), Math.max(w, h));
  const clamp = (c, max) => Math.max(0, Math.min(max - side, c - side / 2));
  return { x: clamp((x0 + x1) / 2, w), y: clamp((y0 + y1) / 2, h), w: Math.min(side, w), h: Math.min(side, h) };
};

export const rectOf = (b) => [b.x0, b.y0, b.x1, b.y1];

// what of the saved frames changed since `before` (as returned last): {seen: Map chunk -> key, chunks: [changed]}.
// annotated: [{frame_number, updated}]
export const chunksChanged = (annotated, chunksize, before) => {
  const seen = new Map();
  for (const a of annotated) {
    const c = Math.floor(a.frame_number / chunksize);
    const s = seen.get(c) || [0, 0, 0];
    seen.set(c, [s[0] + 1, Math.max(s[1], a.updated || 0), s[2] + (a.updated || 0)]);
  }
  for (const [c, s] of seen) seen.set(c, s.join('|'));
  const chunks = before ? [...new Set([...seen.keys(), ...before.keys()])].filter((c) => seen.get(c) !== before.get(c)) : [...seen.keys()];
  return { seen, chunks: chunks.sort((a, b) => a - b) };
};

// the stretches known with those of these chunks replaced by what was found now, in frame order
export const mergeFound = (known, chunks, found) => [...known.filter((s) => !chunks.includes(s.chunk)), ...found]
  .sort((a, b) => a.first - b.first);
