// "idtrackerai → end" of the Annotate tab (Shift+T): which frames it writes and what its confirmation says. The frames
// after the open one up to the end of its scene (the scene of the list, or the temporary scene of a Check labels
// finding), never the open frame or one before it; `saved` (the frames saved, annotated: Map / Set / function) are
// overwritten, `carried` (frames holding changes carried here, not saved yet) dropped.
const has = (set, fn) => (!set ? false : typeof set === 'function' ? set(fn) : set.has(fn));

// -> null (no scene, or the open frame is its last) or {first, last, frames, saved, carried}
export const trackingPlan = (current, scene, saved, carried) => {
  if (current == null || !scene) return null;
  const last = scene.start + scene.length - 1;
  if (current < scene.start || current >= last) return null;
  const first = current + 1;
  const frames = Array.from({ length: last - current }, (_, i) => first + i);
  return {
    first, last, frames,
    saved: frames.filter((f) => has(saved, f)).length,
    carried: frames.filter((f) => has(carried, f)).length,
  };
};

const n = (x) => x.toLocaleString('en-US');

// the window.confirm text: how many frames, how many of them already saved (overwritten); saveHere: the open frame's
// own changes are saved first
export const trackingConfirm = (current, plan, { temp = false, saveHere = false } = {}) => {
  const { first, last, frames, saved, carried } = plan;
  const k = frames.length;
  return `Replace the boxes of the ${k} frame${k === 1 ? '' : 's'} after frame ${n(current)} `
    + `(${n(first)}–${n(last)}, to the end of the ${temp ? 'Check labels scene' : 'scene'}) with idtrackerai's boxes and save them?\n\n`
    + `${saved} of them ${saved === 1 ? 'is' : 'are'} already saved (human edits): ${saved ? `${saved === 1 ? 'its' : 'their'} boxes will be overwritten` : 'none is overwritten'}.`
    + (carried ? `\n${carried} ${carried === 1 ? 'has' : 'have'} changes carried here and not saved yet: dropped.` : '')
    + `\n\nFrame ${n(current)} and the frames before it are not changed${saveHere ? ' (your changes to it are saved first, as when you leave it)' : ''}.`
    + ' Undo: ↶ Undo idtrackerai, or Ctrl+Z.';
};
