// "Copy region forward" of the Annotate tab (C): which frames it writes. The next N frames, but never beyond the end of
// the scene of the open frame (the scene of the list, or the temporary scene of a Check labels finding, as "idtrackerai
// → end"): nobody looks at the frames after a scene, and the copied boxes stayed behind there while the flies walked
// away (FH1 12X 2026-12-18: 1,758 such frames saved, about half of the repeated saves went into repairing them).
export const FORWARD_MAX = 500;      // frames written at most

// -> {first, last, frames, asked, cut (the scene ended before N frames), outside (the frame is in no scene: N frames)}
export const forwardPlan = (current, scene, n) => {
  const asked = Math.max(1, Math.min(FORWARD_MAX, Math.round(Number(n)) || 1));
  const inScene = !!scene && current >= scene.start && current < scene.start + scene.length;
  const end = inScene ? scene.start + scene.length - 1 : Infinity;
  const last = Math.min(current + asked, end);
  return { first: current + 1, last, frames: last - current, asked, cut: last < current + asked, outside: !inScene };
};

// what the message says about where it stopped ('' when all N frames were in the scene)
export const forwardWhere = (plan, { temp = false } = {}) => {
  if (plan.cut) return `, the end of the ${temp ? 'Check labels scene' : 'scene'} (${plan.asked} asked)`;
  return plan.outside ? ' (this frame is in no scene)' : '';
};
