// "Carry labels" memory of the Annotate tab: the labels a person gave idtrackerai fragment stretches in this session, per
// chunk: segment key -> [[frame, label, seq]] (seq: order of the action). Which label a stretch has is the one given LAST,
// wherever in the chunk it was given, as the server's relabel_fragments writes every saved frame of the chunk with the
// newest label. Until v1.38.1 the label given at the nearest frame before won, however old: a label given at frame
// 1024539 at 23:19 beat the correction made at 1024538 / 1024578 at 23:26 in the unsaved frames 1024554-1024557 of
// FlyHostel3_18X_2026-11-23 (chunk 72), which Save all then wrote with the old, swapped labels.
let counter = 0;

// note that `label` was given to the stretch `key` at `frame` now
export const noteLabel = (byFrag, key, frame, label) => {
  const list = (byFrag.get(key) || []).filter(([n]) => n !== frame);
  counter += 1;
  list.push([frame, label, counter]);
  list.sort((a, b) => a[0] - b[0]);
  byFrag.set(key, list);
  return list;
};

// the label of the stretch in frame fn: [frame, label] of the last action given at another frame, else null
export const sessionLabel = (list, fn) => {
  let best = null;
  for (const entry of list || []) {
    if (entry[0] === fn) continue;
    if (!best || (entry[2] ?? 0) > (best[2] ?? 0)) best = entry;
  }
  return best;
};
