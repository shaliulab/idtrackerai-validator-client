// The temporary scene a Check labels finding opens in the Annotate tab: exactly the frames flagged, i.e. the SAVED frames
// of its stretch (from the frame of the change, `frame`, to its last wrong frame, `until`), first to last, so F / D walk
// only them until "Back to scenes" (the frame before stays one click away: the bar's Before). FH3 18X chunk 72 at 23:45
// on 2026-12-17: the finding at 1024553 (wrong until 1024577) is frames 1024553–1024557, the one at 1027051 (wrong to
// the chunk's end) frames 1027051–1027052. Without saved frames there (or without the saved set): the frame alone.
export const TEMP_K = -1;              // its k: no scene of the list has it
export const TEMP_SCENE_MAX = 5000;    // frames at most (as a scene of scene_qc.csv); the end is cut beyond

const has = (saved, fn) => (typeof saved === 'function' ? saved(fn) : saved.has(fn));

export const tempSceneOf = (e, saved = null) => {
  const lo = e.frame;
  const hi = Math.max(e.until ?? e.frame, e.frame);
  let start = lo;
  let end = lo;
  if (saved) {
    let first = null;
    let last = null;
    for (let fn = lo; fn <= hi; fn += 1) {
      if (has(saved, fn)) { if (first == null) first = fn; last = fn; }
    }
    if (first != null) { start = first; end = last; }
  }
  const length = Math.min(end - start + 1, TEMP_SCENE_MAX);
  return { start, length, frame: start, sig: e.sig, flies: e.flies || [],
           kind: e.kind, cut: end - start + 1 > TEMP_SCENE_MAX };
};

// the frame F (d = 1) / D (d = -1) opens from `fn` inside it, null at its ends; Shift (`scene`): its last / first frame
export const stepInside = (place, fn, d, scene = false) => {
  if (scene) return d > 0 ? place.start + place.length - 1 : place.start;
  const target = fn + d;
  return target >= place.start && target < place.start + place.length ? target : null;
};
