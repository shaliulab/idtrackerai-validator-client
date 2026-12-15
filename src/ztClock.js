// Movie time ↔ ZT of a fly's ethogram (/api/ethogram/<fly>/track).
//
// Movie time counts frames at the recording's nominal framerate (frame = first_chunk × chunksize + t × framerate), ZT the
// frames' own times. Recordings run a little slower than nominal (FlyHostel3_12X_2026-11-10: 46.874 fps for 47), so
// zt0 + t drifts away from the truth (11 s after 70 min: leg events were drawn 11 s late). The server sends `zt_map`,
// [movie s, ZT s] every 10 movie seconds; between two points the drift is linear to a ms. Without it (older server):
// zt0 + t, as before.

function interp(points, x, from, to) {
  const n = points.length;
  if (n === 1) return points[0][to] + (x - points[0][from]);
  let lo = 0;
  let hi = n - 1;
  if (x <= points[0][from]) hi = 1;
  else if (x >= points[n - 1][from]) lo = n - 2;
  else {
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid][from] <= x) lo = mid; else hi = mid;
    }
  }
  const a = points[lo];
  const b = points[hi];
  const span = b[from] - a[from];
  if (!(span > 0)) return a[to] + (x - a[from]);
  return a[to] + (x - a[from]) * (b[to] - a[to]) / span;    // outside the map: the nearest stretch's slope
}

// { toZt(t), toMovie(zt) } of a track, or null when it has no ZT
export function makeZtClock(track) {
  if (!track || track.zt0 == null) return null;
  const map = Array.isArray(track.zt_map) && track.zt_map.length > 0 ? track.zt_map : null;
  if (!map) {
    const zt0 = track.zt0;
    return { toZt: (t) => zt0 + t, toMovie: (zt) => zt - zt0, zt0 };
  }
  return { toZt: (t) => interp(map, t, 0, 1), toMovie: (zt) => interp(map, zt, 1, 0), zt0: track.zt0 };
}
