// AnnotateTab.js  —  "Annotate" tab: box validation of multi-fly experiments (CVAT stays as fallback)
//
// One box per fly, labelled with its local identity (the labels of the CVAT tasks), saved per
// frame in the experiment's validator_annotations.db (idtrackerai_validator_server/box_annotations.py).
// flyhostel's `integrate-human-annotations --source validator` reads them like CVAT's boxes.
// A frame not saved yet opens with the machine's proposal (one box per tracked blob, its local
// identity); saving it (Enter) marks it validated. Edits of a frame are saved when leaving it;
// an untouched proposal is not (Enter accepts it). The list holds the failed scenes of the
// validation pipeline (scene_qc.csv, made by Prepare scenes); the QC tab's runs are not used.
// "Propose" runs `yolov7-cvat propose` (the YOLO detections + identity solver of the CVAT pipeline's
// predict --assign / complete, with the carry-over of swaps between clips): unsaved frames then open with its boxes,
// the uncertain ones marked "!", and the frames it flagged (what a person must check) listed with ⚑ (G / Shift+G).

import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, Fragment } from 'react';
import api, { apiUrl } from './api';
import { useElementSize, useFillHeight, useMediaQuery } from './layout';
import { useConsole } from './MessageConsole';
import { setAnnotateState } from './loadGuard';
import ValidationQueue from './ValidationQueue';
import PreDownload from './PreDownload';
import PrepareScenes from './PrepareScenes';
import { Pack, isContinuity } from './annotatePack';
import { CONTINUITY_DEFAULT, SPLIT_DEFAULT, proposalMode, proposalNote } from './proposalChoice';
import AcceptEasy from './AcceptEasy';
import { SolverBar, DecisionsQueue, SOLVER_TIP } from './FragmentSolver';
import { isResolvedBatch, batchTitle } from './fragmentBatches';
import LabelCheck from './LabelCheck';
import { StaleBoxes, StaleBoxesLine, useStaleBoxes } from './StaleBoxes';
import ConflictVideo from './ConflictVideo';
import { noteLabel, sessionLabel } from './carryLabels';
import { TEMP_K, tempSceneOf, stepInside } from './tempScene';
import { trackingPlan, trackingConfirm } from './trackingToEnd';
import { forwardPlan, forwardWhere, FORWARD_MAX } from './copyForward';

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const errorOf = (err) => err.response?.data?.error || (err.code === 'ERR_NETWORK' ? 'the server could not be reached'
  : err.code === 'ECONNABORTED' ? `the server did not answer in ${Math.round((err.config?.timeout || 0) / 1000)} s` : err.message);
// FlyHostel1/4X/<date>/arenas/1 -> FlyHostel1_4X_<date>_arena1 (server experiments.to_flat)
const flatName = (name) => (name || '').replace(/\//g, '_').replace(/_arenas_(\d+)$/, '_arena$1');
// the digit of a key by its physical key (Shift+1 is "!" on QWERTY, "1" is Shift+& on AZERTY), numpad included
const digitOf = (e) => {
  const m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code || '');
  if (m) return Number(m[1]);
  return /^[0-9]$/.test(e.key) ? Number(e.key) : null;
};
// ZT hours -> "ZT 06:43:39 (6.73 h)"
// ZT of a scene start in the list: ZT hh:mm:ss
const fmtZtShort = (h) => {
  const s = Math.round(Math.abs(h) * 3600);
  const pad = (v) => String(v).padStart(2, '0');
  return `${h < 0 ? '-' : ''}${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};
const fmtZt = (h) => {
  const sign = h < 0 ? '-' : '';
  const s = Math.round(Math.abs(h) * 3600);
  const pad = (v) => String(v).padStart(2, '0');
  return `ZT ${sign}${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)} (${h.toFixed(2)} h)`;
};
// What the scene proposer (make-identogram + auto-annotate-qc) looked at, from /api/annotate/scenes `coverage`:
// the tracking data it read, its first / last scene, and the tracked / recorded ranges, in ZT
function SceneCoverage({ cov, zt0, chunksize }) {
  if (!cov) return null;
  const zt = (clock) => (clock == null ? '?' : fmtZtShort(clock / 3600 - zt0));
  const range = (r) => (r ? `ZT ${zt(r.first_clock)} – ${zt(r.last_clock)}` : '?');
  const chunk = (fn) => (chunksize ? Math.floor(fn / chunksize) : null);
  const day = (t) => (t ? new Date(t * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const tail = cov.input && cov.scenes && cov.input.last_clock != null && cov.scenes.last_clock != null
    ? (cov.input.last_clock - cov.scenes.last_clock) / 3600 : null;
  const notTracked = cov.recorded && cov.tracked && chunksize && chunk(cov.recorded.last) > chunk(cov.tracked.last);
  return (
    <div className="bx-coverage">
      <div title={cov.input_path || ''}>
        <b>Looked at</b> {cov.input ? `${range(cov.input)} (chunks ${chunk(cov.input.first)}–${chunk(cov.input.last)})` : 'unknown (no tracking_data.feather)'}
        {cov.input_mtime ? <span className="qc-muted"> · tracking read {day(cov.input_mtime)}</span> : null}
      </div>
      {cov.scenes && (
        <div>
          <b>Scenes</b> {range(cov.scenes)}
          {tail != null && tail >= 0.5 && <span className="qc-muted"> · none in the last {tail.toFixed(1)} h it looked at</span>}
        </div>
      )}
      <div>
        <b>Tracked</b> {range(cov.tracked)}{cov.tracked && chunksize ? ` (chunks ${chunk(cov.tracked.first)}–${chunk(cov.tracked.last)})` : ''}
        {cov.recorded && <> · <b>recorded</b> {range(cov.recorded)}{chunksize ? ` (to chunk ${chunk(cov.recorded.last)})` : ''}</>}
      </div>
      {cov.outdated && !cov.untracked_chunks && (
        <div className="bx-coverage-warn">
          These scenes may be out of date: {cov.outdated}. Prepare scenes again to make them from the current tracking
        </div>
      )}
      {cov.untracked_chunks && (
        <div className="bx-coverage-warn">
          Chunks {cov.untracked_chunks[0]}–{cov.untracked_chunks[1]} were tracked after the scenes were made: Prepare scenes again to include them
        </div>
      )}
      {notTracked && !cov.untracked_chunks && (
        <div className="bx-coverage-warn">
          idtrackerai tracked only up to chunk {chunk(cov.tracked.last)} of {chunk(cov.recorded.last)}: the scenes cannot go past ZT {zt(cov.tracked.last_clock)}
        </div>
      )}
    </div>
  );
}

// idtrackerai fragment of each box: the machine row whose centroid is inside the box, nearest its centre,
// one row per box (touching flies: overlapping boxes) -> [fragment or null]. Tag boxes (FMB, NEW-FRAGMENT, …) take
// no row. A row inside a box with a local identity that got no row of its own is one blob holding two flies (a
// crossing): its fragment is given to neither box (out.shared: box index -> that fragment), or a label given to one
// fly would be carried through the fragment to the other (same rule as the server's box_fragments). Except when a box
// says whose the blob's fragment is (b.fragment: the detection's half of a merged blob split in two, whose box may not
// hold the blob's centroid; server linked_rows): that box takes it, the other none.
const isTag = (label) => !!label && !/^\d+$/.test(label);
const inBox = (b, m) => m.x >= b.x0 && m.x <= b.x1 && m.y >= b.y0 && m.y <= b.y1;
const LINK_MARGIN = 0.5;      // as the server's: the link holds while the blob's centroid is in the box grown by this share
const centreDist = (b, m) => Math.hypot(m.x - (b.x0 + b.x1) / 2, m.y - (b.y0 + b.y1) / 2);
const fragmentsOf = (boxes, machine) => {
  const rows = machine || [];
  const links = [];
  const pairs = [];
  boxes.forEach((b, i) => rows.forEach((m, j) => {
    if (m.fragment == null || isTag(b.label)) return;
    if (b.fragment != null && b.fragment === m.fragment) {
      const mx = LINK_MARGIN * (b.x1 - b.x0);
      const my = LINK_MARGIN * (b.y1 - b.y0);
      if (inBox({ x0: b.x0 - mx, x1: b.x1 + mx, y0: b.y0 - my, y1: b.y1 + my }, m)) links.push([centreDist(b, m), i, j]);
    }
    if (inBox(b, m)) pairs.push([centreDist(b, m), i, j]);
  }));
  links.sort((a, b) => a[0] - b[0]);
  pairs.sort((a, b) => a[0] - b[0]);
  const rowOf = boxes.map(() => null);
  const used = new Set();
  const linked = new Set();
  for (const [, i, j] of links) {
    if (rowOf[i] != null || used.has(j)) continue;
    rowOf[i] = j;
    used.add(j);
    linked.add(i);
  }
  for (const [, i, j] of pairs) {
    if (rowOf[i] != null || used.has(j)) continue;
    rowOf[i] = j;
    used.add(j);
  }
  const out = rowOf.map((j) => (j == null ? null : rows[j].fragment));
  out.shared = new Map();
  boxes.forEach((b, i) => {
    if (rowOf[i] != null || !/^\d+$/.test(b.label || '')) return;
    const k = rowOf.findIndex((j) => j != null && inBox(b, rows[j]));
    if (k < 0) return;
    out.shared.set(i, rows[rowOf[k]].fragment);
    if (!linked.has(k)) out.shared.set(k, rows[rowOf[k]].fragment);
  });
  out.shared.forEach((f, i) => { out[i] = null; });
  return out;
};
// NEW-FRAGMENT tags split a fragment (flyhostel's integration gives the tagged fly a new fragment from that frame to the
// end of the chunk): labels are carried within a stretch only. tagFragments: the fragments the tags of a frame split
// (per tag the row inside it nearest its centre, as the server's tag_fragments)
const tagFragments = (boxes, machine) => {
  const out = new Set();
  for (const b of boxes) {
    if (b.label !== 'NEW-FRAGMENT') continue;
    let best = null;
    for (const m of machine || []) {
      if (m.fragment == null || !inBox(b, m)) continue;
      const d = Math.hypot(m.x - (b.x0 + b.x1) / 2, m.y - (b.y0 + b.y1) / 2);
      if (!best || d < best[0]) best = [d, m.fragment];
    }
    if (best) out.add(best[1]);
  }
  return out;
};
// "<fragment>" up to its first tag, then "<fragment>@<frame of the last tag at or before fn>" (server segment_key).
// splits: fragment -> [frames]
const segmentKey = (f, fn, splits) => {
  if (f == null) return null;
  let start = null;
  for (const s of splits?.get(f) || []) if (s <= fn && (start == null || s > start)) start = s;
  return start == null ? String(f) : `${f}@${start}`;
};
// segment keys of the boxes of frame fn
const keysOf = (boxes, machine, fn, splits) => fragmentsOf(boxes, machine).map((f) => segmentKey(f, fn, splits));
// The identity the integration (flyhostel's integrate-human-annotations) gives each tracked row of frame fn: the label of
// the box holding it here (fragmentsOf, the boxes as they are now), else the label a person gave its fragment stretch in
// another frame of the chunk (this session's first, `session`: segment key -> [[frame, label, seq]], the last given; then the saved frames',
// the server's row.label: the last frame before, else the first after, as label_check's simulate), else idtrackerai's
// local identity. -> [{label, how: 'box' | 'session' | 'saved' | 'tracking' | 'none', from: frame}] per row
const rowIdentities = (boxes, machine, fn, splits, session) => {
  const rows = machine || [];
  const frags = fragmentsOf(boxes, rows);
  const byFrag = new Map();
  frags.forEach((f, i) => { if (f != null && /^\d+$/.test(boxes[i].label || '')) byFrag.set(f, boxes[i].label); });
  return rows.map((m) => {
    if (m.fragment != null && byFrag.has(m.fragment)) return { label: byFrag.get(m.fragment), how: 'box', from: fn };
    const key = segmentKey(m.fragment, fn, splits);
    const s = key != null && session ? sessionLabel(session.get(key), fn) : null;
    if (s) return { label: String(s[1]), how: 'session', from: s[0] };
    if (m.label != null) return { label: String(m.label), how: 'saved', from: m.label_from };
    return m.local_identity ? { label: String(m.local_identity), how: 'tracking', from: null } : { label: '', how: 'none', from: null };
  });
};

// Limits of a box (L): which outlines the integration would match it with (flyhostel's match_boxes, label_check.exact_match:
// the outline covering the largest share of the box, none on a tie, then the row inside it or within LIMIT_DISTANCE px).
// The outlines are YOLO's squares (2 x YOLO_SQUARE around each row) when a row of the frame was made by YOLO, else the
// blobs of the frame (/api/annotate/outlines).
const YOLO_SQUARE = 25;
const LIMIT_DISTANCE = 20;
const squaresOf = (machine) => (machine || []).map((m) => [[m.x - YOLO_SQUARE, m.y - YOLO_SQUARE], [m.x + YOLO_SQUARE, m.y - YOLO_SQUARE],
  [m.x + YOLO_SQUARE, m.y + YOLO_SQUARE], [m.x - YOLO_SQUARE, m.y + YOLO_SQUARE]]);
const isYolo = (machine) => (machine || []).some((m) => m.modified === 1);
const polyArea = (p) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i]; const [x1, y1] = p[(i + 1) % p.length]; a += x0 * y1 - x1 * y0; }
  return Math.abs(a) / 2;
};
// the polygon cut to the box (Sutherland-Hodgman)
const clipToBox = (poly, b) => {
  let out = poly;
  const edges = [[(p) => p[0] >= b.x0, (p, q) => [b.x0, p[1] + (q[1] - p[1]) * (b.x0 - p[0]) / (q[0] - p[0])]],
    [(p) => p[0] <= b.x1, (p, q) => [b.x1, p[1] + (q[1] - p[1]) * (b.x1 - p[0]) / (q[0] - p[0])]],
    [(p) => p[1] >= b.y0, (p, q) => [p[0] + (q[0] - p[0]) * (b.y0 - p[1]) / (q[1] - p[1]), b.y0]],
    [(p) => p[1] <= b.y1, (p, q) => [p[0] + (q[0] - p[0]) * (b.y1 - p[1]) / (q[1] - p[1]), b.y1]]];
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const p = input[i];
      const q = input[(i + 1) % input.length];
      if (inside(q)) { if (!inside(p)) out.push(cross(p, q)); out.push(q); } else if (inside(p)) out.push(cross(p, q));
    }
    if (!out.length) break;
  }
  return out;
};
// signed distance of a point to a polygon (> 0 inside), as cv2.pointPolygonTest(..., True)
const polyDistance = (poly, x, y) => {
  let inside = false;
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    const dx = xj - xi, dy = yj - yi;
    const t = Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(x - xi - t * dx, y - yi - t * dy));
  }
  return inside ? d : -d;
};
// -> {covered: [{k, share, rows, other}], match: k or null, conflict: label of another fly the box takes, or null}.
// ids: rowIdentities of the frame WITHOUT this box (what each blob is labelled with by the others)
const limitsOf = (box, outlines, machine, ids) => {
  const b = { x0: Math.min(box.x0, box.x1), x1: Math.max(box.x0, box.x1), y0: Math.min(box.y0, box.y1), y1: Math.max(box.y0, box.y1) };
  const area = (b.x1 - b.x0) * (b.y1 - b.y0);
  if (!(area > 0) || !outlines?.length) return { covered: [], match: null, conflict: null };
  const rows = machine || [];
  const label = /^\d+$/.test(box.label || '') ? box.label : null;
  const covered = [];
  outlines.forEach((poly, k) => {
    const cut = clipToBox(poly, b);
    const share = cut.length >= 3 ? polyArea(cut) / area : 0;
    if (share <= 0) return;
    // the rows of this outline: inside it, else within LIMIT_DISTANCE
    const own = rows.map((m, j) => [polyDistance(poly, m.x, m.y), j]).filter(([d]) => d >= -LIMIT_DISTANCE).sort((p, q) => q[0] - p[0]).map(([, j]) => j);
    // a person's label of another fly on it (idtrackerai's own identity is no conflict: it is what boxes correct)
    const other = own.map((j) => ids?.[j]).find((id) => id && id.how !== 'tracking' && id.how !== 'none' && id.label !== label)?.label ?? null;
    covered.push({ k, share, rows: own, other });
  });
  const best = Math.max(0, ...covered.map((c) => c.share));
  const top = covered.filter((c) => Math.abs(c.share - best) < 1e-3);
  const match = best > 0 && top.length === 1 && top[0].rows.length ? top[0].k : null;
  const m = covered.find((c) => c.k === match);
  return { covered, match, conflict: label && m?.other ? m.other : null, b };
};
// labels a person gave in a frame (segment key -> local identity): boxes with a local identity whose fragment had no
// box, or a box with another label, before the change
const assignedFragments = (before, after, machine, fn, splits) => {
  const fb = keysOf(before, machine, fn, splits);
  const was = new Map();
  before.forEach((b, i) => { if (fb[i] != null) was.set(fb[i], b.label); });
  const out = new Map();
  keysOf(after, machine, fn, splits).forEach((f, i) => {
    const { label } = after[i];
    if (f != null && /^\d+$/.test(label) && was.get(f) !== label) out.set(f, label);
  });
  return out;
};
// those labels on the boxes of another frame of the chunk (per fragment the label given LAST in this session, wherever in
// the chunk: relabel_fragments writes it into every saved frame of the chunk; carryLabels.js), marked inherited; a local
// identity already on another box swaps with it. byFrag: segment key -> [[frame, label, seq]]
const inheritFragments = (boxes, machine, byFrag, fn, splits) => {
  if (!byFrag || !byFrag.size) return boxes;
  const out = boxes.map((b) => ({ ...b }));
  keysOf(out, machine, fn, splits).forEach((f, i) => {
    const list = f != null && byFrag.get(f);
    if (!list || !list.length) return;
    const src = sessionLabel(list, fn);
    if (!src) return;
    const [from, label] = src;
    const old = out[i].label;
    if (old !== label) {
      const j = out.findIndex((b, k) => k !== i && b.label === label);
      if (j >= 0) { out[j].label = /^\d+$/.test(old) ? old : ''; out[j].inherited = undefined; }
    }
    out[i].label = label;
    out[i].inherited = from;
  });
  return out;
};
// label changes of a frame: segment key -> new local identity, for the boxes whose fragment had another label before
const changedFragments = (before, after, machine, fn, splits) => {
  const fb = keysOf(before, machine, fn, splits);
  const fa = keysOf(after, machine, fn, splits);
  const was = new Map();
  before.forEach((b, i) => { if (fb[i] != null) was.set(fb[i], b.label); });
  const out = new Map();
  after.forEach((b, i) => {
    const f = fa[i];
    if (f != null && was.has(f) && was.get(f) !== b.label && /^\d+$/.test(b.label)) out.set(f, b.label);
  });
  return out;
};
// those labels on the boxes of another frame (by fragment); a local identity already on another box swaps with it
const applyLabels = (boxes, frags, mapping, from) => {
  const next = boxes.map((b) => ({ ...b }));
  for (const [f, label] of mapping) {
    const i = frags.indexOf(f);
    if (i < 0 || next[i].label === label) continue;
    const old = next[i].label;
    const j = next.findIndex((b, k) => k !== i && b.label === label);
    if (j >= 0) { next[j].label = /^\d+$/.test(old) ? old : ''; next[j].inherited = undefined; }
    next[i].label = label;
    next[i].inherited = from;
  }
  return next;
};
// `target` with its boxes whose centre is inside `region` replaced by those of `source` there; a local identity brought in
// that a box outside the region also has is taken off that box (`cleared`), a track id already outside is dropped
const replaceInRegion = (target, source, region) => {
  const within = (b) => inside(region, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
  const kept = target.filter((b) => !within(b));
  const added = source.filter(within).map(({ x0, y0, x1, y1, label, track }) => (track ? { x0, y0, x1, y1, label, track } : { x0, y0, x1, y1, label }));
  const ids = new Set(added.filter((b) => /^\d+$/.test(b.label)).map((b) => b.label));
  const tracks = new Set(kept.map((b) => b.track).filter(Boolean));
  const cleared = kept.filter((b) => ids.has(b.label)).map((b) => b.label);
  const boxes = [
    ...kept.map((b) => (ids.has(b.label) ? { ...b, label: '', inherited: undefined } : b)),
    ...added.map((b) => (b.track && tracks.has(b.track) ? (({ track, ...rest }) => rest)(b) : b)),
  ];
  return { boxes, added: added.length, replaced: target.length - kept.length, cleared };
};
// What is carried into a frame not saved yet (labels of an earlier frame's flies, a region copied forward) is kept as
// changes, in order, and put on the frame's boxes as they are now: after a correction saved before it those are others.
// entry: {from, kind, swaps, layers: [{labels: Map(segment key -> label), from} | {region, source} | {boxes}]} (boxes: changed
// by hand and not written, its save failed: kind 'failed')
const editedBoxes = (entry, boxes, v, splits) => entry.layers.reduce((list, l) => {
  if (l.boxes) return l.boxes;
  if (l.region) return replaceInRegion(list, l.source, l.region).boxes;
  return applyLabels(list, keysOf(list, v.machine, v.frame_number, splits), l.labels, l.from);
}, boxes);
// a request without an answer for this long has failed: what waits for it goes on, and the person can try again
const ANSWER_MS = 120000;
// the boxes of the open frame are on their way; how long it has taken once that is more than a moment
function Updating({ text }) {
  const [s, setS] = useState(0);
  useEffect(() => { const t0 = Date.now(); const id = setInterval(() => setS(Math.round((Date.now() - t0) / 1000)), 1000); return () => clearInterval(id); }, []);
  return <div className="bx-updating" role="status">{text}{s >= 5 ? ` the server has not answered yet (${s} s)` : ''}</div>;
}
const BOX_AREA_PAD = 20;      // px around a box P / C use when the pointer is on a box outside every region
const PROPAGATE_MAX = 1000;   // frames a label change is carried forward at most (within its scene)
// Where to look in a frame: boxes and spots that may hide an identity problem, grouped into regions
// [{x0, y0, x1, y1, reasons, swap}] (possible swaps of split flies first, then most reasons first)
const REGION_PAD = 40;        // px of the frame around each spot; spots closer than twice this join one region
const MIN_FOCUS = 250;
const REGION_OPEN = '#ff7a00';      // a region to look at
const REGION_RESOLVED = '#22c3a6';  // a region of this frame that no longer has a problem (kept for P / C)        // px of the frame shown at least when zooming to a region
const inside = (b, x, y) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const findRegions = (boxes, fragments, frame, prevBoxes, duplicates) => {
  const items = [];
  const add = (r, reason) => items.push({ x0: r.x0 - REGION_PAD, y0: r.y0 - REGION_PAD, x1: r.x1 + REGION_PAD, y1: r.y1 + REGION_PAD, reasons: [reason] });
  const starts = new Set(frame?.fragment_events?.starts || []);
  const ends = new Set(frame?.fragment_events?.ends || []);
  boxes.forEach((b, i) => {
    const f = fragments[i];
    const name = b.label || '?';
    if (!b.label) add(b, 'box without identity');
    if (unsure(b)) add(b, `solver ${b.confidence === 'low' ? 'could not decide' : 'unsure'} about ${name}`);
    if (f != null && starts.has(f)) add(b, `fragment f${f} (${name}) starts here`);
    if (f != null && ends.has(f)) add(b, `fragment f${f} (${name}) ends here`);
    if (b.label && duplicates.includes(b.label)) add(b, `${b.label} on two boxes`);
    boxes.forEach((o, j) => {
      if (j > i && overlaps(b, o)) {
        add({ x0: Math.min(b.x0, o.x0), y0: Math.min(b.y0, o.y0), x1: Math.max(b.x1, o.x1), y1: Math.max(b.y1, o.y1) },
          `${name} and ${o.label || '?'} touching`);
      }
    });
  });
  // flies of a split blob that may have changed places (the server's check, continuity v2 with "Split merged flies"):
  // one spot around both, until the frame is saved
  if (!frame?.saved) {
    for (const s of frame?.swaps || []) {
      const at = boxes.filter((b) => s.flies.includes(Number(b.label)));
      if (at.length) {
        add({ x0: Math.min(...at.map((b) => b.x0)), y0: Math.min(...at.map((b) => b.y0)),
          x1: Math.max(...at.map((b) => b.x1)), y1: Math.max(...at.map((b) => b.y1)) }, s.why);
        items[items.length - 1].swap = true;
      }
    }
  }
  // a tracked fly with no box around it
  for (const m of frame?.machine || []) {
    if (!boxes.some((b) => inside(b, m.x, m.y))) add({ x0: m.x - 30, y0: m.y - 30, x1: m.x + 30, y1: m.y + 30 }, 'tracked fly without box');
  }
  // a fly of the previous frame with no box here: where it was
  if (prevBoxes) {
    const have = new Set(boxes.map((b) => b.label));
    for (const b of prevBoxes) if (/^\d+$/.test(b.label) && !have.has(b.label)) add(b, `fly ${b.label} has no box (was here in the previous frame)`);
  }
  // join overlapping spots
  let regions = items;
  for (let merged = true; merged;) {
    merged = false;
    const out = [];
    for (const r of regions) {
      const o = out.find((q) => overlaps(q, r));
      if (o) {
        o.x0 = Math.min(o.x0, r.x0); o.y0 = Math.min(o.y0, r.y0); o.x1 = Math.max(o.x1, r.x1); o.y1 = Math.max(o.y1, r.y1);
        const [lead, rest] = r.swap && !o.swap ? [r, o] : [o, r];     // a possible swap is read first
        o.reasons = [...new Set([...lead.reasons, ...rest.reasons])];
        o.swap = o.swap || r.swap;
        merged = true;
      } else out.push({ ...r, reasons: [...r.reasons] });
    }
    regions = out;
  }
  return regions.sort((a, b) => !!b.swap - !!a.swap || b.reasons.length - a.reasons.length || a.y0 - b.y0);
};
const CACHE_FRAMES = 80;      // frames kept in the browser (images + boxes)
const PREFETCH_AHEAD = 30;    // frames loaded ahead in ← / → order
const PREFETCH_BEHIND = 6;
const ASK_MAX = 60;           // frames whose boxes are asked for in one request (the server answers after ~0.1 s with those it has)
const ASK_OPEN = 8;           // the open frame and the ones after it, when it is not in the request going on
const ASK_SPAN = 100;         // frames of one request are at most this far after its first
const FILTERS = [['todo', 'To do'], ['easy', '◆ Easy'], ['flagged', '⚑ Flagged'], ['all', 'All'], ['done', 'Done']];
const EASY_TIP = 'Easy: from the last frame before it with every fly identified, the continuity proposal follows each fly by position, agreeing with idtrackerai wherever it identified one, and the only flies missing are kept at a notch. Accepting each frame’s proposal (Enter) should do: check the ! boxes at the notches';
const UNDO_DEPTH = 100;
const GREY_AFTER_MS = 300;   // a frame's image taking longer than this: the one shown before is greyed
const NO_BOXES = [];
const PRELOAD_MAX = 8000;
const PACK_IMAGES = 40;      // pre-downloaded frames kept decoded (ImageBitmaps)
const DATA_CACHE = PRELOAD_MAX;  // boxes kept in the browser (a few kB each; images: CACHE_FRAMES decoded)    // frames kept by Preload scene (~1 GB); the oldest go first         // what the frame shows (and can be edited) while its image loads
const SAVE_BATCH = 200;      // frames per request of Save all (POST /api/annotate/frames)
const HANDLE_MOUSE = 6;      // px (screen) around an edge / corner of a box that resizes it
const HANDLE_TOUCH = 18;     // the same for a finger / pen
const MIN_DRAG = 4;          // px (screen) before a drag draws a box
// Okabe-Ito first, then more distinct colours
const PALETTE = ['#e69f00', '#56b4e9', '#009e73', '#f0e442', '#0072b2', '#d55e00', '#cc79a7',
  '#ffffff', '#7fc97f', '#beaed4', '#fdc086', '#ff7f00', '#a6cee3', '#b2df8a', '#fb9a99', '#cab2d6'];
const TAG_COLOR = '#ff4d4d';
export const labelColor = (label) => {
  if (!label) return '#9aa0a6';
  const n = parseInt(label, 10);
  return Number.isFinite(n) ? PALETTE[(n - 1) % PALETTE.length] : TAG_COLOR;
};
const geometry = (list) => list.map(({ x0, y0, x1, y1, label, track }) => [x0, y0, x1, y1, label, track || null]);
const iou = (a, b) => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - inter);
};
// the tracks of the frame before (`prev`, boxes with a `track`) not hidden yet, on frame fn. Unsaved frame: each one
// replaces the box with its local identity and the boxes it overlaps (IoU > 0.5). Saved frame: what a person saved
// stays; a box with the track's local identity joins the track (its geometry kept), else the track's box is added
const TRACK_MARK = '▸';
const withTracks = (base, prev, hiddenAt, fn, saved) => {
  const live = (prev || []).filter((t) => t.track && !(hiddenAt.get(t.track) <= fn) && !base.some((b) => b.track === t.track));
  if (!live.length) return base;
  const copy = ({ x0, y0, x1, y1, label, track }) => ({ x0, y0, x1, y1, label, track });
  const sameId = (b, t) => /^\d+$/.test(t.label) && b.label === t.label;
  if (saved) {
    const next = base.map((b) => {
      const t = live.find((q) => sameId(b, q));
      return t ? { ...b, track: t.track } : b;
    });
    return [...next, ...live.filter((t) => !base.some((b) => sameId(b, t))).map(copy)];
  }
  const keep = base.filter((b) => !live.some((t) => sameId(b, t) || iou(b, t) > 0.5));
  return [...keep, ...live.map(copy)];
};
const sameBoxes = (a, b) => JSON.stringify(geometry(a)) === JSON.stringify(geometry(b));
const unsure = (b) => b.confidence === 'low' || b.confidence === 'medium';
const fmtTime = (t) => (t ? new Date(t * 1000).toLocaleString() : '');

function BoxCanvas({ image, stale, grey, width, height, boxes, fragments, regions, focus, machine, selected, setSelected, onDraft, onCommit, newLabel, showMachine, drawMode, onDrawn, onPointer, flash,
  ids, idsWithout, showIds, showLimits, outlines }) {
  const canvasRef = useRef(null);
  const [view, setView] = useState({ zoom: 1, cx: null, cy: null });
  const drag = useRef(null);
  const [hover, setHover] = useState(null);       // {i, part}
  // touch: fingers on the canvas; two of them pinch-zoom and pan (whatever the first one was doing is undone)
  const touches = useRef(new Map());
  const pinch = useRef(null);
  const coarse = useMediaQuery('(pointer: coarse)');
  const w = image?.naturalWidth || image?.width || 1000;     // an <img>, or an ImageBitmap of the pre-download
  const h = image?.naturalHeight || image?.height || 1000;
  const cx = view.cx ?? w / 2;
  const cy = view.cy ?? h / 2;
  const fit = Math.min(width / w, height / h);
  const scale = fit * view.zoom;
  const toScreen = useCallback((x, y) => [(x - cx) * scale + width / 2, (y - cy) * scale + height / 2], [cx, cy, scale, width, height]);
  const toImage = useCallback((sx, sy) => [(sx - width / 2) / scale + cx, (sy - height / 2) / scale + cy], [cx, cy, scale, width, height]);
  useEffect(() => { setView({ zoom: 1, cx: null, cy: null }); }, [w, h]);
  // zoom to a region (focus.rect, null: the whole frame); 'ensure': only when zoomed out or the region is out of view
  useEffect(() => {
    if (!focus) return;
    const r = focus.rect;
    if (!r) { setView({ zoom: 1, cx: null, cy: null }); return; }
    if (focus.mode === 'ensure' && view.zoom > 1) {
      const [vx0, vy0] = toImage(0, 0);
      const [vx1, vy1] = toImage(width, height);
      if (r.x0 >= vx0 && r.y0 >= vy0 && r.x1 <= vx1 && r.y1 <= vy1) return;
    }
    const rw = Math.max(r.x1 - r.x0, MIN_FOCUS);
    const rh = Math.max(r.y1 - r.y0, MIN_FOCUS);
    const zoom = Math.max(1, Math.min(16, Math.min(width / (rw * 1.2), height / (rh * 1.2)) / fit));
    setView({ zoom, cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    if (!image) return;
    const [ix, iy] = toScreen(0, 0);
    if (stale != null) {
      // the frame before while frame `stale` loads (its boxes are not drawn: they are not its own); grey and dim
      // once that takes a while
      if (grey) { ctx.filter = 'grayscale(1)'; ctx.globalAlpha = 0.4; }
      ctx.drawImage(image, ix, iy, w * scale, h * scale);
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
      return;
    }
    ctx.drawImage(image, ix, iy, w * scale, h * scale);

    if (showMachine || showIds) {
      // each tracked row in the colour of the fly the integration gives it (rowIdentities); with Identities (I) its number
      // next to it, unless the box holding it says the same: solid = a person's label, outlined = idtrackerai's own
      const placed = [];
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      (machine || []).forEach((m, j) => {
        const id = ids?.[j];
        const lab = id ? id.label : (m.local_identity ? String(m.local_identity) : '');
        const [x, y] = toScreen(m.x, m.y);
        ctx.fillStyle = labelColor(lab);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        if (!showIds || !id || id.how === 'box' || !lab) return;
        const text = lab;
        const tw = ctx.measureText(text).width + 6;
        let ty = y - 7;
        const tx = x + 6;
        // rows on one spot (two flies, one blob): their numbers one under the other
        while (placed.some((r) => tx < r[0] + r[2] && tx + tw > r[0] && ty < r[1] + 14 && ty + 14 > r[1])) ty += 15;
        placed.push([tx, ty, tw]);
        if (id.how === 'tracking') {
          ctx.fillStyle = '#000b';
          ctx.fillRect(tx, ty, tw, 14);
          ctx.strokeStyle = labelColor(lab);
          ctx.lineWidth = 1.5;
          ctx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, 13);
          ctx.fillStyle = labelColor(lab);
        } else {
          ctx.fillStyle = labelColor(lab);
          ctx.fillRect(tx, ty, tw, 14);
          ctx.fillStyle = '#000';
        }
        ctx.fillText(text, tx + 3, ty + 7.5);
      });
    }

    // where to look: numbered dashed regions under the boxes
    (regions || []).forEach((r, k) => {
      const [x0, y0] = toScreen(r.x0, r.y0);
      const [x1, y1] = toScreen(r.x1, r.y1);
      const color = r.resolved ? REGION_RESOLVED : REGION_OPEN;
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.setLineDash([]);
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillStyle = color;
      ctx.fillRect(x1 - 18, y1 - 17, 18, 17);
      ctx.fillStyle = '#000';
      ctx.fillText(String(k + 1), x1 - 13, y1 - 15);
    });
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textBaseline = 'bottom';
    boxes.forEach((b, i) => {
      const [x0, y0] = toScreen(b.x0, b.y0);
      const [x1, y1] = toScreen(b.x1, b.y1);
      const color = labelColor(b.label);
      const isSel = i === selected;
      ctx.setLineDash(b.label ? [] : [5, 4]);
      ctx.lineWidth = isSel ? 3 : 2;
      ctx.strokeStyle = '#000a';
      ctx.strokeRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
      ctx.strokeStyle = color;
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.setLineDash([]);
      const frag = fragments?.[i];
      const sharedFrag = fragments?.shared?.get(i);
      // ↳: label taken from a frame you saved (same fragment), not decided in this frame; f65×: blob of two flies
      const text = `${b.track ? `${TRACK_MARK} ` : ''}${b.inherited != null ? '↳' : ''}${b.auto ? AUTO_MARK[b.auto.kind] || '•' : ''}${b.label || '?'}${frag != null ? `  f${frag}` : sharedFrag != null ? `  f${sharedFrag}×` : ''}`;
      const tw = ctx.measureText(text).width + 8;
      ctx.fillStyle = color;
      ctx.fillRect(x0, y0 - 17, tw, 17);
      ctx.fillStyle = '#000';
      ctx.fillText(text, x0 + 4, y0 - 2);
      if (unsure(b)) {
        // the solver was not sure: a person must check this box
        ctx.fillStyle = b.confidence === 'low' ? '#ff4d4d' : '#ffd400';
        ctx.fillRect(x0 + tw, y0 - 17, 14, 17);
        ctx.fillStyle = '#000';
        ctx.fillText('!', x0 + tw + 4, y0 - 2);
      }
      if (isSel) {
        ctx.fillStyle = color;
        const r = coarse ? 7 : 4;     // corner handles a finger can see
        for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) ctx.fillRect(px - r, py - r, 2 * r, 2 * r);
      }
    });
    const d = drag.current;
    // limits (L): the outlines the box being drawn / the selected box covers; the one the integration would match it with
    // thick; red when a person labelled it as another fly
    const active = d?.kind === 'draw' && d.moved ? { box: { x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1, label: newLabel || '' }, i: -1 }
      : selected != null && boxes[selected] && !isTag(boxes[selected].label) ? { box: boxes[selected], i: selected } : null;
    if (showLimits && active && outlines) {
      const lim = limitsOf(active.box, outlines, machine, active.i < 0 ? ids : idsWithout?.(active.i));
      const own = labelColor(active.box.label);
      for (const c of lim.covered) {
        const poly = outlines[c.k];
        const isMatch = c.k === lim.match;
        ctx.beginPath();
        poly.forEach(([px, py], n) => { const [sx, sy] = toScreen(px, py); if (n) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); });
        ctx.closePath();
        const red = c.other != null;
        ctx.setLineDash(isMatch ? [] : [4, 3]);
        ctx.lineWidth = isMatch ? 3 : 1.5;
        ctx.strokeStyle = red ? '#ff2d2d' : own;
        if (red) { ctx.fillStyle = isMatch ? '#ff2d2d40' : '#ff2d2d1c'; ctx.fill(); }
        ctx.stroke();
        ctx.setLineDash([]);
        if (red) {
          // whose blob it is, at the outline
          const [sx, sy] = toScreen(Math.max(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])));
          const t = `${c.other}${isMatch ? ' ✕' : ''}`;
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textBaseline = 'middle';
          const tw = ctx.measureText(t).width + 6;
          ctx.fillStyle = '#ff2d2d';
          ctx.fillRect(sx + 2, sy - 7, tw, 14);
          ctx.fillStyle = '#fff';
          ctx.fillText(t, sx + 5, sy + 0.5);
        }
      }
      if (lim.b && /^\d+$/.test(active.box.label || '')) {
        const note = lim.conflict != null ? `takes fly ${lim.conflict}'s blob` : lim.match == null ? (lim.covered.length > 1 ? 'no blob: tie' : 'no blob') : null;
        if (note) {
          const [bx, by] = toScreen(lim.b.x0, lim.b.y1);
          ctx.font = 'bold 12px system-ui, sans-serif';
          ctx.textBaseline = 'top';
          const tw = ctx.measureText(note).width + 8;
          ctx.fillStyle = lim.conflict != null ? '#ff2d2d' : '#000c';
          ctx.fillRect(bx, by + 2, tw, 16);
          ctx.fillStyle = lim.conflict != null ? '#fff' : '#ddd';
          ctx.fillText(note, bx + 4, by + 4);
        }
      }
    }
    if (d?.kind === 'draw' && d.moved) {
      const [x0, y0] = toScreen(d.x0, d.y0);
      const [x1, y1] = toScreen(d.x1, d.y1);
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = labelColor(newLabel);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.setLineDash([]);
    }
  });

  const local = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };
  // the box part under the pointer: near an edge or corner (within HANDLE px) resizes, inside moves;
  // the selected box first, then the smallest one
  const hit = (sx, sy, HANDLE = coarse ? HANDLE_TOUCH : HANDLE_MOUSE) => {
    const order = boxes.map((b, i) => [i, i === selected ? -1 : (b.x1 - b.x0) * (b.y1 - b.y0)])
      .sort((a, b) => a[1] - b[1]).map(([i]) => i);
    for (const i of order) {
      const b = boxes[i];
      const [x0, y0] = toScreen(b.x0, b.y0);
      const [x1, y1] = toScreen(b.x1, b.y1);
      if (sx < x0 - HANDLE || sx > x1 + HANDLE || sy < y0 - HANDLE || sy > y1 + HANDLE) continue;
      // a box smaller than its handles: the nearer edge
      const dn = Math.abs(sy - y0), ds = Math.abs(sy - y1), dw = Math.abs(sx - x0), de = Math.abs(sx - x1);
      const v = Math.min(dn, ds) <= HANDLE ? (dn <= ds ? 'n' : 's') : '';
      const hz = Math.min(dw, de) <= HANDLE ? (dw <= de ? 'w' : 'e') : '';
      if (v || hz) return { i, part: v + hz };
      return { i, part: 'move' };
    }
    return null;
  };

  const onPointerDown = (e) => {
    const [sx, sy] = local(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.pointerType !== 'mouse') {
      touches.current.set(e.pointerId, [sx, sy]);
      if (touches.current.size === 2) {
        // second finger: undo the first one's drag, pinch from here
        const d = drag.current;
        if (d && d.orig && d.moved) onDraft(boxes.map((q, i) => (i === d.i ? d.orig : q)));
        drag.current = null;
        const [[ax, ay], [bx, by]] = [...touches.current.values()];
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        const [ix, iy] = toImage(mx, my);
        pinch.current = { d: Math.hypot(ax - bx, ay - by) || 1, zoom: view.zoom, ix, iy };
        return;
      }
      if (touches.current.size > 2 || pinch.current) return;
    }
    // while the frame loads (stale) the image is the frame before: a drag only pans
    if (e.button === 1 || e.button === 2 || (e.button === 0 && (e.shiftKey || stale != null))) {
      e.preventDefault();
      drag.current = { kind: 'pan', sx, sy, cx, cy };
      return;
    }
    if (e.button !== 0) return;
    const [x, y] = toImage(sx, sy);
    // new boxes only after N
    if (drawMode) {
      drag.current = { kind: 'draw', sx, sy, x0: clampX(x), y0: clampY(y), x1: clampX(x), y1: clampY(y), moved: false };
      return;
    }
    const target = hit(sx, sy);
    if (target) {
      setSelected(target.i);
      drag.current = { kind: target.part, i: target.i, x, y, orig: { ...boxes[target.i] }, moved: false };
    } else {
      // outside every box: pan (a click without moving deselects)
      drag.current = { kind: 'pan', sx, sy, cx, cy, click: true, moved: false };
    }
  };
  const clampX = (v) => Math.max(0, Math.min(w, v));
  const clampY = (v) => Math.max(0, Math.min(h, v));
  const onPointerMove = (e) => {
    const [sx, sy] = local(e);
    if (e.pointerType !== 'mouse' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, [sx, sy]);
      const p = pinch.current;
      if (p) {
        if (touches.current.size !== 2) return;
        const [[ax, ay], [bx, by]] = [...touches.current.values()];
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        const zoom = Math.max(1, Math.min(16, p.zoom * Math.hypot(ax - bx, ay - by) / p.d));
        const s = fit * zoom;
        // the image point first under the fingers' midpoint stays under it
        setView({ zoom, cx: p.ix - (mx - width / 2) / s, cy: p.iy - (my - height / 2) / s });
        return;
      }
    }
    if (onPointer) { const [px, py] = toImage(sx, sy); onPointer({ x: px, y: py }); }
    // a field keeping the keyboard (N frames, ZT, Frame…) would swallow the tab's keys: back on the frame, they are the tab's
    const ae = document.activeElement;
    if (ae && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName)) ae.blur();
    const d = drag.current;
    if (!d) { setHover(drawMode ? null : hit(sx, sy)); return; }
    if (d.kind === 'pan') {
      if (d.click && !d.moved && Math.hypot(sx - d.sx, sy - d.sy) < MIN_DRAG) return;
      d.moved = true;
      setView((v) => ({ ...v, cx: d.cx - (sx - d.sx) / scale, cy: d.cy - (sy - d.sy) / scale }));
      return;
    }
    const [x, y] = toImage(sx, sy);
    if (d.kind === 'draw') {
      if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) < MIN_DRAG) return;
      d.moved = true;
      d.x1 = clampX(x);
      d.y1 = clampY(y);
      setHover({ draw: Math.random() });    // redraw
      return;
    }
    d.moved = true;
    const o = d.orig;
    let b;
    if (d.kind === 'move') {
      const dx = Math.max(-o.x0, Math.min(w - o.x1, x - d.x));
      const dy = Math.max(-o.y0, Math.min(h - o.y1, y - d.y));
      b = { ...o, x0: o.x0 + dx, x1: o.x1 + dx, y0: o.y0 + dy, y1: o.y1 + dy };
    } else {
      b = { ...o };
      if (d.kind.includes('n')) b.y0 = clampY(y);
      if (d.kind.includes('s')) b.y1 = clampY(y);
      if (d.kind.includes('w')) b.x0 = clampX(x);
      if (d.kind.includes('e')) b.x1 = clampX(x);
    }
    onDraft(boxes.map((q, i) => (i === d.i ? b : q)));
  };
  const onPointerUp = (e) => {
    if (e && e.pointerType !== 'mouse' && touches.current.has(e.pointerId)) {
      touches.current.delete(e.pointerId);
      if (pinch.current) {
        if (!touches.current.size) pinch.current = null;   // the last finger up ends the pinch
        return;
      }
    }
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === 'pan') { if (d.click && !d.moved) setSelected(null); setHover((x) => ({ ...x })); return; }
    if (d.kind === 'draw') {
      if (!d.moved) return;
      const b = { x0: Math.min(d.x0, d.x1), y0: Math.min(d.y0, d.y1), x1: Math.max(d.x0, d.x1), y1: Math.max(d.y0, d.y1), label: newLabel || '' };
      if (drawMode === 'track') b.track = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      if (b.x1 - b.x0 < 3 || b.y1 - b.y0 < 3) return;
      onDrawn?.();
      onCommit([...boxes, b], { select: boxes.length });
    } else if (d.kind !== 'pan' && d.moved) {
      const b = boxes[d.i];
      const norm = { ...b, x0: Math.min(b.x0, b.x1), x1: Math.max(b.x0, b.x1), y0: Math.min(b.y0, b.y1), y1: Math.max(b.y0, b.y1) };
      onCommit(boxes.map((q, i) => (i === d.i ? norm : q)));
    }
  };
  const onWheel = (e) => {
    const [sx, sy] = local(e);
    const [x, y] = toImage(sx, sy);
    const zoom = Math.max(1, Math.min(16, view.zoom * (e.deltaY < 0 ? 1.25 : 1 / 1.25)));
    const s = fit * zoom;
    setView({ zoom, cx: x - (sx - width / 2) / s, cy: y - (sy - height / 2) / s });
  };
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const stop = (e) => e.preventDefault();
    canvas.addEventListener('wheel', stop, { passive: false });
    return () => canvas.removeEventListener('wheel', stop);
  }, []);

  const part = drag.current && drag.current.kind !== 'draw' ? drag.current.kind : hover?.part;
  const cursor = part === 'pan' ? 'grabbing'
    : drawMode ? 'crosshair'
    : part === 'move' ? 'move'
    : part === 'nw' || part === 'se' ? 'nwse-resize'
    : part === 'ne' || part === 'sw' ? 'nesw-resize'
    : part === 'n' || part === 's' ? 'ns-resize'
    : part === 'e' || part === 'w' ? 'ew-resize' : 'grab';
  return (
    <div className="pose-canvas-wrap" style={{ width, height }}>
      <canvas ref={canvasRef} style={{ width, height, display: 'block', cursor, touchAction: 'none' }}
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={() => { setHover(null); onPointer?.(null); }} onWheel={onWheel}
              onContextMenu={(e) => e.preventDefault()}
              onDoubleClick={(e) => { if (!hit(...local(e))) setView({ zoom: 1, cx: null, cy: null }); }} />
      {!image && <div className="pose-canvas-msg">Loading the frame…</div>}
      {image && grey && <div className="pose-canvas-msg">Loading frame {stale.toLocaleString()}…</div>}
      {flash && <div className={`bx-flash bx-flash-${flash.level}`} key={flash.t}>{flash.text}</div>}
      {drawMode && image && <div className="bx-draw-badge">{drawMode === 'track' ? 'New track: drag on the image (kept in the next frames until hidden with H) · Shift+N / Esc cancels' : 'New shape: drag on the image · N / Esc cancels'}</div>}
    </div>
  );
}

// The scenes (thousands): only the rows in view are rendered, and only when the list, the current scene or the
// scroll change, not on every frame.
const ROW_H = 21;

// the boxes cache: a frame dropped from it (its boxes changed: saved here, carried labels, new proposals) is no
// longer read from the pre-download either; evict = dropped only to keep the cache small
class DataMap extends Map {
  constructor(packRef) { super(); this.packRef = packRef; }
  delete(k) { this.packRef?.current?.markStale(k); return super.delete(k); }
  evict(k) { return super.delete(k); }
  clear() {
    const p = this.packRef?.current;
    if (p && this.size) { p.markAllStale(); p.refresh().catch(() => {}); }
    super.clear();
  }
}
// The checks of the last integrate / save (flyhostel's integration_checks.json, /api/annotate/scenes `checks`):
// fragments that carry more than one identity (Write validated tables refuses them) and the stretches of frames
// where some fly has no row (a warning). A row opens its first frame.
// Write validated tables (save_plan of the server): what is written and, when frames now in the validated tables are not
// written again, what is lost (save-human-annotations replaces the tables with the integration of the range)
const nf = (n) => Number(n).toLocaleString();
const ztOfClock = (clock, zt0) => (clock == null ? null : `ZT ${fmtZtShort(clock / 3600 - zt0)}`);
const spanText = (first, last, firstClock, lastClock, zt0) => {
  const a = ztOfClock(firstClock, zt0);
  const b = ztOfClock(lastClock, zt0);
  return `${a && b ? `${a} – ${b.slice(3)}, ` : ''}frames ${first}–${last}`;
};
const writeText = (plan) => (plan.new.rows
  ? `${nf(plan.new.frames)} frames (${nf(plan.new.rows)} rows), frames ${plan.new.first}–${plan.new.last}`
  : 'nothing (no row of the integration in this range)');
const dropText = (plan, zt0) => {
  const { lost, current } = plan;
  const lines = [
    `This write would DROP ${nf(lost.frames)} frames (${nf(lost.rows)} rows) now in the validated tables, `
    + `${spanText(lost.first, lost.last, lost.first_clock, lost.last_clock, zt0)}: `
    + `the tables hold ${nf(current.frames)} frames (frames ${current.first}–${current.last}) and the write keeps only ${writeText(plan)}. `
    + 'Write validated tables replaces the tables with the last integration of this range: frames outside it are lost '
    + '(integrate a range covering them, then write, to have them back).',
  ];
  if (lost.n_spans > 1) {
    lines.push(`Dropped in ${lost.n_spans} stretch${lost.n_spans === 1 ? '' : 'es'}${lost.n_spans > lost.spans.length ? ` (the ${lost.spans.length} largest)` : ''}:`);
    lost.spans.forEach((sp) => lines.push(`  • ${spanText(sp.first, sp.last, sp.first_clock, sp.last_clock, zt0)}: ${nf(sp.frames)} frames, ${nf(sp.rows)} rows`));
  }
  return lines.join('\n');
};
const conflictsText = (n) => `${n} fragment${n === 1 ? '' : 's'} with more than one identity`;
// What "Send problems to annotators" sends (publisher): the last integration's rows and / or the last Check labels' findings
const integrationRows = (info) => (info?.problems?.frames?.length ?? 0) + (info?.checks?.n_fragment_conflicts ?? 0)
  + (info?.checks?.n_missing_stretches ?? 0) + (info?.lasting_swaps?.result?.suspects?.length ?? 0);
const sendWhat = (info) => {
  const out = [];
  if (info?.problems || info?.checks) {
    const n = integrationRows(info);
    out.push(`the problems of the last integration (${fmtTime(Math.max(info.problems?.mtime ?? 0, info.checks?.mtime ?? 0))}): ${n} row${n === 1 ? '' : 's'}`);
  } else out.push('no integration (never run here)');
  const lc = info?.label_check_last;
  if (!lc) out.push('no Check labels findings (Check labels has not run here)');
  else if (lc.database_changed) out.push(`no Check labels findings: the tracking changed after the last check (${fmtTime(lc.checked)}), run Check labels again`);
  else out.push(`the findings of the last Check labels (${fmtTime(lc.checked)}): ${lc.n}, those marked fine left out (run Check labels again first to include boxes saved after it)`);
  return out;
};
const canSend = (info) => !!(info?.problems || info?.checks || (info?.label_check_last && !info.label_check_last.database_changed));
// On an annotator's copy (Drive exchange) the panel lists the problems its publisher sent (server
// exchange_problems.py, `problems_from`): each row can be marked as looked at (`seen`: key -> {at, by}).
// `seen` undefined: the integration is this server's own, no marks.
function SeenCell({ seen, k, onSeen }) {
  if (!seen) return null;
  const mark = seen[k];
  return (
    <td className="bx-seen" onClick={(e) => e.stopPropagation()}
        title={mark ? `Looked at ${fmtTime(mark.at)}${mark.by ? ` by ${mark.by}` : ''}: untick to look again` : 'Tick once you have looked at it (and fixed it)'}>
      <label><input type="checkbox" checked={!!mark} data-seen={k} onChange={(e) => onSeen(k, e.target.checked)} /> looked at</label>
    </td>
  );
}
const seenClass = (seen, k, selected) => [selected ? 'pose-selected' : '', seen?.[k] ? 'bx-seen-row' : ''].filter(Boolean).join(' ') || undefined;
// The publisher's last Check labels sent with the problems (exchange_problems.py `label_check`, label_check.last_findings):
// its own section of the panel, every finding a row (frame, flies, the message) that opens its frame, with a looked at box.
const LC_KIND = { exchange: 'labels swapped', double: 'two labels on one fly', same_place: 'two boxes on one fly' };
function LabelCheckSent({ found, current, go, zt0, seen, onSeen }) {
  if (!found) return null;
  const entries = found.entries || [];
  return (
    <div className="bx-checks" data-label-check-sent={entries.length}>
      <div className={entries.length ? 'bx-check-error' : 'bx-check-ok'} data-check="label-check">
        {entries.length
          ? `✗ Check labels (the publisher's, ${fmtTime(found.checked)}): ${entries.length} finding${entries.length === 1 ? '' : 's'} in the saved labels`
          : `✓ Check labels (the publisher's, ${fmtTime(found.checked)}): nothing found in the saved labels`}
        {found.current === false && <span className="qc-muted"> (boxes were saved after this check)</span>}
      </div>
      {entries.length > 0 && (
        <div className="ov-scroll bx-problems-list">
          <table className="pe-table ov-table pose-table sl-table">
            <tbody>
              {entries.map((e) => {
                const cls = seenClass(seen, `label:${e.sig}`, e.frame === current);
                const title = `${e.what}${e.reach ? ` Wrong after Integrate: ${e.reach}.` : ''}${e.doubtful ? ` Maybe not a mistake: ${e.doubtful}.` : ''}`;
                return (
                  <Fragment key={e.sig}>
                    <tr data-label-finding={e.sig} data-label-frame={e.frame} className={cls} onClick={() => go(e.frame)} title={title}>
                      <td className="qc-num">{e.frame.toLocaleString()}</td>
                      <td className="qc-muted bx-reason">
                        <b>flies {e.flies.join(', ')}</b> · {LC_KIND[e.kind] || e.kind}{e.clock != null ? ` · ${ztOfClock(e.clock, zt0)}` : ''}
                        {e.doubtful ? ' · doubtful' : ''}
                      </td>
                      <SeenCell seen={seen} k={`label:${e.sig}`} onSeen={onSeen} />
                    </tr>
                    <tr className={`bx-finding-what${cls ? ` ${cls}` : ''}`} onClick={() => go(e.frame)} title={title}>
                      <td colSpan={seen ? 3 : 2} className="qc-muted">{e.what}</td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
function IntegrationChecks({ checks, current, go, seen, onSeen }) {
  if (!checks) return null;
  const conflicts = checks.fragment_conflicts || [];
  const missing = checks.missing_stretches || [];
  const more = (n, shown, file) => (n > shown ? <div className="qc-muted bx-checks-more">… {n - shown} more in {checks.files?.[file] || 'the csv files'}</div> : null);
  return (
    <div className="bx-checks" data-checks={checks.ok ? 'ok' : 'conflicts'}>
      <div className={checks.ok ? 'bx-check-ok' : 'bx-check-error'} data-check="fragments">
        {checks.ok ? '✓ One identity per fragment'
          : `✗ One identity per fragment: ${checks.n_fragment_conflicts} failing, ${seen ? "the publisher's Write validated tables refuses them" : 'Write validated tables refuses them'}`}
      </div>
      {conflicts.length > 0 && (
        <div className="ov-scroll bx-problems-list">
          <table className="pe-table ov-table pose-table sl-table">
            <tbody>
              {conflicts.map((c) => {
                const others = c.identities.filter((i) => !i.majority);
                const majority = c.identities.find((i) => i.majority);
                const first = Math.min(...others.map((i) => i.first_frame));
                return (
                  <tr key={`${c.chunk}-${c.fragment}`} data-conflict={`${c.chunk}-${c.fragment}`}
                      className={seenClass(seen, `conflict:${c.chunk}:${c.fragment}`, first === current)} onClick={() => go(first)}
                      title={`Chunk ${c.chunk}, fragment ${c.fragment}: local identity ${majority?.local_identity} in ${majority?.rows} frames; open the first frame of the others`}>
                    <td className="qc-num">{first.toLocaleString()}</td>
                    <td className="qc-muted bx-reason">
                      chunk {c.chunk} fragment {c.fragment}: lid {majority?.local_identity} ({majority?.rows}) +{' '}
                      {others.map((i) => `lid ${i.local_identity} (${i.rows} fr${i.first_frame === i.last_frame ? '' : `, ${i.first_frame}–${i.last_frame}`})`).join(', ')}
                    </td>
                    <SeenCell seen={seen} k={`conflict:${c.chunk}:${c.fragment}`} onSeen={onSeen} />
                  </tr>
                );
              })}
            </tbody>
          </table>
          {more(checks.n_fragment_conflicts, conflicts.length, 'conflicts')}
        </div>
      )}
      <div className={missing.length ? 'bx-check-warn' : 'bx-check-ok'} data-check="missing">
        {missing.length
          ? `⚠ ${checks.missing_frames.toLocaleString()} frame${checks.missing_frames === 1 ? '' : 's'} with fewer than ${checks.number_of_animals} flies, in ${checks.n_missing_stretches} stretch${checks.n_missing_stretches === 1 ? '' : 'es'}`
          : `✓ All ${checks.number_of_animals} flies in every frame`}
      </div>
      {missing.length > 0 && (
        <div className="ov-scroll bx-problems-list">
          <table className="pe-table ov-table pose-table sl-table">
            <tbody>
              {missing.map((m) => (
                <tr key={m.first_frame} data-missing={m.first_frame}
                    className={seenClass(seen, `missing:${m.first_frame}`, m.first_frame === current)} onClick={() => go(m.first_frame)}>
                  <td className="qc-num">{m.first_frame.toLocaleString()}</td>
                  <td className="qc-muted bx-reason">
                    {m.frames} fr{m.zt_start != null ? ` · ZT ${fmtZtShort(m.zt_start)}` : ''} · missing {m.missing || '?'} (as few as {m.min_flies})
                  </td>
                  <SeenCell seen={seen} k={`missing:${m.first_frame}`} onSeen={onSeen} />
                </tr>
              ))}
            </tbody>
          </table>
          {more(checks.n_missing_stretches, missing.length, 'missing')}
        </div>
      )}
    </div>
  );
}

// The search for lasting identity swaps in the validated tables (server lasting_swaps.py, /api/annotate/scenes
// `lasting_swaps`): run after Write validated tables, or by its button. Its suspects are a Review clips set.
const fmtLasts = (s) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);
const GROUP_TEXT = { likely: 'likely', possible: 'possible', unlikely: 'unlikely' };
function LastingSwaps({ state, current, go, zt0, onSearch, starting, onOpenReview, seen, onSeen }) {
  if (!state) return null;
  const r = state.result;
  const job = state.job;
  const searching = !!job || starting;
  const zt = (clock) => (clock == null ? null : fmtZtShort(clock / 3600 - zt0));
  const suspects = r?.suspects || [];
  const kind = searching ? 'searching' : !r ? 'not-searched' : suspects.length ? 'found' : 'none';
  let head;
  if (searching) head = <span className="bx-check-warn">… Searching the validated tables for lasting swaps (progress in the console)</span>;
  else if (!r) head = <span className="qc-muted">{state.validated ? 'Lasting swaps: not searched yet' : 'Lasting swaps: no validated tables to search'}</span>;
  else if (!suspects.length) head = <span className="bx-check-ok">✓ No lasting swap found (identities exchanged for ≥ {Math.round(r.min_lasts_s / 60)} min)</span>;
  else head = (
    <span className="bx-check-error">
      ⚠ {suspects.length} suspected lasting swap{suspects.length === 1 ? '' : 's'}
      {r.n_likely !== suspects.length ? ` (${r.n_likely} likely)` : ''}
    </span>
  );
  return (
    <div className="bx-checks bx-lasting" data-lasting={kind} data-lasting-outdated={r && state.outdated ? 1 : undefined}>
      <div data-check="lasting">{head}</div>
      {r && !searching && (
        <div className="qc-muted bx-checks-more">
          Searched {fmtTime(r.searched_at)}{r.why && r.why !== 'asked' ? ` (${r.why})` : ''}: {r.hours} h of tables in {Math.round(r.seconds)} s
          {r.n_doubles ? ` · ${r.n_doubles} double identit${r.n_doubles === 1 ? 'y' : 'ies'} ≥ 2 s` : ''}
          {r.brief ? ` · ${r.brief} brief exchange${r.brief === 1 ? '' : 's'} undone` : ''}
          {state.outdated && <span className="bx-check-warn"> · {state.outdated}{state.from_publisher ? ' (at the publisher)' : ': search again'}</span>}
        </div>
      )}
      {suspects.length > 0 && (
        <div className="ov-scroll bx-problems-list">
          <table className="pe-table ov-table pose-table sl-table">
            <tbody>
              {suspects.map((x) => (
                <tr key={x.id} data-lasting-row={x.id} data-lasting-group={x.group}
                    className={seenClass(seen, `lasting:${x.id}`, x.frame === current)} onClick={() => go(x.frame)}
                    title={`Identities ${x.flies.join(', ')} seem to change flies at frame ${x.frame} (jump ${x.jump_px} px, ${x.to_place_px} px from the other's place); `
                      + `${x.ends === 'end of table' ? 'to the end of the table' : `exchanged back at frame ${x.end}`}. Score ${x.score}. Open the frame`}>
                  <td className="qc-num">{x.frame.toLocaleString()}</td>
                  <td className="qc-muted bx-reason">
                    <b className={x.group === 'likely' ? 'bx-check-error' : x.group === 'possible' ? 'bx-check-warn' : undefined}>{GROUP_TEXT[x.group]}</b>
                    {' '}· flies {x.flies.join(' ↔ ')} · {zt(x.clock) != null ? `ZT ${zt(x.clock)}–${zt(x.clock_end) ?? '?'}` : `frames ${x.frame.toLocaleString()}–${x.end.toLocaleString()}`}
                    {' '}· {fmtLasts(x.lasts_s)}{x.ends === 'end of table' ? ' (to the end)' : ''} · score {x.score.toFixed(2)}
                  </td>
                  <SeenCell seen={seen} k={`lasting:${x.id}`} onSeen={onSeen} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!state.from_publisher && <div className="bx-lasting-actions">
        <button onClick={onSearch} disabled={searching || !state.validated} data-action="lasting-search"
                title="Search the validated tables (ROI_0_VAL, IDENTITY_VAL) for identities that change flies and stay so. Read only; minutes for a 12X">
          {searching ? 'Searching…' : r ? 'Search again for lasting swaps' : 'Search for lasting swaps'}
        </button>
        {r?.set && suspects.length > 0 && (
          <button className="btn-primary" onClick={() => onOpenReview(r.set)} data-action="lasting-review"
                  title="Each suspect as a clip: left the tables now, right the identities exchanged back. Answer OK (no swap) / Not OK (a swap)">
            Review {suspects.length} in Review clips
          </button>
        )}
      </div>}
    </div>
  );
}

// the last batches of fragment labels (swap completion, solver, decisions) with their undo. A batch whose labels no
// longer count (withdrawn / replaced by a later batch, overridden by boxes a person saved, or one that only withdraws
// earlier labels: the server's `status` 'resolved', `why`) is shown greyed with ✓, not as an open warning
function FragmentBatches({ batches, onUndo }) {
  const live = (batches || []).filter((b) => !b.undone);
  if (!live.length) return null;
  const resolved = live.filter(isResolvedBatch).length;
  return (
    <div className="bx-frag-batches" data-fragment-batches={live.length} data-fragment-batches-resolved={resolved}>
      <span className="qc-muted" title="Labels given to whole idtrackerai fragments without a box. A box you save always wins over them. Greyed ✓: no longer in force (resolved)">Fragment labels:</span>
      {live.map((b) => {
        const done = isResolvedBatch(b);
        const chunks = `chunk${b.chunks.length === 1 ? '' : 's'} ${b.chunks.length > 3 ? `${b.chunks[0]}…${b.chunks[b.chunks.length - 1]}` : b.chunks.join(', ')}`;
        return (
          <span key={b.id} className={`bx-frag-batch${done ? ' resolved' : ''}`} data-fragment-batch={b.id} data-kind={b.kind}
                data-status={b.status || 'in_force'} title={batchTitle(b)}>
            {done ? '✓' : (AUTO_MARK[b.kind] || '•')} {b.kind} {b.n} ({chunks}){done ? ' resolved' : ''}
            <button className="icon-btn" onClick={() => onUndo(b)} data-action="fragment-batch-undo" title={`Undo batch ${b.id}`}>↶</button>
          </span>
        );
      })}
    </div>
  );
}

const SceneList = React.memo(function SceneList({ scenes, currentK, onPick, zt0 }) {
  const [el, setEl] = useState(null);
  const [top, setTop] = useState(0);
  const { height } = useElementSize(el);
  // the current scene scrolled into view when it changes
  useEffect(() => {
    if (!el || currentK == null) return;
    const i = scenes.findIndex((s) => s.k === currentK);
    if (i < 0) return;
    const y = i * ROW_H;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = y + ROW_H - el.clientHeight;
  }, [el, currentK, scenes]);
  const first = Math.max(0, Math.floor(top / ROW_H) - 10);
  const last = Math.min(scenes.length, Math.ceil((top + (height || 600)) / ROW_H) + 10);
  return (
    <div className="ov-scroll sl-scroll" ref={setEl} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
      <div style={{ height: scenes.length * ROW_H, position: 'relative' }}>
        <table className="pe-table ov-table pose-table sl-table bx-scenes" style={{ position: 'absolute', top: first * ROW_H, left: 0, right: 0 }}>
          <tbody>
            {scenes.slice(first, last).map((s) => (
              <tr key={s.k} className={s.k === currentK ? 'pose-selected' : undefined} onClick={() => onPick(s)} title={s.reason}>
                <td><span className={`sl-dot ${s.complete ? 'sl-done' : s.done ? 'sl-pred' : 'sl-sugg'}`} /></td>
                <td className="qc-num">{s.start.toLocaleString()}</td>
                <td className="qc-num qc-muted" title={s.clock != null ? fmtZt(s.clock / 3600 - zt0) : 'No time for this frame'}>
                  {s.clock != null ? `ZT ${fmtZtShort(s.clock / 3600 - zt0)}` : "–"}
                </td>
                <td className="qc-muted">{s.done}/{s.length}{s.flags ? <span className="bx-flag" title={`${s.flags} flagged frame(s) not saved yet`}> ⚑{s.flags}</span> : null}</td>
                <td className="qc-muted bx-reason">
                  {s.easy != null && <span className="bx-easy" title={`${EASY_TIP} (${s.easy})`}>◆ </span>}
                  {s.quiet != null && <span className="bx-quiet" data-quiet-scene={s.start} title={QUIET_TIP}>≡ </span>}
                  {s.boundary != null && (
                    <span className="bx-boundary" title={`Holds a chunk boundary (first frame of the next chunk: ${s.boundary.toLocaleString()}) that the integration may link wrongly: check that each fly keeps its label across it`}>⇄ </span>
                  )}
                  {s.reason}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
});

const QUIET_TIP = 'Done without you: no idtrackerai fragment starts or ends in this scene (± 2 frames) and every fly is '
  + 'identified in all its frames, so no identity can change here (it was flagged for distance or speed only)';
const AUTO_MARK = { swap: '⇄', solver: '⚙', decision: '✓' };
const AUTO_TIP = {
  swap: 'Swap completion: you gave the other fly of this exchange its label, so this fragment takes the label idtrackerai had given that one',
  solver: 'Fragment solver: label chosen by motion for the whole fragment',
  decision: 'Your answer in the Decisions queue, for the whole fragment',
};
const autoTip = (a) => `${AUTO_TIP[a.kind] || a.kind}${a.margin != null ? ` (margin ${Math.round(a.margin)} px)` : ''}${a.reason ? `: ${a.reason}` : ''}. `
  + `Batch ${a.batch}: undo it under "Fragment labels". A box you save on this fly wins over it.`;

const SKIPPED_KEY = 'fh-annotate-skipped';   // {experiment: {shown, doubts, holds}}: possible swaps to check, what waits for them

// Flies of `boxes` that are somewhere else in `other`: the box of `other` nearest a fly's is another fly's, and its own
// is more than a quarter of a box further
const otherPlaces = (boxes, other) => {
  const flies = (list) => list.filter((b) => /^\d+$/.test(b.label)).map((b) => ({ label: Number(b.label), x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, size: Math.max(b.x1 - b.x0, b.y1 - b.y0) }));
  const there = flies(other);
  const out = new Set();
  for (const a of flies(boxes)) {
    const far = (b) => Math.hypot(a.x - b.x, a.y - b.y);
    const near = there.reduce((m, b) => (!m || far(b) < far(m) ? b : m), null);
    const own = there.find((b) => b.label === a.label);
    if (!near || near.label === a.label || far(near) > a.size) continue;
    if (!own || far(own) > far(near) + a.size / 4) { out.add(a.label); out.add(near.label); }
  }
  return [...out].sort((a, b) => a - b);
};

// [first, last] of the scenes overlapping / following each other, merged
const stretchesOf = (scenes) => {
  const out = [];
  for (const s of [...scenes].sort((a, b) => a.start - b.start)) {
    const g = out[out.length - 1];
    if (g && s.start <= g.last + 1) { g.last = Math.max(g.last, s.start + s.length - 1); g.scenes.push(s); } else out.push({ first: s.start, last: s.start + s.length - 1, scenes: [s] });
  }
  return out;
};

export default function AnnotateTab({ active, currentExperiment, viewerFrame, onOpenFrame, onOpenExperiment, onOpenReview, request, refresh }) {
  const { log, trackJob } = useConsole();
  const [info, setInfo] = useState(null);           // /api/annotate/scenes
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('todo');
  const [current, setCurrent] = useState(null);     // frame number
  const [frame, setFrame] = useState(null);         // /api/annotate/frame/<n>
  const [image, setImage] = useState(null);
  const [imageFn, setImageFn] = useState(null);     // frame of `image`: another than the current one while it loads
  const [boxes, setBoxes] = useState([]);
  const [loaded, setLoaded] = useState([]);         // boxes as opened / last saved
  const [selected, setSelected] = useState(null);
  const [newLabel, setNewLabel] = useState('');
  const [showMachine, setShowMachine] = useState(true);
  const [drawMode, setDrawMode] = useState(null);    // 'shape' (N) / 'track' (Shift+N): the next drag draws a new box
  const [pending, setPending] = useState(0);
  const [jump, setJump] = useState('');
  const [zt, setZt] = useState({ start: '', end: '' });
  const [onlyAnnotated, setOnlyAnnotated] = useState(false);   // integrate first..last saved frame instead of all tracking
  // running integrate / save jobs started here, per experiment: {experiment: job}. Each experiment has its own
  // (the server runs one per experiment), so the panel shows Stop only for the loaded experiment's
  const [integrating, setIntegrating] = useState({});
  const [rootEl, setRootEl] = useState(null);
  const [stageEl, setStageEl] = useState(null);
  const [full, setFull] = useState(false);
  const [focus, setFocus] = useState(null);         // {rect, mode, key}: what the canvas zooms to
  const [focusIdx, setFocusIdx] = useState(0);
  const [showRegions, setShowRegions] = useState(() => { try { return localStorage.getItem('fh-annotate-regions') !== '0'; } catch { return true; } });
  const [zoomProblems, setZoomProblems] = useState(() => { try { return localStorage.getItem('fh-annotate-zoom-problems') === '1'; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem('fh-annotate-regions', showRegions ? '1' : '0'); localStorage.setItem('fh-annotate-zoom-problems', zoomProblems ? '1' : '0'); } catch { /* ignore */ } }, [showRegions, zoomProblems]);
  // label changes carried forward along each fly's idtrackerai fragment (as a CVAT track)
  const [carry, setCarry] = useState(() => { try { return localStorage.getItem('fh-annotate-carry') !== '0'; } catch { return true; } });
  // I: the number of the fly each tracked dot is given by the integration; L: the blobs / YOLO squares a box being drawn or
  // the selected box takes (both on by default: numbers only where no box says it, limits only for one box)
  const [showIds, setShowIds] = useState(() => { try { return localStorage.getItem('fh-annotate-ids') !== '0'; } catch { return true; } });
  const [showLimits, setShowLimits] = useState(() => { try { return localStorage.getItem('fh-annotate-limits') !== '0'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem('fh-annotate-ids', showIds ? '1' : '0'); localStorage.setItem('fh-annotate-limits', showLimits ? '1' : '0'); } catch { /* ignore */ } }, [showIds, showLimits]);
  useEffect(() => { try { localStorage.setItem('fh-annotate-carry', carry ? '1' : '0'); } catch { /* ignore */ } }, [carry]);
  const edits = useRef(new Map());                  // fn -> {from, layers}: what is carried into it, not saved yet (editedBoxes)
  const [, setEditsVersion] = useState(0);
  const carryGen = useRef(0);
  // the shortcuts under the boxes table: hidden unless shown here (the toggle, or ?)
  const [showKeys, setShowKeys] = useState(() => { try { return localStorage.getItem('fh-annotate-shortcuts') === '1'; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem('fh-annotate-shortcuts', showKeys ? '1' : '0'); } catch { /* ignore */ } }, [showKeys]);
  // ZT0 (hour of the folder names' clock, UTC): 12 unless changed here
  const [zt0, setZt0] = useState(() => { try { const v = localStorage.getItem('fh-annotate-zt0'); return v != null && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : 12; } catch { return 12; } });
  useEffect(() => { try { localStorage.setItem('fh-annotate-zt0', String(zt0)); } catch { /* ignore */ } }, [zt0]);          // full screen: only the frame, its navigation and the labels
  const [toolbarEl, setToolbarEl] = useState(null);
  const [mainEl, setMainEl] = useState(null);
  const { height: toolbarHeight } = useElementSize(toolbarEl);     // its rows wrap: measured again then
  const fillHeight = useFillHeight(mainEl, [active, info, full, toolbarHeight]);
  const stage = useElementSize(stageEl);
  const queue = useRef(Promise.resolve());
  const undo = useRef([]);
  const trackingBatchRef = useRef(null);            // the "idtrackerai → end" batch made in this session (Ctrl+Z)
  const undoTrackingRef = useRef(null);
  const latest = useRef(0);
  const trackOut = useRef(new Map());               // frame -> its track boxes when it was left (carried to frame + 1)
  const hiddenAt = useRef(new Map());               // track -> frame where it was hidden (not carried from there on)
  const fragLabels = useRef(new Map());             // chunk -> segment key -> [[frame, label]]: labels given in this session
  const serverSplits = useRef(new Map());           // chunk -> fragment -> [frames]: NEW-FRAGMENT tags of the saved frames
  const localTags = useRef(new Map());              // chunk -> frame -> Set(fragments): tags of the frames edited here
  const worked = useRef(new Set());                 // scenes (k) opened in this session: Save writes all their frames
  const leftBoxes = useRef(new Map());              // fn -> its boxes as they were when it was left (saved or not): "copy previous"
  const opened = useRef(new Map());                 // frames that were on the screen (image and boxes) in this session -> their boxes then
  // Possible swaps of split flies still to check (opened, then saved), kept in this browser: fn -> [{flies, why}]. Noted
  // when a scene is opened and at every Save all: the server's flags do not last (measured on 12X: saving the frames
  // before one as proposed drops 1 flag in 5, saving a flagged frame 8 of the 15 after it). `saved`: a frame saved
  // before a swap in front of it was checked, with other flies than now follow from there
  const doubts = useRef({});
  // what Save all left for them: [{frame, flies, why, ranges: [[first, last]]}], the frames of the ranges wait for `frame`
  const holds = useRef([]);
  const checking = useRef(Promise.resolve());       // what saving a doubtful frame sets off (verifyAfter)
  const carryFrom = useRef(null);                   // frame whose labels are being carried
  const [skippedShown, setSkippedShown] = useState(false);   // the list above the frame (dismissed: false)
  const [skippedNote, setSkippedNote] = useState(null);      // {saved, t} of the last Save all that left some
  const [, setSkippedVersion] = useState(0);
  const pointer = useRef(null);                     // {x, y} of the pointer on the frame (image px), null when off it
  const lastPointer = useRef(null);                 // where it was last on the frame (for the button)
  const digits = useRef({ text: '', t: 0 });
  const currentRef = useRef(null);
  currentRef.current = current;
  // the open frame's boxes as they were shown (dropOutdated: asked for again only while untouched)
  const shownRef = useRef(null);
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;
  const frameRef = useRef(null);
  frameRef.current = frame;
  const [reloadKey, setReloadKey] = useState(0);
  const [reopen, setReopen] = useState(0);          // the open frame's boxes are outdated: asked for again
  const chunkSize = useRef(Infinity);
  chunkSize.current = info?.chunksize || Infinity;
  const chunkOf = useCallback((fn) => Math.floor(fn / chunkSize.current), []);
  const outdated = useRef(new Map());               // fn -> its answer before a save changed it: only where its fragments are (carry)
  const sending = useRef(new Map());                // fn -> saves of it on their way
  const corrections = useRef(new Map());            // chunk -> frame last corrected in it (said while the boxes after it are updated)
  // the person's choices, kept in this browser: tracker of the continuity proposal (1 / 2, null = the server's default)
  // and how easy scenes are found ('rules' / 'learned', null = the server's default)
  const [contChoice, setContChoice] = useState(() => { try { const v = Number(localStorage.getItem('fh-annotate-continuity')); return v === 1 || v === 2 ? v : null; } catch { return null; } });
  const [easyChoice, setEasyChoice] = useState(() => { try { const v = localStorage.getItem('fh-annotate-easy-method'); return v === 'rules' || v === 'learned' ? v : null; } catch { return null; } });
  useEffect(() => { try { if (contChoice) localStorage.setItem('fh-annotate-continuity', String(contChoice)); else localStorage.removeItem('fh-annotate-continuity'); } catch { /* ignore */ } }, [contChoice]);
  useEffect(() => { try { if (easyChoice) localStorage.setItem('fh-annotate-easy-method', easyChoice); else localStorage.removeItem('fh-annotate-easy-method'); } catch { /* ignore */ } }, [easyChoice]);
  const [contDefault, setContDefault] = useState(CONTINUITY_DEFAULT);
  // merged flies split in two boxes (continuity v2 only): true / false, null = the server's default
  const [splitPick, setSplitPick] = useState(() => { try { const v = localStorage.getItem('fh-annotate-split'); return v === '1' ? true : v === '0' ? false : null; } catch { return null; } });
  useEffect(() => { try { if (splitPick != null) localStorage.setItem('fh-annotate-split', splitPick ? '1' : '0'); else localStorage.removeItem('fh-annotate-split'); } catch { /* ignore */ } }, [splitPick]);
  const [splitDefault, setSplitDefault] = useState(SPLIT_DEFAULT);
  const mode = { choice: contChoice, pick: splitPick, contDefault, splitDefault };
  const { cont, split } = proposalMode(mode);       // continuity version and split in use
  const modeNote = proposalNote(mode);              // this browser's choice is older than the default
  // what every request for proposals carries: the same proposals for the frames opened, the pre-download, Accept easy
  const skippedEl = useRef(null);
  useEffect(() => { if (skippedNote) skippedEl.current?.scrollIntoView({ block: 'center' }); }, [skippedNote]);   // phones: the button is below the frame
  const proposalParams = useRef({});
  // (the same object while the choice is: what the requests for boxes are put together by)
  if (proposalParams.current.continuity !== cont || proposalParams.current.split !== (split ? 1 : 0)) proposalParams.current = { continuity: cont, split: split ? 1 : 0 };
  const contRef = useRef(cont);
  contRef.current = cont;
  const easyParams = useRef({});     // only what was chosen: else the server's defaults
  easyParams.current = {
    ...(easyChoice ? { easy: easyChoice } : {}), ...(contChoice ? { continuity: contChoice } : {}),
    ...(splitPick != null ? { split: splitPick ? 1 : 0 } : {}),
  };
  const [acceptOpen, setAcceptOpen] = useState(false);
  const acceptOpenRef = useRef(false);
  acceptOpenRef.current = acceptOpen;
  // the fragment solver and its Decisions queue (FragmentSolver.js), shown only when ticked
  const [solverOn, setSolverOn] = useState(() => { try { return localStorage.getItem('fh-annotate-solver') === '1'; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem('fh-annotate-solver', solverOn ? '1' : '0'); } catch { /* */ } }, [solverOn]);
  const [decisionsOpen, setDecisionsOpen] = useState(false);
  const decisionsOpenRef = useRef(false);
  decisionsOpenRef.current = decisionsOpen;
  const [labelCheck, setLabelCheck] = useState(null);     // Check labels (LabelCheck.js): {mode: 'check' | 'integrate'}
  const labelCheckOpen = useRef(false);                   // its dialog (not its bar above the frame) has the keyboard
  const [conflictVideo, setConflictVideo] = useState(false);     // Video of doubtful scenes (ConflictVideo.js)
  const conflictVideoOpen = useRef(false);
  conflictVideoOpen.current = conflictVideo;
  const [staleOpen, setStaleOpen] = useState(false);             // Boxes left behind by their flies (StaleBoxes.js)
  const staleOpenRef = useRef(false);
  staleOpenRef.current = staleOpen;
  const staleChecks = useRef(new Map());                         // what was checked there, kept while a frame is opened here
  useEffect(() => { setLabelCheck(null); setConflictVideo(false); setStaleOpen(false); staleChecks.current.clear(); }, [currentExperiment]);

  const fetchInfo = useCallback(() => {
    setLoading(true);
    const forExperiment = fetchedFor.current;   // which experiment this info is of (a link waits for it)
    return api.get('/api/annotate/scenes', { params: easyParams.current })
      .then((r) => {
        const d = unwrap(r.data);
        if (d.options?.continuity_default) setContDefault(d.options.continuity_default);
        setSplitDefault(!!d.options?.split_default);
        setInfo({ ...d, forExperiment });
      })
      .catch((err) => { setInfo(null); log('error', `Annotate: ${errorOf(err)}`); })
      .finally(() => setLoading(false));
  }, [log]);

  // only the easy scenes, while they are being classified (the whole answer is megabytes)
  const fetchEasy = useCallback(() => {
    const forExperiment = fetchedFor.current;
    return api.get('/api/annotate/scenes', { params: { ...easyParams.current, only: 'easy' } })
      .then((r) => { const { easy, quiet } = unwrap(r.data); setInfo((old) => (old && old.forExperiment === forExperiment ? { ...old, easy, quiet } : old)); })
      .catch(() => setInfo((old) => old && { ...old }));      // asked again
  }, []);

  const fetchedFor = useRef(null);
  useEffect(() => {
    if (!active || !currentExperiment || fetchedFor.current === currentExperiment) return;
    fetchedFor.current = currentExperiment;
    setCurrent(null); setFrame(null); setBoxes([]); setLoaded([]); undo.current = []; leftBoxes.current.clear();
    fetchInfo();
  }, [active, currentExperiment, fetchInfo]);

  // `refresh` bumped (the Drive exchange tab merged annotations in): read the scenes and the frames again
  const refreshSeen = useRef(refresh);
  useEffect(() => {
    if (refresh === refreshSeen.current) return;
    refreshSeen.current = refresh;
    if (!fetchedFor.current) return;
    fetchInfo();
    setReloadKey((k) => k + 1);
  }, [refresh, fetchInfo]);

  const annotated = useMemo(() => new Map((info?.annotated || []).map((a) => [a.frame_number, a])), [info]);
  const annotatedRef = useRef(annotated);           // the saves answered since the last render too
  annotatedRef.current = annotated;
  const flagged = useMemo(() => new Set(info?.flagged || []), [info]);
  // scenes the continuity proposal should resolve alone: start -> why (null while classified)
  // (those of the other split choice are not shown while this one's are asked for)
  const easyScenes = (info?.easy && !!info.easy.split === split && info.easy.scenes) || null;
  // scenes in which no idtrackerai fragment starts or ends (server's fragment_labels.quiet_scene): done without a person
  const quietScenes = info?.quiet || null;
  const nAnimals = info?.n_animals || 0;
  const leftBehind = useStaleBoxes({ active, experiment: currentExperiment, info, pending });

  // every frame of the scenes, in order: what ← → walk through
  const scenes = useMemo(() => (info?.scenes || []).map((s, k) => {
    let done = 0;
    let flags = 0;
    for (let f = s.start; f < s.start + s.length; f += 1) {
      if (annotated.has(f)) done += 1;
      else if (flagged.has(f)) flags += 1;
    }
    const quiet = quietScenes?.[s.start] ?? null;
    return { ...s, k, done, flags, easy: easyScenes?.[s.start] ?? null, quiet, complete: done === s.length || quiet != null };
  }), [info, annotated, flagged, easyScenes, quietScenes]);
  // ZT interval of the scene list (ZT of each scene's first frame, with the tab's "ZT0 at"; '' = open end): kept
  const [sceneZt, setSceneZt] = useState(() => { try { return JSON.parse(localStorage.getItem('fh-annotate-scene-zt')) || ['', '']; } catch { return ['', '']; } });
  useEffect(() => { try { localStorage.setItem('fh-annotate-scene-zt', JSON.stringify(sceneZt)); } catch { /* ignore */ } }, [sceneZt]);
  const ztFrom = sceneZt[0] === '' || Number.isNaN(Number(sceneZt[0])) ? null : Number(sceneZt[0]);
  const ztTo = sceneZt[1] === '' || Number.isNaN(Number(sceneZt[1])) ? null : Number(sceneZt[1]);
  const ztFiltered = ztFrom != null || ztTo != null;
  const shownScenes = useMemo(() => scenes.filter((s) => {
    if (!(filter === 'all' || (filter === 'flagged' ? s.flags > 0 : filter === 'easy' ? s.easy != null && !s.complete : filter === 'done' ? s.complete : !s.complete))) return false;
    if (!ztFiltered) return true;
    if (s.clock == null) return false;   // no time: cannot be placed in the interval
    const zt = s.clock / 3600 - zt0;
    return (ztFrom == null || zt >= ztFrom) && (ztTo == null || zt <= ztTo);
  }), [scenes, filter, ztFiltered, ztFrom, ztTo, zt0]);
  // flagged frames not saved yet, in order
  const todoFlags = useMemo(() => [...flagged].filter((f) => !annotated.has(f)).sort((a, b) => a - b), [flagged, annotated]);
  // scenes of scene_qc.csv can overlap (each starts 2 frames before its first failure): the scene picked (sceneK) is the
  // current one while it holds the frame, else the first scene holding it
  const [sceneK, setSceneK] = useState(null);
  useEffect(() => { setSceneK(null); }, [info?.experiment]);
  const sceneOf = useCallback((fn) => {
    const picked = sceneK != null ? scenes[sceneK] : null;
    if (picked && fn >= picked.start && fn < picked.start + picked.length) return picked;
    return scenes.find((s) => fn >= s.start && fn < s.start + s.length);
  }, [scenes, sceneK]);
  // a Check labels finding opened from its list (LabelCheck.js): a temporary scene of exactly its frames (the frame before
  // the change to its last wrong frame, `TEMP_SCENE_MAX` at most) that F / D and Shift+F / Shift+D stay in until "Back to
  // scenes" (or the bar's ✕, another scene picked, another experiment). k = TEMP_K: no scene of the list
  const [tempScene, setTempScene] = useState(null);
  useEffect(() => { setTempScene(null); }, [info?.experiment]);
  const tempPlace = useMemo(() => (tempScene ? { ...tempScene, k: TEMP_K, temp: true, reason: 'Check labels' } : null), [tempScene]);
  // the scene F / D walk in: the temporary one while it holds the frame, else the list's
  const placeOf = useCallback((fn) => (tempPlace && fn >= tempPlace.start && fn < tempPlace.start + tempPlace.length ? tempPlace : sceneOf(fn)), [tempPlace, sceneOf]);
  const currentScene = current != null ? placeOf(current) : null;
  useEffect(() => { if (currentScene) worked.current.add(currentScene.k); }, [currentScene]);
  useEffect(() => { if (packRef.current && current != null && Number.isFinite(chunkOf(current))) packRef.current.at = chunkOf(current); }, [current, chunkOf, info]);

  // Frames already loaded or loading: fn -> {promise, value}. Images never change; a frame's boxes do (saved,
  // proposals made again), so its entry is dropped then. Reading the video forward is cheap and a jump costs a
  // seek (1-3 s), so the frames around the current one are loaded ahead, one at a time, in increasing order.
  const images = useRef(new Map());
  // Pre-download (annotatePack.js): frames and their boxes kept in this browser; a frame's kept boxes are not used
  // once they are dropped here (delete: a save changed them), until fetched again
  const [pack, setPack] = useState(null);
  const [packVersion, setPackVersion] = useState(0);
  const packRef = useRef(null);
  packRef.current = pack;
  useEffect(() => {
    if (!currentExperiment) return undefined;
    const p = new Pack(currentExperiment, () => setPackVersion((v) => v + 1), cont, split);
    setPack(p);
    p.ready.then(() => { if (p.video.size || p.data.size) p.refresh().catch(() => {}); });
    return () => p.close();
  }, [currentExperiment, cont, split]);
  // Preload scene: the JPEGs of whole scenes kept in the browser (fn -> object URL, ~120 kB each, ≤ PRELOAD_MAX):
  // opening one of their frames only decodes it, wherever it is in the scene
  const blobUrls = useRef(new Map());
  const datas = useRef(new DataMap(packRef));
  const cached = useCallback((map, fn, load, limit = CACHE_FRAMES) => {
    let e = map.get(fn);
    if (!e) {
      e = { value: undefined };
      e.promise = load(fn).then((v) => { e.value = v; return v; }, (err) => { if (map.get(fn) === e) (map.evict || map.delete).call(map, fn); throw err; });
      map.set(fn, e);
      while (map.size > limit) (map.evict || map.delete).call(map, map.keys().next().value);
    } else { (map.evict || map.delete).call(map, fn); map.set(fn, e); }      // most recently used last
    return e;
  }, []);
  const serverImage = useCallback((n) => new Promise((resolve, reject) => {
    const img = new Image();
    // decoded ahead too: a 2100 px JPEG takes a while to decode when it is first drawn
    img.onload = () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => resolve(img));
    img.onerror = () => reject(new Error(`Could not read frame ${n}`));
    setTimeout(() => reject(new Error(`Could not read frame ${n}: no answer in ${ANSWER_MS / 1000} s`)), ANSWER_MS);
    img.src = blobUrls.current.get(n) || apiUrl(`/api/frame/${n}`);
  }), []);
  // pre-downloaded frames: decoded here (ImageBitmaps, 17 MB each at 2100 px: fewer kept)
  const imageOf = useCallback((fn) => {
    const p = packRef.current;
    if (p && !p.loaded) {   // what this browser keeps is being listed (IndexedDB, < 1 s): wait for it
      return cached(images.current, fn, (n) => p.ready.then(() => (p.hasImage(n)
        ? p.image(n).catch(() => serverImage(n)) : serverImage(n))));
    }
    if (p?.hasImage(fn)) {
      return cached(images.current, fn, (n) => p.image(n).catch((err) => {
        console.warn(`Pre-download: frame ${n} not decoded (${err?.message || err}), read from the server`);
        return serverImage(n);
      }), PACK_IMAGES);
    }
    return cached(images.current, fn, serverImage);
  }, [cached, serverImage]);
  // Boxes asked of the server, many frames a request (one request a frame cost more than making its boxes): asks holds
  // those whose turn has come, the first asked first but the open frame before any. Each waits for the saves sent before
  // it was asked (their answers are in what it gets) and is answered by a request sent after it.
  const asks = useRef([]);                          // [{n, params, experiment, resolve, reject}]
  const asking = useRef({ ahead: false, open: false });
  const sendAsks = useCallback(() => {
    const lane = (which) => {
      const open = currentRef.current;
      if (asking.current[which] || !asks.current.length || (which === 'open' && !asks.current.some((a) => a.n === open))) return;
      const { params, experiment } = asks.current.find((a) => a.n === open) || asks.current[0];
      const mine = asks.current.filter((a) => a.params === params && a.experiment === experiment);
      const wanted = [...new Set([...mine.filter((a) => a.n === open), ...mine].map((a) => a.n))];
      // (frames before it and other scenes' can take long, followed from elsewhere: they have requests of their own)
      const frames = wanted.filter((n) => n >= wanted[0] && n <= wanted[0] + ASK_SPAN).slice(0, which === 'open' ? ASK_OPEN : ASK_MAX);
      const sent = mine.filter((a) => frames.includes(a.n));
      asks.current = asks.current.filter((a) => !sent.includes(a));
      asking.current[which] = true;
      api.get('/api/annotate/boxes', { params: { ...params, experiment, frames: frames.join(',') }, timeout: ANSWER_MS })
        .then((r) => {
          const got = unwrap(r.data).frames;
          asks.current = [...sent.filter((a) => !got[a.n]), ...asks.current];     // no time left for them: asked again
          for (const a of sent) if (got[a.n]) a.resolve(got[a.n]);
        }, (err) => {
          // the server could not make the first frame's: the others are asked for without it. No answer: none has one
          const one = err?.response?.status === 500;
          asks.current = [...(one ? sent.filter((a) => a.n !== frames[0]) : []), ...asks.current];
          for (const a of sent) if (!one || a.n === frames[0]) a.reject(err);
        })
        .finally(() => { asking.current[which] = false; sendRef.current(); });
    };
    lane('ahead');
    lane('open');      // the open frame does not wait for the answer of those being loaded ahead
  }, []);
  const sendRef = useRef(sendAsks);
  const serverData = useCallback((n) => queue.current.then(() => new Promise((resolve, reject) => {     // after the saves sent
    asks.current.push({ n, params: proposalParams.current, experiment: fetchedFor.current, resolve, reject });
    queueMicrotask(sendRef.current);
  })), []);
  const dataOf = useCallback((fn) => cached(datas.current, fn, (n) => {
    const p = packRef.current;
    const kept = () => p?.frameData(n);
    const ask = () => (p ? Promise.race([serverData(n), p.onceVerified(n)]) : serverData(n));
    const fromPack = () => { const k = kept(); return k ? k.then((v) => v || ask()) : ask(); };
    return p && !p.loaded ? p.ready.then(fromPack) : fromPack();
  }, DATA_CACHE), [cached, serverData]);
  const forget = useCallback((fn) => { if (fn == null) datas.current.clear(); else datas.current.delete(fn); }, []);
  // A save (or labels given to fragments) is sent: the boxes of the other frames it changes are dropped now, not when it
  // is answered, so none is shown, saved or copied as it was before; asked for again, they wait for what was sent
  // (serverData). from: the frames of the chunk after it whose proposal follows from it (null: every frame, saved ones
  // too: labels); but: frames being written. The open frame is asked for again unless it was changed by hand.
  // Returns what to call once answered (kept data fetched meanwhile may be from before).
  const dropOutdated = useCallback((chunk, from, but) => {
    const hit = (k) => chunkOf(k) === chunk && (from == null || k > from) && !but.has(k);
    const follows = (v) => from == null || !v || isContinuity(v.source);
    const open = currentRef.current;
    const openValue = open != null && (datas.current.get(open)?.value || (frameRef.current?.frame_number === open ? frameRef.current : null));
    for (const [k, e] of [...datas.current]) {
      if (!hit(k) || !follows(e.value)) continue;
      if (e.value) outdated.current.set(k, e.value);
      datas.current.evict(k);
    }
    while (outdated.current.size > DATA_CACHE) outdated.current.delete(outdated.current.keys().next().value);
    for (const k of [...leftBoxes.current.keys()]) if (hit(k) && !sending.current.has(k) && (from == null || !annotatedRef.current.has(k))) leftBoxes.current.delete(k);
    const touched = shownRef.current?.fn === open && (undo.current.length > 0 || boxesRef.current !== shownRef.current.boxes);
    if (open != null && hit(open) && follows(openValue) && !touched) setReopen((n) => n + 1);
    const p = packRef.current;
    const release = p?.hold(chunk, from ?? -1);
    return () => { if (!p) return; if (from == null) p.staleChunk(chunk); else p.staleAfter(chunk, from); release(); };
  }, [chunkOf]);
  useEffect(() => { images.current.clear(); datas.current.clear(); edits.current.clear(); trackOut.current.clear(); hiddenAt.current.clear(); fragLabels.current.clear(); serverSplits.current.clear(); localTags.current.clear(); worked.current.clear(); leftBoxes.current.clear(); opened.current.clear(); outdated.current.clear(); sending.current.clear(); corrections.current.clear(); }, [currentExperiment]);
  const keepHolds = useCallback((shown) => {
    if (shown != null) setSkippedShown(shown);
    setSkippedVersion((v) => v + 1);
    try {
      const all = JSON.parse(localStorage.getItem(SKIPPED_KEY)) || {};
      if (Object.keys(doubts.current).length || holds.current.length) {
        all[currentExperiment] = { shown: shown ?? !!all[currentExperiment]?.shown, doubts: doubts.current, holds: holds.current };
      } else delete all[currentExperiment];
      localStorage.setItem(SKIPPED_KEY, JSON.stringify(all));
    } catch { /* kept until the page is closed */ }
  }, [currentExperiment]);
  useEffect(() => {
    let kept = null;
    try { kept = (JSON.parse(localStorage.getItem(SKIPPED_KEY)) || {})[currentExperiment]; } catch { /* none */ }
    doubts.current = kept?.doubts || kept?.frames || {};     // frames: as v1.10.1 kept them
    holds.current = kept?.holds || Object.entries(kept?.frames || {}).map(([fn, why]) => ({ frame: Number(fn), why, ranges: [] }));
    setSkippedShown(!!kept?.shown);
    setSkippedNote(null);
  }, [currentExperiment]);
  const noteDoubts = useCallback((swaps) => {
    let more = false;
    for (const [fn, list] of Object.entries(swaps)) {
      // (those "before this scene", with their `frame`, are about that frame: not kept)
      const why = [...(doubts.current[fn] || []), ...list.filter((x) => x.frame == null)];
      const kept = why.filter((x, i) => why.findIndex((y) => y.why === x.why) === i);
      if (annotatedRef.current.has(Number(fn)) || kept.length === (doubts.current[fn] || []).length) continue;
      doubts.current = { ...doubts.current, [fn]: kept };
      more = true;
    }
    if (more) keepHolds();
  }, [keepHolds]);
  // saved since (by anyone), or nothing left to wait: dealt with
  useEffect(() => {
    if (!info || info.forExperiment !== currentExperiment) return;
    const rest = Object.fromEntries(Object.entries(doubts.current).filter(([fn, why]) => (why[0]?.saved
      ? annotated.get(Number(fn))?.updated === why[0].saved : !annotated.has(Number(fn)))));
    const waiting = holds.current.filter((h) => rest[h.frame] || !annotated.has(h.frame) || h.ranges.some(([a, b]) => { for (let fn = a; fn <= b; fn += 1) if (!annotated.has(fn)) return true; return false; }));
    if (Object.keys(rest).length === Object.keys(doubts.current).length && waiting.length === holds.current.length) return;
    doubts.current = rest;
    holds.current = waiting;
    keepHolds();
  }, [annotated, info, currentExperiment, keepHolds]);
  useEffect(() => { datas.current.clear(); }, [reloadKey, info?.proposal_run?.t]);
  // another tracker for the continuity proposals: the boxes kept are of the other one (the open frame is read again)
  const contSeen = useRef(`${cont} ${split}`);
  useEffect(() => {
    if (contSeen.current === `${cont} ${split}`) return;
    contSeen.current = `${cont} ${split}`;
    datas.current.clear();
    setReloadKey((k) => k + 1);
  }, [cont, split]);
  // another way of finding easy scenes: asked to the server (a job the first time)
  // (those of the proposals with merged flies split are others)
  const easySeen = useRef(`${easyChoice} ${split}`);
  useEffect(() => {
    if (easySeen.current === `${easyChoice} ${split}`) return;
    easySeen.current = `${easyChoice} ${split}`;
    if (fetchedFor.current) fetchInfo();
  }, [easyChoice, split, fetchInfo]);
  useEffect(() => { edits.current.clear(); setEditsVersion((v) => v + 1); }, [info?.proposal_run?.t]);

  // a frame as shown: unsaved, its carried edits, then the labels given in this session to its fragments (anywhere in
  // the chunk, with "Carry labels"); then the tracks of the frame before, kept until hidden
  // where the NEW-FRAGMENT tags split the fragments of a chunk: the saved frames' (server), the frames edited here
  // as they are now; `here` = [frame, its boxes] of a frame being changed
  const splitsOf = useCallback((chunk, here) => {
    const out = new Map();
    const local = new Map(localTags.current.get(chunk) || []);
    if (here) local.set(here[0], tagFragments(here[1], here[2]));
    for (const [f, frames] of serverSplits.current.get(chunk) || []) out.set(f, frames.filter((n) => !local.has(n)));
    for (const [n, frags] of local) for (const f of frags) out.set(f, [...(out.get(f) || []), n]);
    return out;
  }, []);
  const compose = useCallback((fn, v) => {
    let shown = v.boxes;
    if (v.fragment_splits) serverSplits.current.set(v.chunk, new Map(Object.entries(v.fragment_splits).map(([f, fs]) => [Number(f), fs])));
    const carried = edits.current.get(fn);           // also into saved frames (Copy region forward)
    if (carried) shown = editedBoxes(carried, shown, v, splitsOf(v.chunk));
    if (!v.saved) {
      if (carry) shown = inheritFragments(shown, v.machine, fragLabels.current.get(v.chunk), fn, splitsOf(v.chunk));
    }
    const prev = trackOut.current.get(fn - 1) ?? datas.current.get(fn - 1)?.value?.boxes?.filter((b) => b.track);
    return withTracks(shown, prev, hiddenAt.current, fn, v.saved);
  }, [carry, splitsOf]);
  const composeRef = useRef(compose);
  composeRef.current = compose;
  const recordLabels = useCallback((before, after) => {
    if (current == null || !frame?.machine || frame.frame_number !== current) return;
    // this frame's tags as they are now (also for the boxes before the change: a tag added alone gives no label)
    const tags = tagFragments(after, frame.machine);
    if (!localTags.current.has(frame.chunk)) localTags.current.set(frame.chunk, new Map());
    localTags.current.get(frame.chunk).set(current, tags);
    const splits = splitsOf(frame.chunk);
    const given = assignedFragments(before, after, frame.machine, current, splits);
    if (!given.size) return;
    if (!fragLabels.current.has(frame.chunk)) fragLabels.current.set(frame.chunk, new Map());
    const byFrag = fragLabels.current.get(frame.chunk);
    for (const [f, label] of given) noteLabel(byFrag, f, current, label);
    if (!carry) return;
    // and into the frames of the chunk already saved: the server relabels their boxes of those fragments
    const fn = current;
    const { chunk } = frame;
    setPending((n) => n + 1);
    const others = [...annotatedRef.current.keys(), ...sending.current.keys()].some((k) => k !== fn && chunkOf(k) === chunk);
    let settled = others ? dropOutdated(chunk, null, new Set([fn])) : null;
    const p = queue.current.then(() => api.post('/api/annotate/relabel_fragments', {
      experiment: currentExperiment, frame_number: fn, mapping: Object.fromEntries(given), tags: [...tags],
    }, { timeout: ANSWER_MS }))
      .then((r) => {
        const d = unwrap(r.data);
        for (const c of d.conflicts || []) {
          const labels = Object.entries(c.labels).map(([l, fs]) => `${l} in ${fs.join(', ')}`).join('; ');
          log('warning', `Frame ${fn}: fragment ${c.fragment} would have had several labels in chunk ${chunk} (${labels}): `
            + `its boxes in frame${c.cleared.length === 1 ? '' : 's'} ${c.cleared.join(', ')} were left without label. Label them there.`);
        }
        if (d.swaps) {
          log('info', `Frame ${fn}: the other half of the exchange labelled too (${d.swaps} fragment${d.swaps === 1 ? '' : 's'} of chunk ${chunk}, `
            + `batch ${d.swap_batch}: ⇄ on its boxes, undo under "Fragment labels")`);
          if (!settled) settled = dropOutdated(chunk, null, new Set([fn]));
          fetchInfo();
        }
        if (!d.changed.length) return;
        if (!settled) settled = dropOutdated(chunk, null, new Set([fn]));    // saved by someone else meanwhile
        const pairs = Object.entries(d.mapping).map(([f, l]) => `fragment ${f} → ${l}`).join(', ');
        log('info', `Frame ${fn}: ${pairs} written in ${d.changed.length} saved frame${d.changed.length === 1 ? '' : 's'} of chunk ${chunk}`);
      })
      .catch((err) => log('error', `Frame ${fn}: the saved frames of chunk ${chunk} were not relabelled: ${errorOf(err)}`))
      .finally(() => { settled?.(); if (settled) packRef.current?.renewSoon(chunk); setPending((n) => n - 1); });
    queue.current = p;
  }, [current, frame, carry, currentExperiment, log, splitsOf, chunkOf, dropOutdated, fetchInfo]);

  // Preload scene: every frame of the current scene read in order (forward reads are fast, a seek costs 1-3 s) and
  // kept as JPEG blobs; a second click stops it
  const [preload, setPreload] = useState(null);     // {k, start, length, done, running}
  const preloadGen = useRef(0);
  const preloadRange = useRef(null);                // [first, end) of the scene being preloaded
  const preloadScene = useCallback(async () => {
    const sc = currentScene;
    if (!sc) return;
    if (preload?.running) { preloadGen.current += 1; preloadRange.current = null; setPreload((p) => p && { ...p, running: false }); return; }
    const gen = ++preloadGen.current;
    const experiment = currentExperiment;
    // from the frame open to the end, then the start: what is looked at first comes first
    const all = Array.from({ length: Math.min(sc.length, PRELOAD_MAX) }, (_, i) => sc.start + i);
    const here = Math.max(0, all.indexOf(current));
    const frames = [...all.slice(here), ...all.slice(0, here)];
    let done = frames.filter((fn) => blobUrls.current.has(fn) && datas.current.get(fn)?.value).length;
    setPreload({ k: sc.k, start: sc.start, length: frames.length, done, running: true });
    preloadRange.current = [all[0], all[all.length - 1] + 1];
    const t0 = Date.now();
    let failed = 0;
    for (const fn of frames) {
      if (gen !== preloadGen.current) return;   // stopped, or another preload started (its range set)
      if (blobUrls.current.has(fn) && datas.current.get(fn)?.value) continue;
      if (!blobUrls.current.has(fn)) try {
        const r = await api.get(`/api/frame/${fn}`, { responseType: 'blob' });
        if (gen !== preloadGen.current || experiment !== currentExperimentRef.current) return;
        blobUrls.current.set(fn, URL.createObjectURL(r.data));
        while (blobUrls.current.size > PRELOAD_MAX) {
          const [old, url] = blobUrls.current.entries().next().value;
          URL.revokeObjectURL(url);
          blobUrls.current.delete(old);
        }
      } catch (err) {
        failed += 1;
        if (failed === 1) log('warning', `Preload: frame ${fn}: ${errorOf(err)}`);
        done += 1;
        continue;
      }
      // its boxes too, right after (the server reads the same frame for its blobs: no seek)
      try { await dataOf(fn).promise; } catch (err) {
        failed += 1;
        if (failed === 1) log('warning', `Preload: boxes of frame ${fn}: ${errorOf(err)}`);
      }
      done += 1;
      if (done % 25 === 0 || done === frames.length) setPreload((p) => p && p.k === sc.k && { ...p, done });
    }
    setPreload((p) => p && p.k === sc.k && { ...p, done, running: false });
    preloadRange.current = null;
    log(failed ? 'warning' : 'info', `Scene ${sc.start.toLocaleString()}: ${frames.length - failed} frames preloaded in ${Math.round((Date.now() - t0) / 1000)} s${failed ? `, ${failed} failed` : ''}`);
  }, [currentScene, current, preload, currentExperiment, log, dataOf]);
  const currentExperimentRef = useRef(currentExperiment);
  currentExperimentRef.current = currentExperiment;
  useEffect(() => {
    preloadGen.current += 1;
    preloadRange.current = null;
    setPreload(null);
    for (const url of blobUrls.current.values()) URL.revokeObjectURL(url);
    blobUrls.current.clear();
  }, [currentExperiment]);
  const scenePreloaded = currentScene && Array.from({ length: Math.min(currentScene.length, PRELOAD_MAX) }, (_, i) => currentScene.start + i)
    .every((fn) => blobUrls.current.has(fn) && datas.current.get(fn)?.value);

  // open a frame (before the browser paints: a cached image replaces the one shown with no frame in between)
  useLayoutEffect(() => {
    if (current == null) return undefined;
    const id = ++latest.current;
    setSelected(null);
    undo.current = [];
    const d = dataOf(current);
    const ask = (promise, again) => promise.then((v) => {
      if (id !== latest.current) return;
      // asked before it was saved here, answered after: once more
      if (!again && !v.saved && annotatedRef.current.has(current)) { forget(current); ask(dataOf(current).promise, true); return; }
      show(v);
    }).catch((err) => { if (id === latest.current) { setFrame({ error: errorOf(err) }); setBoxes([]); setLoaded([]); } });
    const show = (v) => {
      const composed = composeRef.current(current, v);
      shownRef.current = { fn: current, boxes: composed };
      setFrame(v); setBoxes(composed); setLoaded(v.boxes);
    };
    if (d.value) show(d.value);
    else {
      // nothing of the frame left before while this one loads: a key pressed meanwhile (Enter, →) must not save the
      // boxes of the frame before as this frame's
      setFrame(null); setBoxes([]); setLoaded([]);
      shownRef.current = null;
      ask(d.promise, false);
    }
    setImageError(null);
    const im = imageOf(current);
    if (im.value) { setImage(im.value); setImageFn(current); return undefined; }
    // the frame shown stays until this one is here, without its boxes; greyed only when that takes a while
    im.promise.then((img) => { if (id === latest.current) { setImage(img); setImageFn(current); } })
      .catch((err) => { if (id === latest.current) { setImage(null); setImageFn(null); setImageError({ fn: current, text: err.message }); log('error', err.message); } });
    const timer = setTimeout(() => { if (id === latest.current) setSlowFn(current); }, GREY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [current, reloadKey, reopen, dataOf, imageOf, log, forget]);

  // the image shown is another frame's while this one loads (`stale`: its boxes are not drawn, drags only pan);
  // greyed with "Loading frame N…" once that has taken GREY_AFTER_MS (`grey`)
  const [slowFn, setSlowFn] = useState(null);
  const [imageError, setImageError] = useState(null);      // {fn, text}: the image of that frame could not be read
  const stale = image && current != null && imageFn !== current ? current : null;
  const grey = stale != null && slowFn === current;
  useEffect(() => { setImage(null); setImageFn(null); }, [currentExperiment]);

  // only the boxes of the frame open (frame loaded and its number the current one) are ever saved as that frame
  const ready = Boolean(frame && !frame.error && frame.frame_number === current);
  // changed here, or something was carried into it (the boxes proposed now may have it already: saved all the same)
  const dirty = ready && (!sameBoxes(boxes, loaded) || (edits.current.has(current) && !frame.saved));
  // the frame is on the screen, image and boxes, and was painted: opened (Save all then saves its possible swaps too)
  const onScreen = active && ready && image && imageFn === current ? current : null;
  // its boxes are being read, made, or made again after a correction: nothing is drawn, saved or copied meanwhile
  const updating = current != null && !ready && !frame?.error;
  useEffect(() => {
    if (onScreen == null) return undefined;
    let timer;
    const id = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        const first = !opened.current.has(onScreen);
        opened.current.set(onScreen, boxes);
        if (first && doubts.current[onScreen]) setSkippedVersion((v) => v + 1);
      }, 0);
    });
    return () => { cancelAnimationFrame(id); clearTimeout(timer); };
  }, [onScreen, currentExperiment, boxes]);
  // opened, and still with the flies it had then where they were (a frame saved before it may have changed them since)
  const seen = useCallback((fn, now) => opened.current.has(fn) && !otherPlaces(now, opened.current.get(fn)).length, []);
  // closing / reloading the page with annotations not written yet (this frame's edits, labels carried to frames not
  // saved, saves still on their way): the browser asks first
  const unsavedRef = useRef(false);
  unsavedRef.current = Boolean(dirty) || edits.current.size > 0 || pending > 0;
  // the experiment picker waits for the saves and asks before dropping unsaved edits (loadGuard.js)
  useEffect(() => { setAnnotateState({ saving: pending, unsaved: Boolean(dirty) || edits.current.size > 0 }); });
  useEffect(() => () => setAnnotateState({ saving: 0, unsaved: false }), []);
  useEffect(() => {
    const onUnload = (e) => {
      if (!unsavedRef.current) return undefined;
      e.preventDefault();
      e.returnValue = '';   // older browsers need it set
      return '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);
  const duplicates = useMemo(() => {
    const seen = new Map();
    boxes.forEach((b) => { if (/^\d+$/.test(b.label)) seen.set(b.label, (seen.get(b.label) || 0) + 1); });
    return [...seen].filter(([, n]) => n > 1).map(([l]) => l);
  }, [boxes]);
  const missing = useMemo(() => {
    const have = new Set(boxes.map((b) => b.label));
    return Array.from({ length: nAnimals }, (_, i) => String(i + 1)).filter((l) => !have.has(l));
  }, [boxes, nAnimals]);
  const unassigned = boxes.filter((b) => !b.label).length;
  const fragments = useMemo(() => fragmentsOf(boxes, frame?.machine), [boxes, frame]);
  // the identity of each tracked row (rowIdentities), with every box, and without box i (the limits of box i)
  const idArgs = frame?.machine && frame.frame_number === current
    ? [frame.machine, current, splitsOf(frame.chunk), fragLabels.current.get(frame.chunk)] : null;
  const rowIds = useMemo(() => (idArgs ? rowIdentities(boxes, ...idArgs) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [boxes, frame, current]);
  const idsWithout = useCallback((i) => (idArgs ? rowIdentities(boxes.filter((_, k) => k !== i), ...idArgs) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [boxes, frame, current]);
  // the outlines the limits are drawn with: YOLO's squares from the rows, else the frame's blobs, asked for only when a box
  // is selected or drawn (stepping asks the server nothing)
  const outlineCache = useRef(new Map());           // fn -> outlines
  const [outlineTick, setOutlineTick] = useState(0);
  useEffect(() => { outlineCache.current.clear(); }, [currentExperiment]);
  const yolo = isYolo(frame?.machine);
  const wantOutlines = showLimits && current != null && frame?.frame_number === current && !yolo && (selected != null || !!drawMode);
  useEffect(() => {
    if (!wantOutlines || outlineCache.current.has(current)) return;
    const fn = current;
    outlineCache.current.set(fn, null);
    api.get(`/api/annotate/outlines/${fn}`)
      .then((r) => { outlineCache.current.set(fn, r.data.outlines || []); })
      .catch(() => { outlineCache.current.set(fn, []); })
      .finally(() => { if (outlineCache.current.size > 50) outlineCache.current.delete(outlineCache.current.keys().next().value); setOutlineTick((t) => t + 1); });
  }, [wantOutlines, current]);
  const outlines = useMemo(() => (!showLimits || frame?.frame_number !== current ? null
    : yolo ? squaresOf(frame.machine) : outlineCache.current.get(current) || null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showLimits, frame, current, yolo, outlineTick]);
  // regions found earlier on this frame and no longer (e.g. the missing fly got its box) stay, `resolved` (drawn in
  // another colour, listed after the open ones): P / C still work on them
  const pastRegions = useRef(new Map());            // fn -> regions seen on it in this session
  useEffect(() => { pastRegions.current.clear(); }, [currentExperiment]);
  const regions = useMemo(() => {
    if (current == null || !frame || frame.error || frame.frame_number !== current) return [];
    const before = datas.current.get(current - 1)?.value;
    const prev = before && edits.current.has(current - 1) ? editedBoxes(edits.current.get(current - 1), before.boxes, before, splitsOf(before.chunk)) : before?.boxes;
    const live = findRegions(boxes, fragments, frame, prev, duplicates);
    const resolved = (pastRegions.current.get(current) || []).filter((r) => !live.some((l) => overlaps(l, r)))
      .map((r) => ({ ...r, resolved: true }));
    pastRegions.current.set(current, [...live.map(({ resolved: _r, ...r }) => r), ...resolved.map(({ resolved: _r, ...r }) => r)]);
    return [...live, ...resolved];
  }, [boxes, fragments, frame, current, duplicates, splitsOf]);
  const openRegions = regions.filter((r) => !r.resolved).length;
  // zoom to the first region when a frame opens (if on), then Z / the list for the others
  const autoFocused = useRef(null);
  useEffect(() => {
    if (current == null || frame?.frame_number !== current || autoFocused.current === current) return;
    autoFocused.current = current;
    setFocusIdx(0);
    if (zoomProblems && regions.length && !regions[0].resolved) setFocus({ rect: regions[0], mode: 'ensure', key: `auto-${current}` });
  }, [zoomProblems, current, frame, regions]);
  const focusRegion = useCallback((k) => {
    if (k == null) { setFocus({ rect: null, key: `all-${Date.now()}` }); return; }
    if (!regions.length) { log('info', 'Nothing to look at in this frame'); return; }
    const i = ((k % regions.length) + regions.length) % regions.length;
    setFocusIdx(i);
    setFocus({ rect: regions[i], mode: 'force', key: `r${i}-${Date.now()}` });
  }, [regions, log]);

  // frames written by the server in one transaction per request (POST /api/annotate/frames: each frame its own
  // request cost ~0.1-0.2 s, the disk syncs of its transaction), in the order queued; resolves to one bool per frame
  const refetchRef = useRef(null);   // set by the prefetch below
  // items: [frame, boxes, changed by hand]; body: more of the request's body (tracking_batch: "idtrackerai → end"),
  // the answer's batch is then the result's `batch`
  const saveMany = useCallback((items, body = {}) => {
    if (!items.length) return Promise.resolve([]);
    setPending((n) => n + 1);
    const settled = [];
    const writing = new Set(items.map(([fn]) => fn));
    const changes = new Map();     // chunk -> null (labels given: all of it) / first frame the proposals after which change
    for (const [fn, list] of items) {
      const prev = datas.current.get(fn)?.value;
      const relabel = !prev || JSON.stringify(prev.boxes.map((b) => b.label)) !== JSON.stringify(list.map((b) => b.label));
      // saved as proposed, every fly placed (no ⚑, no box without label): the continuity proposals after it, now
      // from this frame, come out the same (checked on 12X: 1911 of 1911 later frames; with a fly lost or a box
      // unlabelled 8 % differ, the saved frame cannot carry that fly; with a blob split in two the saved halves place
      // the flies a little elsewhere than the run did)
      const asProposed = !doubts.current[fn] && !!prev && isContinuity(prev.source) && !(prev.flags || []).length
        && prev.boxes.every((b) => /^\d+$/.test(b.label) && b.fragment == null) && sameBoxes(list, prev.boxes);
      const unchanged = !doubts.current[fn] && !!prev?.saved && JSON.stringify(prev.boxes) === JSON.stringify(list);   // saved again as it was
      forget(fn);
      sending.current.set(fn, (sending.current.get(fn) || 0) + 1);
      settled.push(packRef.current?.hold(chunkOf(fn), fn - 1, fn));
      // other frames of the chunk inherit labels from the saved ones (server side); the continuity proposals after it
      // start from this frame now (its boxes, a fly at a notch moved included)
      const c = chunkOf(fn);
      if (relabel) changes.set(c, null);
      else if (!asProposed && !unchanged && changes.get(c) !== null) changes.set(c, Math.min(fn, changes.get(c) ?? fn));
      if (relabel || !(asProposed || unchanged)) corrections.current.set(c, fn);
    }
    for (const [c, from] of changes) settled.push(dropOutdated(c, from, writing));
    // not written: said on the frame too, and what was changed by hand is kept to be saved again (listed next to the save
    // status; opened, the frame has it); the frames after it are asked for again and follow from what is saved
    const failed = (list, why) => {
      if (!list.length) return;
      const [[first]] = list;
      const kept = list.filter((x) => x[2]);
      for (const [fn, boxesOf] of kept) {
        edits.current.set(fn, { from: fn, kind: 'failed', swaps: edits.current.get(fn)?.swaps, layers: [{ boxes: boxesOf }] });
        if (fn === currentRef.current && frameRef.current?.frame_number === fn) setLoaded(frameRef.current.boxes);
      }
      for (const [fn] of list) if (corrections.current.get(chunkOf(fn)) === fn) corrections.current.delete(chunkOf(fn));
      const reasons = [...new Set(list.map(([fn]) => why(fn)))];
      const text = `${list.length === 1 ? `Frame ${first}` : `${list.length} frames (${first}–${list[list.length - 1][0]})`} not saved: ${reasons.slice(0, 3).join('; ')}`
        + (kept.length ? '. Your changes are kept here: Save all (Ctrl+S) tries again' : '');
      log('error', text);
      setFlash({ level: 'error', text, t: Date.now() });
      setEditsVersion((v) => v + 1);
    };
    const p = queue.current.then(() => api.post('/api/annotate/frames', {
      ...body, experiment: currentExperiment, frames: items.map(([fn, list]) => ({ frame_number: fn, boxes: list })),
    }, { timeout: ANSWER_MS })
      .then((r) => {
        const { saved = [], errors = {}, batch } = unwrap(r.data);
        let editsChanged = false;
        annotatedRef.current = new Map([...annotatedRef.current, ...saved.map((d) => [d.frame_number, { frame_number: d.frame_number, author: d.author, updated: d.updated, n_boxes: d.boxes.length }])]);
        const checked = saved.filter((d) => doubts.current[d.frame_number]);
        for (const { frame_number: fn } of checked) {
          // a possible swap checked: the frames after it are proposed again from it, its labels are not carried there
          // on top of what was proposed before
          if (carryFrom.current === fn) carryGen.current += 1;
          for (const [n, e] of [...edits.current]) if (n > fn && e.from === fn && e.kind !== 'copy') { edits.current.delete(n); editsChanged = true; }
          const { [fn]: _checked, ...rest } = doubts.current;
          doubts.current = rest;
        }
        if (checked.length) {
          keepHolds();
          setPending((n) => n + 1);
          checking.current = checking.current.then(async () => { for (const d of checked) await verifyRef.current(d.frame_number, d.chunk); })
            .catch((err) => log('error', `Frame ${checked[0].frame_number}: could not compare the frames saved after it: ${errorOf(err)}`))
            .finally(() => setPending((n) => n - 1));
        }
        for (const d of saved) {
          const fn = d.frame_number;
          if (edits.current.delete(fn)) editsChanged = true;
          forget(fn);
          if (fn === currentRef.current) {
            // Save all wrote it as now proposed (a frame before it was just corrected): shown as saved, unless changed since
            if (shownRef.current?.fn === fn && shownRef.current.boxes === boxesRef.current && !undo.current.length && !sameBoxes(boxesRef.current, d.boxes)) {
              shownRef.current = { fn, boxes: d.boxes };
              setBoxes(d.boxes);
            }
            setLoaded(d.boxes); setFrame((f) => f && { ...f, saved: true, author: d.author, updated: d.updated });
          }
        }
        if (editsChanged) setEditsVersion((v) => v + 1);
        if (saved.length) refetchRef.current?.();
        for (const c of changes.keys()) packRef.current?.renewSoon(c);
        if (saved.length) {
          const byFrame = new Map(saved.map((d) => [d.frame_number, d]));
          setInfo((old) => {
            if (!old) return old;
            const rest = old.annotated.filter((a) => !byFrame.has(a.frame_number));
            return { ...old, annotated: [...rest, ...saved.map((d) => ({ frame_number: d.frame_number, author: d.author, updated: d.updated, n_boxes: d.boxes.length }))] };
          });
        }
        const ok = new Set(saved.map((d) => d.frame_number));
        failed(items.filter(([fn]) => !ok.has(fn)), (fn) => errors[fn] || 'the server did not write it');
        return Object.assign(items.map(([fn]) => ok.has(fn)), { batch });
      })
      .catch((err) => {
        failed(items, () => errorOf(err));
        return items.map(() => false);
      })
      .finally(() => {
        for (const [fn] of items) { const n = sending.current.get(fn) - 1; if (n > 0) sending.current.set(fn, n); else sending.current.delete(fn); }
        for (const done of settled) done?.();
        setPending((n) => n - 1);
      }));
    queue.current = p;
    return p;
  }, [currentExperiment, log, forget, keepHolds, chunkOf, dropOutdated]);
  // A possible swap was checked (frame fn saved) after a later frame of the same scenes had been saved: that one has the
  // flies as they were followed before. Compared with what follows from fn now; when other flies are there it is a
  // doubt as well (opened and saved again, it is compared with the next one in turn)
  const verifyRef = useRef(null);
  verifyRef.current = async (fn, chunk) => {
    const st = stretchesOf(scenes).find((g) => fn >= g.first && fn <= g.last);
    const times = annotatedRef.current;
    const next = st && [...times.keys()].filter((n) => n > fn && n <= st.last).sort((a, b) => a - b)[0];
    if (next == null || !(times.get(next).updated < times.get(fn).updated)) return;
    const ask = (params) => api.get(`/api/annotate/frame/${next}`, { params }).then((r) => unwrap(r.data));
    const was = await ask({});
    if (was.chunk !== chunk || !was.saved) return;
    const now = await ask({ ...proposalParams.current, proposal: 'continuity2' });
    const flies = otherPlaces(was.boxes, now.boxes);
    if (flies.length) {
      const why = [{ flies, why: `saved before frame ${fn.toLocaleString()} was checked, with other flies than follow from it now`, saved: was.updated }];
      doubts.current = { ...doubts.current, [next]: why };
      opened.current.delete(next);
      holds.current = [...holds.current.filter((h) => h.frame !== next && h.frame !== fn), { frame: next, why, ranges: [[next, st.last]] }];
      datas.current.delete(next);
      annotatedRef.current = new Map(times).set(next, { ...times.get(next), updated: was.updated });
      setInfo((old) => old && { ...old, annotated: old.annotated.map((a) => (a.frame_number === next ? { ...a, updated: was.updated } : a)) });
      keepHolds(true);
    } else if (doubts.current[next]?.[0]?.saved) {
      const { [next]: _same, ...rest } = doubts.current;
      doubts.current = rest;
      keepHolds();
    }
  };
  const save = useCallback((fn, list) => saveMany([[fn, list, undo.current.length > 0 || edits.current.get(fn)?.kind === 'failed']]).then((ok) => ok[0]), [saveMany]);

  const unsave = useCallback(() => {
    if (current == null || !frame?.saved) return;
    if (!window.confirm(`Frame ${current} will no longer count as annotated (its boxes are deleted). Continue?`)) return;
    api.delete(`/api/annotate/frame/${current}`)
      .then(() => {
        forget(current);
        setInfo((old) => old && { ...old, annotated: old.annotated.filter((a) => a.frame_number !== current) });
        setReloadKey((k) => k + 1);   // opened again: the proposal
      })
      .catch((err) => log('error', `Frame ${current}: ${errorOf(err)}`));
  }, [current, frame, log, forget]);

  // leaving a frame: its edits are saved (an untouched proposal is not)
  // open frame fn (and make scene k the current one); false when the frame cannot be left
  const justSaved = useRef(null);
  // the open frame only has labels carried (a region copied) into it, and it is a possible swap not looked at or comes
  // after one not checked: that waits in memory, as the frame does for Save all
  const waits = useCallback(() => {
    if (!split || !frame || frame.saved || undo.current.length) return false;
    if ((frame.swaps?.length || doubts.current[current]) && !opened.current.has(current)) return true;
    const st = stretchesOf(scenes.filter((s) => worked.current.has(s.k))).find((g) => current >= g.first && current <= g.last);
    return Object.keys(doubts.current).some((fn) => (st && fn >= st.first && fn < current)
      || (fn < current && holds.current.some((h) => h.frame === Number(fn) && h.ranges.some(([a, b]) => current >= a && current <= b))));
  }, [split, frame, current, scenes]);
  const go = useCallback((fn, k) => {
    if (fn == null) return false;
    if (fn === current) { if (k != null) setSceneK(k); return true; }
    if (current != null && frame?.frame_number === current) {
      trackOut.current.set(current, boxes.filter((b) => b.track));
      leftBoxes.current.set(current, boxes);
    }
    // Enter has just saved it (`dirty` of this render does not know yet): not sent twice
    // carried into it only, and gone before its image was there: stays to be saved (Save all, or when it is looked at)
    if (dirty && justSaved.current !== current && !waits() && (undo.current.length > 0 || onScreen === current)) {
      if (duplicates.length) { log('warning', `Frame ${current}: local identity ${duplicates.join(', ')} is on two boxes. Fix it (or Ctrl+Z) before leaving the frame`); return false; }
      save(current, boxes);
    }
    if (k != null) setSceneK(k);
    setCurrent(fn);
    return true;
  }, [current, frame, dirty, duplicates, boxes, save, log, waits, onScreen]);

  const goRef = useRef(go);
  goRef.current = go;

  // a link (?tab=annotate&experiment=…&frame=…, App.js): open that frame once the experiment's scenes are here
  const handledRequest = useRef(null);
  useEffect(() => {
    if (!request || handledRequest.current === request.nonce || !info) return;
    if (flatName(info.forExperiment) !== request.experiment) return;
    handledRequest.current = request.nonce;
    const fn = request.frameNumber;
    const scene = scenes.find((s) => fn >= s.start && fn < s.start + s.length);
    goRef.current(fn, scene ? scene.k : null);
  }, [request, info, scenes]);
  const pick = useCallback((sc) => { setTempScene(null); goRef.current(sc.start, sc.k); }, []);
  // a Check labels finding: its frames become the temporary scene, opened at the frame of the change
  const placeOfFinding = useCallback((e) => tempSceneOf(e, annotated), [annotated]);
  const openPlace = useCallback((e) => {
    const place = placeOfFinding(e);
    if (!goRef.current(place.frame, null)) return false;
    setTempScene(place);
    return true;
  }, [placeOfFinding]);

  const stepFrame = useCallback((d) => {
    if (current == null) { if (shownScenes.length) go(shownScenes[0].start, shownScenes[0].k); return; }
    const s = placeOf(current);
    if (s) {
      if (s.temp) {
        const inside = stepInside(s, current, d);
        if (inside != null) { go(inside); return; }
        const text = `${d > 0 ? 'Last' : 'First'} frame of the Check labels scene: “Back to scenes” leaves it`;
        log('info', text); setFlash({ level: 'info', text, t: Date.now() });
        return;
      }
      const target = current + d;
      if (target >= s.start && target < s.start + s.length) { go(target); return; }
      const i = shownScenes.findIndex((x) => x.k === s.k);
      const list = i >= 0 ? shownScenes : scenes;
      const j = (i >= 0 ? i : list.findIndex((x) => x.k === s.k)) + (d > 0 ? 1 : -1);
      if (j >= 0 && j < list.length) go(d > 0 ? list[j].start : list[j].start + list[j].length - 1, list[j].k);
      else log('info', d > 0 ? 'Last scene of the list' : 'First scene of the list');
      return;
    }
    go(current + d);
  }, [current, placeOf, shownScenes, scenes, go, log]);

  const stepScene = useCallback((d) => {
    const t = current != null ? placeOf(current) : null;
    if (t?.temp) { go(stepInside(t, current, d, true)); return; }    // its last / first frame: it is the only scene
    const list = shownScenes;
    if (!list.length) return;
    let j;
    if (current == null) j = d > 0 ? 0 : list.length - 1;
    else {
      const s = sceneOf(current);
      const i = s ? list.findIndex((x) => x.k === s.k) : -1;
      if (i >= 0) j = i + d;
      else {
        const after = list.findIndex((x) => x.start > current);
        j = d > 0 ? (after < 0 ? list.length : after) : (after < 0 ? list.length : after) - 1;
      }
    }
    if (j >= 0 && j < list.length) go(list[j].start, list[j].k);
  }, [shownScenes, current, sceneOf, placeOf, go]);

  // what the copy keys and Save all did, also shown on the frame for a few seconds (the console may be folded or scrolled up)
  const [flash, setFlash] = useState(null);
  // accept this frame as it is shown, then the next one
  const accept = useCallback(() => {
    if (current == null) return;
    if (onScreen !== current) {
      // not what the person looked at: the boxes are being updated, or the image is not there yet
      const what = ready ? 'image' : 'boxes';
      const broken = ready ? imageError?.fn === current : frame?.error;
      setFlash({ level: 'warning', t: Date.now(), text: `Frame ${current}: nothing saved, its ${what} ${broken ? 'could not be read (Retry)' : `${ready ? 'is' : 'are'} not there yet`}` });
      return;
    }
    if (duplicates.length) { log('warning', `Local identity ${duplicates.join(', ')} is on two boxes`); return; }
    save(current, boxes);
    setLoaded(boxes);
    justSaved.current = current;
    stepFrame(1);
    justSaved.current = null;
  }, [current, frame, boxes, duplicates, save, stepFrame, log, onScreen, ready, imageError]);

  useEffect(() => { if (!flash) return undefined; const id = setTimeout(() => setFlash(null), 4000); return () => clearTimeout(id); }, [flash]);
  const say = useCallback((level, text) => { log(level, text); setFlash({ level, text, t: Date.now() }); }, [log]);

  // Ctrl+S: save everything, staying here (as CVAT): this frame as shown, then every frame of each scene opened in
  // this session as it would open (its proposal with the labels and tracks carried into it; saved frames only when
  // something was carried into them) and the frames holding carried labels anywhere. Frames in scene order, so a
  // track goes on from frame to frame.
  // Except, with Split merged flies, where two split flies may have swapped: the scenes (overlapping / adjacent ones
  // together) are saved up to the first such frame nobody looked at; it and every later frame wait, also those opened
  // meanwhile (saved, the proposals after them would start from flies that may be swapped, and a correction would not
  // get past them), and those of later scenes the same tracking goes on into. Frames changed by hand are saved all the
  // same. A frame looked at is saved, the frames after it are proposed again from it, and so on to the next one.
  // the frames not saved that wait for these, in order
  const waitingOf = useCallback((list) => {
    const out = new Set();
    for (const h of list) for (const [a, b] of [[h.frame, h.frame], ...h.ranges]) for (let fn = a; fn <= b; fn += 1) if (!annotatedRef.current.has(fn)) out.add(fn);
    return [...out].sort((a, b) => a - b);
  }, []);
  const savingAll = useRef(false);
  const saveNow = useCallback(async () => {
    const here = current != null && frame && !frame.error && frame.frame_number === current;
    if (here && duplicates.length) { log('warning', `Frame ${current}: local identity ${duplicates.join(', ')} is on two boxes. Nothing saved`); return; }
    if (savingAll.current) { log('info', 'Already saving'); return; }
    savingAll.current = true;
    setPending((n) => n + 1);    // the page asks before closing meanwhile
    const sent = [];
    let batch = [];
    let failed = 0;
    const flush = () => {        // what was gathered so far written, and the proposals it changes dropped
      if (batch.length) { sent.push(saveMany(batch)); batch = []; }
      return queue.current.then(() => checking.current);
    };
    const careful = split && !info?.bundle;
    try {
      const all = new Set(worked.current);
      if (careful) for (const s of scenes) if (holds.current.some((h) => [[h.frame, h.frame], ...h.ranges].some(([a, b]) => s.start <= b && s.start + s.length > a))) all.add(s.k);
      const mine = [...all].map((k) => scenes[k]).filter(Boolean);
      const frames = new Set();
      for (const sc of mine) for (let fn = sc.start; fn < sc.start + sc.length; fn += 1) frames.add(fn);
      for (const fn of edits.current.keys()) frames.add(fn);
      if (here) frames.add(current);
      const list = [...frames].sort((a, b) => a - b);
      if (!here && !list.length) { log('info', 'Nothing to save'); return; }
      if (list.length > 20) log('info', `Saving ${list.length} frames of ${all.size} scene(s)…`);
      // possible swaps of a stretch as it is now proposed: fn -> [{flies, why}] (null: they could not be read)
      const flagsOf = async (g) => {
        const out = new Map();
        for (const sc of g.scenes) {
          let todo = false;
          for (let fn = sc.start; fn < sc.start + sc.length && !todo; fn += 1) todo = !annotatedRef.current.has(fn);
          if (!todo) continue;
          try {
            const d = unwrap((await api.get('/api/annotate/uncertain', { params: { ...proposalParams.current, start: sc.start, length: sc.length }, timeout: 3 * ANSWER_MS })).data);
            if (currentExperimentRef.current !== currentExperiment) return null;
            noteDoubts(d.swaps);
            for (const [fn, x] of Object.entries(d.swaps)) out.set(Number(fn), x);
          } catch (err) {
            log('error', `Scene ${sc.start}: could not check for possible swaps, its frames are not saved: ${errorOf(err)}`);
            return null;
          }
        }
        return out;
      };
      // read before anything is written: from a frame saved in between the tracker no longer knows what made it doubt
      const groups = careful ? stretchesOf(mine) : [];
      if (careful) {
        await queue.current.then(() => checking.current);
        for (const g of groups) g.flags = await flagsOf(g);
      }
      // the frame open first, as it is: when nothing has to be checked, or it was changed by hand (or is saved already)
      if (here && (!careful || frame.saved || (undo.current.length > 0 && !sameBoxes(boxes, frame.boxes)))) {
        sent.push(save(current, boxes));
        setLoaded(boxes);
        trackOut.current.set(current, boxes.filter((b) => b.track));
        frames.delete(current);
        const g = groups.find((x) => current >= x.first && current <= x.last);
        if (g?.flags) { await flush(); g.flags = await flagsOf(g); }
      }
      const read = async (fn) => {
        // (dropped when something it follows from was sent: asked for again after that)
        const v = await dataOf(fn).promise;
        // kept from before the server gave the possible swaps: ask again
        if (!(split && !v.saved && isContinuity(v.source) && !Array.isArray(v.swaps))) return v;
        forget(fn);
        return dataOf(fn).promise;
      };
      let done = 0;
      let corrected = false;     // the last frame gathered is not as proposed: the proposals after it change with it
      const write = async (fn, always = false) => {
        done += 1;
        if (list.length > 200 && done % 200 === 0) log('info', `Save all: ${done} of ${list.length} frames`);
        let v;
        let shown;
        try {
          v = await read(fn);
          shown = composeRef.current(fn, v);
          if (corrected && !v.saved && sameBoxes(shown, v.boxes)) {
            await flush();
            v = await read(fn);
            shown = composeRef.current(fn, v);
            corrected = false;
          }
        } catch (err) { failed += 1; log('error', `Frame ${fn}: ${errorOf(err)}`); return; }
        trackOut.current.set(fn, shown.filter((b) => b.track));
        leftBoxes.current.set(fn, shown);
        if (!always && v.saved && !edits.current.has(fn) && sameBoxes(shown, v.boxes)) return;
        const labels = new Set();
        const dup = shown.find((b) => /^\d+$/.test(b.label) && (labels.has(b.label) || !labels.add(b.label)));
        if (dup) { failed += 1; log('warning', `Frame ${fn} not saved: local identity ${dup.label} is on two boxes`); return; }
        if (!v.saved) corrected = !sameBoxes(shown, v.boxes);
        batch.push([fn, shown, edits.current.get(fn)?.kind === 'failed']);
        if (batch.length >= SAVE_BATCH) { sent.push(saveMany(batch)); batch = []; }
      };
      // changed by hand and left, but the save failed: written whatever comes before, as it was then
      if (careful) {
        const again = [...edits.current].filter(([fn, e]) => e.kind === 'failed' && frames.has(fn)).map(([fn]) => fn).sort((a, b) => a - b);
        for (const fn of again) { await write(fn, true); frames.delete(fn); }
        if (again.length) {
          await flush();
          for (const g of groups) if (g.flags && again.some((fn) => fn >= g.first && fn <= g.last)) g.flags = await flagsOf(g);
        }
      }
      const held = [];
      if (!careful) for (const fn of list) { if (frames.has(fn)) await write(fn); }
      else {
        const inGroup = (fn) => groups.some((g) => fn >= g.first && fn <= g.last);
        for (const fn of list) if (!inGroup(fn)) groups.push({ first: fn, last: fn, scenes: [] });
        groups.sort((a, b) => a.first - b.first);
        for (const g of groups) {
          if (!g.flags && g.scenes.length) { failed += g.last - g.first + 1; continue; }
          await flush();
          if (currentExperimentRef.current !== currentExperiment) return;
          let fn = g.first;
          while (fn <= g.last && annotatedRef.current.has(fn) && !doubts.current[fn]) fn += 1;
          // the tracking its proposals come from goes through a frame that waits to be checked: they wait as well
          const before = held.filter((h) => h.frame < fn);
          if (before.length && fn <= g.last && !annotatedRef.current.has(fn)) {
            try {
              const v = unwrap((await api.get(`/api/annotate/frame/${fn}`, { params: proposalParams.current })).data);
              const h = v.anchor && before.find((x) => v.anchor.frame_number < x.frame);
              if (h) { h.ranges.push([g.first, g.last]); continue; }
            } catch (err) { failed += g.last - g.first + 1; log('error', `Frame ${fn}: ${errorOf(err)}`); continue; }
          }
          for (fn = g.first; fn <= g.last; fn += 1) {
            if (!frames.has(fn) && !doubts.current[fn]) continue;
            let doubt = doubts.current[fn] || (!annotatedRef.current.has(fn) && g.flags?.get(fn));
            if (!g.scenes.length && !doubt && !annotatedRef.current.has(fn)) {      // outside the scenes: its own
              try { const { swaps } = await read(fn); doubt = swaps?.length ? swaps : null; } catch { /* said by write */ }
            }
            if (!doubt) { await write(fn); continue; }
            await flush();
            if (currentExperimentRef.current !== currentExperiment) return;
            let shown;
            try { shown = composeRef.current(fn, await read(fn)); } catch (err) { log('error', `Frame ${fn}: ${errorOf(err)}`); }
            if (!shown || !seen(fn, shown)) {
              held.push({ frame: fn, why: doubt, ranges: [[fn, g.last]] });
              break;
            }
            await write(fn, true);       // looked at: saved, and the rest proposed again from it
            await flush();
            if (!annotatedRef.current.has(fn)) { held.push({ frame: fn, why: doubt, ranges: [[fn, g.last]] }); break; }
            const flags = g.scenes.length ? await flagsOf(g) : new Map();
            if (!flags) { failed += g.last - fn; break; }
            g.flags = flags;
          }
        }
      }
      if (batch.length) sent.push(saveMany(batch));
      const ok = (await Promise.all(sent)).flat();
      await checking.current;
      const good = ok.filter(Boolean).length;
      failed += ok.length - good;
      const text = `${good} frame${good === 1 ? '' : 's'} saved${failed ? `, ${failed} not saved (see above)` : ''}`;
      if (careful && currentExperimentRef.current === currentExperiment) {
        // (those of a frame found meanwhile to have other flies stay)
        holds.current = [...held, ...holds.current.filter((h) => doubts.current[h.frame]?.[0]?.saved && !held.some((x) => x.ranges.some(([a, b]) => h.frame >= a && h.frame <= b)))]
          .sort((a, b) => a.frame - b.frame);
        if (holds.current.length) {
          keepHolds(true);
          setSkippedNote({ saved: good, t: Date.now() });
          const n = holds.current.length;
          say('warning', `${text}. ${waitingOf(holds.current).length} wait for you to check ${n === 1 ? 'a possible swap' : `${n} possible swaps`} (listed above the frame)`);
          return;
        }
        keepHolds(false);
        setSkippedNote(null);
      }
      log(failed ? 'warning' : 'info', text);
    } finally {
      savingAll.current = false;
      setPending((n) => n - 1);
    }
  }, [current, frame, boxes, duplicates, scenes, save, saveMany, log, say, split, info, currentExperiment, keepHolds, noteDoubts, seen, waitingOf, dataOf, forget]);

  // edits
  // carry the label changes of frame `from` to the next frames of its scene: each changed fly is followed by its
  // fragment until the fragment ends; stops at a frame a person saved (or the one open)
  const propagate = useCallback((from, mapping) => {
    const gen = ++carryGen.current;
    carryFrom.current = from;
    const sc = sceneOf(from);
    if (!sc || !mapping.size) return;
    const end = Math.min(sc.start + sc.length, from + 1 + PROPAGATE_MAX);
    const live = new Map(mapping);
    (async () => {
      let last = from;
      for (let n = from + 1; n < end && live.size; n += 1) {
        // only where the fragments are in it is read here, which no correction changes: its boxes as they were do
        let d = datas.current.get(n)?.value ?? outdated.current.get(n);
        if (!d) try { d = await dataOf(n).promise; } catch { break; }
        if (gen !== carryGen.current) return;
        if (d.saved || annotatedRef.current.has(n)) break;
        const entry = edits.current.get(n);
        const base = entry ? editedBoxes(entry, d.boxes, d, splitsOf(d.chunk)) : d.boxes;
        const frags = keysOf(base, d.machine, n, splitsOf(d.chunk));
        for (const f of [...live.keys()]) if (!frags.includes(f)) live.delete(f);
        if (!live.size) break;
        edits.current.set(n, { from, swaps: entry?.swaps || d.swaps, layers: [...(entry?.layers || []), { labels: new Map(live), from }] });
        last = n;
        // the frame open (reached before the carry): its boxes too, unless edited there
        if (n === currentRef.current && shownRef.current?.fn === n && shownRef.current.boxes === boxesRef.current && frameRef.current?.frame_number === n) {
          const boxesNow = composeRef.current(n, frameRef.current);
          shownRef.current = { fn: n, boxes: boxesNow };
          setBoxes(boxesNow);
        }
        if ((n - from) % 10 === 0) setEditsVersion((v) => v + 1);
      }
      setEditsVersion((v) => v + 1);
      if (last > from) log('info', `Frame ${from}: labels carried to frames ${from + 1}–${last} (${[...mapping].map(([f, l]) => `fragment ${f} → ${l}`).join(', ')})`);
    })();
  }, [sceneOf, dataOf, log, splitsOf]);
  const carryChange = useCallback((before, after) => {
    if (!carry || current == null || !frame?.machine) return;
    propagate(current, changedFragments(before, after, frame.machine, current, splitsOf(frame.chunk, [current, after, frame.machine])));
  }, [carry, current, frame, propagate, splitsOf]);

  const commit = useCallback((next, opts = {}) => {
    const before = opts.before || boxes;
    undo.current.push(before);
    if (undo.current.length > UNDO_DEPTH) undo.current.shift();
    setBoxes(next);
    if (opts.select !== undefined) setSelected(opts.select);
    carryChange(before, next);
    recordLabels(before, next);
  }, [boxes, carryChange, recordLabels]);
  const dragStart = useRef(null);
  const onDraft = useCallback((next) => {
    if (dragStart.current == null) dragStart.current = boxes;
    setBoxes(next);
  }, [boxes]);
  const onCommit = useCallback((next, opts = {}) => {
    const before = dragStart.current || boxes;
    dragStart.current = null;
    commit(next, { ...opts, before });
  }, [boxes, commit]);
  const undoLast = useCallback(() => {
    const prev = undo.current.pop();
    if (!prev && trackingBatchRef.current) { undoTrackingRef.current?.(); return; }      // "idtrackerai → end"
    if (!prev) { log('info', 'Nothing to undo in this frame'); return; }
    carryChange(boxes, prev);
    recordLabels(boxes, prev);
    // a track hidden here and back with the undo: carried again
    for (const b of prev) if (b.track && hiddenAt.current.get(b.track) === current && !boxes.some((q) => q.track === b.track)) hiddenAt.current.delete(b.track);
    setBoxes(prev);
    setSelected(null);
  }, [log, boxes, carryChange, recordLabels, current]);

  // a label on the selected box; a local identity already used moves to the other box's old label
  const setLabel = useCallback((label) => {
    if (selected == null || !boxes[selected]) { setNewLabel(label); return; }
    const old = boxes[selected].label;
    const next = boxes.map((b, i) => {
      if (i === selected) return { ...b, label, inherited: undefined };
      if (label && /^\d+$/.test(label) && b.label === label) return { ...b, label: /^\d+$/.test(old) ? old : '', inherited: undefined };
      return b;
    });
    commit(next);
  }, [selected, boxes, commit]);
  // deleting a track's box (or H) hides the track: it is no longer carried from this frame on
  const removeSelected = useCallback(() => {
    if (selected == null || !boxes[selected]) return;
    const { track } = boxes[selected];
    if (track) hiddenAt.current.set(track, current);
    commit(boxes.filter((_, i) => i !== selected));
    setSelected(null);
  }, [selected, boxes, commit, current]);
  const hideSelected = useCallback(() => {
    if (selected == null || !boxes[selected]?.track) { log('info', 'Select a box of a track to hide it (a shape is deleted with Del)'); return; }
    removeSelected();
  }, [selected, boxes, removeSelected, log]);
  const resetToProposal = useCallback((which = '1') => {
    if (current == null) return;
    // a proposal again (also for a saved frame): the solver's, or idtrackerai's boxes ('tracking')
    const proposal = which === 'continuity' && contRef.current === 2 ? 'continuity2' : which;
    api.get(`/api/annotate/frame/${current}`, { params: { proposal, ...proposalParams.current } })
      .then((r) => commit(unwrap(r.data).boxes))
      .catch((err) => log('error', errorOf(err)));
  }, [current, commit, log]);
  // the boxes of frame fn as it was left in this session, else as it would open (its carried labels and tracks
  // included); never waits for a save to come back
  // read without waiting for the saves queued (dataOf waits for all of them, seconds or more while a Save all or label
  // carries are on their way): a frame left here is in leftBoxes, a frame with copied / carried boxes in edits
  const boxesOfFrame = useCallback(async (fn) => {
    if (leftBoxes.current.has(fn)) return leftBoxes.current.get(fn);
    const known = datas.current.get(fn)?.value;
    if (known) return composeRef.current(fn, known);
    // dropped by a save on its way: what it will be, so after that save
    const v = outdated.current.has(fn) ? await dataOf(fn).promise
      : unwrap((await api.get(`/api/annotate/frame/${fn}`, { params: proposalParams.current })).data);
    return composeRef.current(fn, v);
  }, [dataOf]);
  const plain = ({ x0, y0, x1, y1, label, track, fragment }) => ({ x0, y0, x1, y1, label, ...(track ? { track } : {}), ...(fragment != null ? { fragment } : {}) });
  // P: the boxes of the frame just before this one
  const copyPrevious = useCallback(async () => {
    const fn = current;
    if (fn == null || !ready) return;
    let prev;
    try { prev = await boxesOfFrame(fn - 1); } catch (err) { say('error', `Frame ${fn - 1}: ${errorOf(err)}`); return; }
    if (currentRef.current !== fn) return;
    commit(prev.map(plain));
    say('info', `Frame ${fn}: boxes of frame ${fn - 1} copied`);
  }, [current, ready, boxesOfFrame, commit, say]);
  // Shift+P: only inside the region to look at (dashed box) under the pointer: this frame's boxes whose centre is in
  // it are replaced by those of the frame before; nothing happens with the pointer outside every region
  // the area P / C act on: the dashed region under the pointer, else the box under it (the smallest, + BOX_AREA_PAD:
  // a frame already corrected has no region left where the problem was) -> {rect, name} or null
  const areaAt = useCallback((p) => {
    if (!p) return null;
    const k = regions.findIndex((r) => inside(r, p.x, p.y));
    if (k >= 0) return { rect: regions[k], name: `region ${k + 1}` };
    const hits = boxes.filter((b) => inside(b, p.x, p.y)).sort((a, b) => (a.x1 - a.x0) * (a.y1 - a.y0) - (b.x1 - b.x0) * (b.y1 - b.y0));
    if (!hits.length) return null;
    const b = hits[0];
    return { rect: { x0: b.x0 - BOX_AREA_PAD, y0: b.y0 - BOX_AREA_PAD, x1: b.x1 + BOX_AREA_PAD, y1: b.y1 + BOX_AREA_PAD }, name: `box ${b.label || '?'}` };
  }, [regions, boxes]);
  const copyPreviousRegion = useCallback(async (p) => {
    const fn = current;
    if (fn == null) return;
    if (!ready) { say('info', 'Copy previous in region: the frame is still loading, try again'); return; }
    const area = areaAt(p);
    if (!area) { say('info', 'Copy previous in region: the pointer is not on a dashed region or a box, nothing copied'); return; }
    const region = area.rect;
    let prev;
    try { prev = await boxesOfFrame(fn - 1); } catch (err) { say('error', `Frame ${fn - 1}: ${errorOf(err)}`); return; }
    if (currentRef.current !== fn) return;
    const r = replaceInRegion(boxes, prev, region);
    commit(r.boxes);
    setSelected(null);
    say(r.cleared.length ? 'warning' : 'info', `Frame ${fn}: ${r.added} box${r.added === 1 ? '' : 'es'} of frame ${fn - 1} copied into ${area.name} (${r.replaced} replaced)${r.cleared.length ? `; ${r.cleared.join(', ')} taken off a box outside the region` : ''}`);
  }, [current, ready, areaAt, boxes, boxesOfFrame, commit, say]);
  // C: this frame's boxes inside the region under the pointer go into the same rectangle of the next `forwardN`
  // frames, up to the end of the scene (copyForward.js), as edits not saved yet, shown when each frame opens and
  // written when it is left or by Save all
  const [forwardN, setForwardN] = useState(() => { try { const v = Number(localStorage.getItem('fh-annotate-forward-n')); return v >= 1 ? v : 10; } catch { return 10; } });
  useEffect(() => { try { localStorage.setItem('fh-annotate-forward-n', String(forwardN)); } catch { /* ignore */ } }, [forwardN]);
  const copyRegionForward = useCallback(async (p) => {
    const fn = current;
    if (fn == null) return;
    if (!ready) { say('info', 'Copy region forward: the frame is still loading, try again'); return; }
    const area = areaAt(p);
    if (!area) { say('info', 'Copy region forward: the pointer is not on a dashed region or a box, nothing copied'); return; }
    const region = area.rect;
    const place = placeOf(fn);
    const plan = forwardPlan(fn, place, forwardN);
    if (!plan.frames) { say('info', `Copy region forward: frame ${fn} is the last one of the ${place.temp ? 'Check labels scene' : 'scene'}, nothing copied (it stops at the end of the scene)`); return; }
    const source = boxes;
    say('info', `Frame ${fn}: copying ${area.name} into frames ${plan.first}–${plan.last}…`);
    let done = 0;
    let replaced = 0;
    const cleared = [];
    for (let k = plan.first; k <= plan.last; k += 1) {
      let target;
      try { target = await boxesOfFrame(k); } catch (err) { say('error', `Frame ${k}: ${errorOf(err)}`); break; }
      const r = replaceInRegion(target, source, region);
      const entry = edits.current.get(k);
      edits.current.set(k, { from: fn, kind: 'copy', swaps: entry?.swaps || datas.current.get(k)?.value?.swaps, layers: [...(entry?.layers || []), { region, source }] });
      if (leftBoxes.current.has(k)) leftBoxes.current.set(k, r.boxes);
      replaced += r.replaced;
      if (r.cleared.length) cleared.push(`${k} (${r.cleared.join(', ')})`);
      done += 1;
    }
    setEditsVersion((v) => v + 1);
    if (!done) return;
    const added = source.filter((b) => inside(region, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)).length;
    say(cleared.length ? 'warning' : 'info', `Frame ${fn}: ${added} box${added === 1 ? '' : 'es'} of ${area.name} copied into frames ${fn + 1}–${fn + done}${done === plan.frames ? forwardWhere(plan, place || {}) : ''} (${replaced} replaced; not saved until each frame is left or Save all)${cleared.length ? `; taken off a box outside the region in frame ${cleared.join(', ')}` : ''}`);
  }, [current, ready, areaAt, boxes, forwardN, boxesOfFrame, say, placeOf]);

  const stepFlag = useCallback((d) => {
    const list = todoFlags.filter((f) => f !== current);
    if (!list.length) { log('info', 'No flagged frame left to check'); return; }
    const ref = current ?? -1;
    const target = d > 0 ? list.find((f) => f > ref) ?? list[0] : [...list].reverse().find((f) => f < ref) ?? list[list.length - 1];
    go(target);
  }, [todoFlags, current, go, log]);

  // Frames of the current scene whose continuity v2 proposal is uncertain (/api/annotate/uncertain: a crossing, a fly
  // lost / reappeared, a merged blob, the number of detections changing…): marked in the strip, read again a moment
  // after each save (the frames after a saved one follow from it)
  const [uncertain, setUncertain] = useState({ k: null, frames: new Map() });    // frame -> [why]
  const canUncertain = cont === 2 && !info?.bundle;
  const uncertainParams = (s) => ({ ...proposalParams.current, start: s.start, length: s.length });
  // the same answer from the frames kept here, when each of the scene not saved is (the server would follow the flies again
  // from the last sure frame, seconds when that is far back): /api/annotate/uncertain, or null: ask it
  const keptUncertain = async (s) => {
    const frames = [];
    const swaps = {};
    for (let fn = s.start; fn < s.start + s.length; fn += 1) {
      if (annotatedRef.current.has(fn)) continue;
      const v = datas.current.get(fn)?.value || await packRef.current?.frameData(fn);      // eslint-disable-line no-await-in-loop
      if (!v || v.saved || !(v.source === 'continuity2' || v.source === 'solver')) return null;
      const why = v.source === 'solver' ? v.flags : v.uncertain;
      if (why?.length) frames.push([fn, why]);
      if (v.source !== 'solver' && v.swaps?.length) swaps[fn] = v.swaps;
    }
    return { frames, swaps };
  };
  const askUncertain = async (s, signal) => (await keptUncertain(s)) || (signal.aborted ? null : unwrap((await api.get('/api/annotate/uncertain', { params: uncertainParams(s), signal })).data));
  useEffect(() => {
    if (!active || !canUncertain || !currentScene) { setUncertain((u) => (u.frames.size ? { k: null, frames: new Map() } : u)); return undefined; }
    let live = true;
    const s = currentScene;
    const stop = new AbortController();      // another scene opened: its connection is free for the boxes
    const id = setTimeout(() => {
      queue.current.then(() => (live ? askUncertain(s, stop.signal) : null))
        .then((d) => {
          if (!live || !d) return;
          setUncertain({ k: s.k, frames: new Map(d.frames) });
          if (split) noteDoubts(d.swaps);
        })
        .catch(() => {});    // only marks: the jump says what is wrong
    }, 700);
    return () => { live = false; clearTimeout(id); stop.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, canUncertain, currentScene?.k, currentScene?.start, info?.experiment, info?.annotated, cont, split]);
  const marks = currentScene && uncertain.k === currentScene.k ? uncertain.frames : null;
  const marksRef = useRef(null);
  marksRef.current = marks;

  // J: open the next frame of this scene whose proposal is uncertain. It only moves: the frames passed over are not
  // saved. An edited frame is saved first, as whenever it is left (the proposals after it follow from it)
  const jumping = useRef(false);
  const nextUncertain = useCallback(async () => {
    if (!canUncertain) {
      say('info', info?.bundle ? 'Next uncertain: not available in a minimal bundle (it has no continuity proposals)' : 'Next uncertain: choose Proposal = Continuity v2 (v1 does not say where it is unsure)');
      return;
    }
    const s = currentScene;
    const fn = current;
    if (!s || fn == null) { say('info', 'Next uncertain: open a scene first'); return; }
    if (jumping.current) return;
    jumping.current = true;
    try {
      let saved = '';
      if (dirty && frame?.frame_number === fn && !waits() && (undo.current.length > 0 || onScreen === fn)) {
        if (duplicates.length) { log('warning', `Frame ${fn}: local identity ${duplicates.join(', ')} is on two boxes. Fix it (or Ctrl+Z) before leaving the frame`); return; }
        if (!await save(fn, boxes)) return;
        saved = ` (your changes to frame ${fn} are saved)`;
      }
      await queue.current;
      const kept = await keptUncertain(s);
      const found = kept ? kept.frames.filter(([f]) => f > fn)
        : unwrap((await api.get('/api/annotate/uncertain', { params: { ...uncertainParams(s), after: fn } })).data).frames;
      if (currentRef.current !== fn) return;      // moved meanwhile
      if (!found.length) { say('info', `No uncertain frame left in this scene after frame ${fn}${saved}`); return; }
      const [next, why] = found[0];
      if (goRef.current(next, s.k)) say('info', `Frame ${next}: ${why.join(' · ')}${next > fn + 1 ? ` (${next - fn - 1} frame${next === fn + 2 ? '' : 's'} passed over, not saved)` : ''}`);
    } catch (err) {
      say('error', `Next uncertain: ${errorOf(err)}`);
    } finally { jumping.current = false; }
  }, [canUncertain, info, currentScene, current, dirty, frame, duplicates, boxes, save, say, log, waits, onScreen]);

  // the frame ← / → would open from fn (across scenes, as stepFrame)
  const neighbour = useCallback((fn, d) => {
    const s = placeOf(fn);
    if (!s) return fn + d;
    if (fn + d >= s.start && fn + d < s.start + s.length) return fn + d;
    if (s.temp) return null;
    let list = shownScenes;
    let i = list.findIndex((x) => x.k === s.k);
    if (i < 0) { list = scenes; i = list.findIndex((x) => x.k === s.k); }
    const j = i + (d > 0 ? 1 : -1);
    if (j < 0 || j >= list.length) return null;
    return d > 0 ? list[j].start : list[j].start + list[j].length - 1;
  }, [placeOf, shownScenes, scenes]);

  // load ahead: the next PREFETCH_AHEAD frames, the PREFETCH_BEHIND before, the next / previous flagged frames
  const prefetchPlan = useRef({ image: [], data: [] });
  const prefetching = useRef({ image: false, data: false });
  const lastPlan = useRef([]);
  const runPrefetch = useCallback((kind, plan) => {
    prefetchPlan.current[kind] = [...plan];
    if (prefetching.current[kind]) return;
    prefetching.current[kind] = true;
    (async () => {
      while (prefetchPlan.current[kind].length) {
        const fn = prefetchPlan.current[kind].shift();
        const map = kind === 'image' ? images.current : datas.current;
        if (map.get(fn)?.value) continue;
        // a scene being preloaded: its images come from the preload (one reader on the server: two positions
        // read in turn would seek each time)
        const pr = preloadRange.current;
        const preloaded = (f) => pr && f >= pr[0] && f < pr[1];
        if (kind === 'data') {     // the boxes of many frames come in one answer
          const some = [fn];
          while (some.length < ASK_MAX && prefetchPlan.current.data.length) some.push(prefetchPlan.current.data.shift());
          await Promise.allSettled(some.filter((f) => !preloaded(f)).map((f) => dataOf(f).promise));
          continue;
        }
        if (preloaded(fn) && !blobUrls.current.has(fn)) continue;
        try { await imageOf(fn).promise; } catch { /* shown when opened */ }
      }
      prefetching.current[kind] = false;
    })();
  }, [imageOf, dataOf]);
  // a save drops the boxes of the frames after it in the chunk (they change): read them again now, not when opened
  refetchRef.current = () => { if (lastPlan.current.length) runPrefetch('data', lastPlan.current); };
  useEffect(() => {
    if (current == null || !active) return;
    const walk = (d, n) => {
      const out = [];
      let fn = current;
      for (let i = 0; i < n; i += 1) { fn = neighbour(fn, d); if (fn == null || fn < 0) break; out.push(fn); }
      return out;
    };
    const flagsTodo = todoFlags.filter((f) => f !== current);
    const nextFlag = flagsTodo.find((f) => f > current);
    const nextMark = marksRef.current && [...marksRef.current.keys()].find((f) => f > current && !annotated.has(f));    // J
    const prevFlag = [...flagsTodo].reverse().find((f) => f < current);
    const sc = sceneOf(current);
    const i = sc ? shownScenes.findIndex((x) => x.k === sc.k) : -1;
    const sceneStarts = i < 0 ? [] : [shownScenes[i + 1], shownScenes[i - 1]].filter(Boolean).map((x) => [x.start, x.start + 1, x.start + 2]);
    const ahead = walk(1, PREFETCH_AHEAD);
    // forward first: the server reads on from its last frame without seeking (a jump elsewhere is a seek). Frames
    // of the pre-download are decoded here, in any order: the first frames of the scenes next / before soon
    const packed = packRef.current?.hasImage(current);
    const groups = packed
      ? [ahead.slice(0, 2), ...sceneStarts.map((g) => g.slice(0, 1)), ahead.slice(2, 10), ...sceneStarts, ahead.slice(10),
        walk(-1, PREFETCH_BEHIND).reverse(), ...[nextMark, nextFlag, prevFlag].filter((f) => f != null).map((f) => [f, f + 1, f + 2])]
      : [ahead.slice(0, 10), ...sceneStarts, ahead.slice(10), walk(-1, PREFETCH_BEHIND).reverse(),
        ...[nextMark, nextFlag, prevFlag].filter((f) => f != null).map((f) => [f, f + 1, f + 2])];
    const seen = new Set([current]);
    const plan = [];
    for (const g of groups) for (const fn of g) if (!seen.has(fn)) { seen.add(fn); plan.push(fn); }
    // images and boxes in two loops: images (read forward from the video) are not held up by boxes waiting for the
    // saves queued, or read again after a save of the chunk
    lastPlan.current = plan;
    for (const kind of ['image', 'data']) runPrefetch(kind, plan);
  }, [current, active, neighbour, todoFlags, sceneOf, shownScenes, runPrefetch]);

  const propose = useCallback(() => {
    const again = info?.proposal_run;
    if (again && !window.confirm('Make the proposals again? Frames you saved are kept (and their labels guide the solver); unsaved frames get the new proposals.')) return;
    api.post('/api/annotate/propose')
      .then((r) => trackJob(unwrap(r.data)))
      .then((job) => {
        if (!job) return;
        const res = job.result;
        if (job.status === 'done') log('success', `Proposals made: ${JSON.stringify(res?.summary?.decisions || {})}, ${res?.summary?.flagged_frames ?? '?'} frames flagged`);
        else if (res?.tail) log('error', `${res.command}\n${res.tail.slice(-15).join('\n')}`);
        fetchInfo();
        setReloadKey((k) => k + 1);
      })
      .catch((err) => log('error', `Propose: ${errorOf(err)}`));
  }, [info, trackJob, log, fetchInfo]);

  // scene_qc.csv made here: make-identogram + auto-annotate-qc (the validation pipeline's first steps) as a job.
  // Per experiment, as the integration: {experiment: job} started here; the server runs one per experiment and any
  // number of experiments at once, so another experiment's job never grays the button out
  // {experiment (flat): job}, from the toolbar's button (the loaded experiment) or the Prepare scenes card (any)
  const [preparingJobs, setPreparingJobs] = useState({});
  const [prepared, setPrepared] = useState(0);      // bumped when one ends: the cards read their lists again
  const startPrepare = useCallback((experiment, body) => {
    const name = flatName(experiment);
    const follow = (job) => {
      setPreparingJobs((old) => ({ ...old, [name]: job }));
      trackJob(job).then((ended) => {
        setPreparingJobs(({ [name]: _, ...rest }) => rest);
        setPrepared((n) => n + 1);
        if (!ended) return;
        const steps = ended.result?.steps || [];
        if (ended.status === 'done') log('success', `Scenes of ${name} prepared: ${ended.result?.scenes ?? '?'} scenes to check`);
        else {
          const failed = steps.find((st) => st.exit_code !== 0);
          if (failed) log('error', `${failed.command}\n${failed.tail.slice(-15).join('\n')}`);
        }
        if (flatName(fetchedFor.current) === name) fetchInfo();     // the experiment shown (another may be by now)
      });
    };
    return api.post('/api/annotate/prepare', { experiment, ...body })
      .then((r) => follow(unwrap(r.data)))
      .catch((err) => {
        // already running (e.g. started before a reload): follow that job
        const running = err.response?.status === 409 && err.response.data?.job;
        if (running) { log('info', `The scenes of ${name} are being prepared already`); follow(running); return; }
        log('error', `Prepare scenes of ${name}: ${errorOf(err)}`);
      });
  }, [trackJob, log, fetchInfo]);
  const prepare = useCallback(() => {
    const again = info?.source?.kind === 'scene_qc';
    if (again && !window.confirm('Make scene_qc.csv again? The scenes listed can change; boxes you saved are kept.')) return;
    startPrepare(currentExperiment, { force: again });
  }, [info, currentExperiment, startPrepare]);
  const prepareListed = useCallback((experiment) => startPrepare(experiment, { from_list: true }), [startPrepare]);

  const toggleFull = useCallback(() => {
    if (full) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      setFull(false);
    } else {
      setFull(true);
      // the browser's full screen too when allowed (else the tab fills the window)
      rootEl?.requestFullscreen?.().catch(() => {});
    }
  }, [full, rootEl]);
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => { if (!active && full) toggleFull(); }, [active, full, toggleFull]);

  // "idtrackerai → end" (Shift+T): idtrackerai's boxes, as the "idtrackerai boxes" button gives them, on every frame
  // after this one up to the end of its scene (GET /api/annotate/tracking_boxes: one box per blob with its local
  // identity, the labels a person gave its fragment in the saved frames of the chunk before them; the frames being
  // replaced give none), saved as one batch through the usual saves (saveMany with tracking_batch; the log notes
  // "idtrackerai boxes after frame N, batch B"), which ↶ Undo (or Ctrl+Z with nothing to undo in the frame) takes
  // back: each frame not saved again since returns to what it was. This frame and those before it are not changed;
  // its own changes are saved first, as when it is left, so the labels given in it go on into the others
  const [trackingBatch, setTrackingBatch] = useState(null);   // {id, after, first, last, frames} made in this session
  useEffect(() => { setTrackingBatch(null); }, [currentExperiment]);
  const [applying, setApplying] = useState(null);             // {done, total, what} while it reads / saves
  const applyingRef = useRef(false);
  const trackingToEnd = useCallback(async () => {
    const fn = current;
    const sc = fn != null ? placeOf(fn) : null;
    if (fn == null || !sc) { say('info', 'idtrackerai → end: open a frame of a scene first'); return; }
    const plan = trackingPlan(fn, sc, annotatedRef.current, edits.current);
    if (!plan) { say('info', `idtrackerai → end: frame ${fn.toLocaleString()} is the last of the scene, nothing after it`); return; }
    if (applyingRef.current) { say('info', 'idtrackerai → end: already applying'); return; }
    if (duplicates.length) { say('warning', `Frame ${fn}: local identity ${duplicates.join(', ')} is on two boxes. Fix it (or Ctrl+Z) first`); return; }
    const { first, last, frames, saved: human } = plan;
    const saveHere = dirty && justSaved.current !== fn && !waits() && (undo.current.length > 0 || onScreen === fn);
    if (!window.confirm(trackingConfirm(fn, plan, { temp: !!sc.temp, saveHere }))) return;
    applyingRef.current = true;
    setApplying({ done: 0, total: frames.length, what: 'reading' });
    setPending((n) => n + 1);    // the page / another experiment asks first meanwhile
    const experiment = currentExperiment;
    try {
      if (saveHere) { save(fn, boxes); setLoaded(boxes); }
      await queue.current;      // after the saves sent (this frame's among them): its labels are inherited
      const got = {};
      const errors = {};
      let next = first;
      while (next != null) {
        const r = unwrap((await api.get('/api/annotate/tracking_boxes', { params: { experiment, first: next, last, after: fn }, timeout: ANSWER_MS })).data);
        Object.assign(got, r.frames);
        Object.assign(errors, r.errors);
        next = r.next;
        if (fetchedFor.current !== experiment) throw new Error('another experiment was loaded');
        setApplying({ done: Object.keys(got).length + Object.keys(errors).length, total: frames.length, what: 'reading' });
      }
      // replaced: what was carried into them here, or left in them, is not shown or saved any more
      for (const f of frames) { edits.current.delete(f); leftBoxes.current.delete(f); trackOut.current.delete(f); }
      setEditsVersion((v) => v + 1);
      const items = frames.filter((f) => got[f]).map((f) => [f, got[f], true]);
      let batch = null;
      let saved = 0;
      for (let k = 0; k < items.length; k += SAVE_BATCH) {
        const res = await saveMany(items.slice(k, k + SAVE_BATCH),
          { tracking_batch: batch == null ? { after: fn, first, last } : { id: batch } });
        saved += res.filter(Boolean).length;
        if (res.batch == null) break;           // not written: the rest would not be in its batch
        batch = res.batch;
        setApplying({ done: saved, total: items.length, what: 'saving' });
      }
      const missed = Object.entries(errors);
      if (batch != null) setTrackingBatch({ id: batch, after: fn, first, last, frames: saved });
      say(missed.length || saved < items.length ? 'warning' : 'info',
        `idtrackerai boxes saved in ${saved} of ${frames.length} frames after frame ${fn.toLocaleString()} (${first.toLocaleString()}–${last.toLocaleString()})`
        + (human ? `, ${human} saved before overwritten` : '') + (batch != null ? ` (batch ${batch}: ↶ Undo idtrackerai or Ctrl+Z)` : '')
        + (missed.length ? `; not made for ${missed.length}: ${missed.slice(0, 3).map(([f, why]) => `${f} ${why}`).join('; ')}` : ''));
    } catch (err) {
      say('error', `idtrackerai → end: ${errorOf(err)}`);
    } finally {
      applyingRef.current = false;
      setApplying(null);
      setPending((n) => n - 1);
    }
  }, [current, placeOf, say, duplicates, dirty, waits, onScreen, currentExperiment, save, boxes, saveMany]);
  // the batch the ↶ button takes back: made here, else the last one of the server not undone with frames still as it saved
  const undoableTracking = trackingBatch
    || (info?.tracking_batches || []).find((b, i) => i === 0 && !b.undone && b.kept > 0) || null;
  const undoTracking = useCallback(async (b) => {
    if (!b) return;
    if (!window.confirm(`Undo "idtrackerai → end" of frames ${b.first.toLocaleString()}–${b.last.toLocaleString()} (batch ${b.id})?\n\n`
      + 'Each of its frames goes back to what it was before (its saved boxes, or not saved); frames saved again since are kept.')) return;
    setPending((n) => n + 1);
    try {
      await queue.current;
      const r = unwrap((await api.post(`/api/annotate/tracking_boxes/${b.id}/undo`, { experiment: currentExperiment })).data);
      setTrackingBatch(null);
      const chunks = new Set(r.frames.map(chunkOf));
      for (const f of r.frames) { leftBoxes.current.delete(f); trackOut.current.delete(f); forget(f); }
      for (const c of chunks) dropOutdated(c, null, new Set())();
      say('info', `idtrackerai boxes of batch ${b.id} undone: ${r.restored} frame${r.restored === 1 ? '' : 's'} back to the boxes saved before, ${r.unsaved} no longer saved`
        + (r.kept ? `, ${r.kept} saved again since kept` : ''));
      await fetchInfo();
    } catch (err) {
      say('error', `Undo idtrackerai boxes: ${errorOf(err)}`);
    } finally {
      setPending((n) => n - 1);
    }
  }, [currentExperiment, chunkOf, forget, dropOutdated, say, fetchInfo]);
  // a repair of boxes left behind written or undone (StaleBoxes.js): its frames are read again, and the others of the chunk
  const staleChanged = useCallback(async ({ frames }) => {
    for (const f of frames) { leftBoxes.current.delete(f); trackOut.current.delete(f); forget(f); }
    for (const c of new Set(frames.map(chunkOf))) dropOutdated(c, null, new Set())();
    await fetchInfo();
  }, [chunkOf, forget, dropOutdated, fetchInfo]);
  trackingBatchRef.current = trackingBatch;
  undoTrackingRef.current = () => undoTracking(trackingBatch);
  // labels of whole fragments (swap completion, solver, decisions): a batch undone stops counting
  const undoFragmentBatch = useCallback(async (b) => {
    if (!b) return;
    if (!window.confirm(`Undo the ${b.kind} batch ${b.id} (${b.n} fragment label${b.n === 1 ? '' : 's'}, chunk${b.chunks.length === 1 ? '' : 's'} ${b.chunks.join(', ')})?\n\n`
      + 'Its fragments go back to the label they had before it. Boxes you saved are not touched.')) return;
    setPending((n) => n + 1);
    try {
      await queue.current;
      unwrap((await api.post(`/api/annotate/fragment_batches/${b.id}/undo`, { experiment: currentExperiment })).data);
      for (const c of b.chunks) dropOutdated(c, null, new Set())();
      say('info', `Fragment labels of batch ${b.id} undone`);
      await fetchInfo();
    } catch (err) {
      say('error', `Undo fragment labels: ${errorOf(err)}`);
    } finally {
      setPending((n) => n - 1);
    }
  }, [currentExperiment, dropOutdated, say, fetchInfo]);

  // the frame's actions (buttons and their keys), so "." / Repeat does the last one again (as Vim's "."): `src` =
  // 'key' or 'button'; "Copy previous in region" takes the pointer now from a key, where it was last on the frame
  // from a button
  const actions = useRef({});
  actions.current = {
    accept: () => accept(),
    saveNow: () => saveNow(),
    copyAll: () => copyPrevious(),
    copyRegion: (src) => copyPreviousRegion(src === 'key' ? pointer.current : lastPointer.current),
    copyForward: (src) => copyRegionForward(src === 'key' ? pointer.current : lastPointer.current),
    draw: (src, kind) => setDrawMode((m) => (m === kind ? null : kind)),
    hide: () => hideSelected(),
    remove: () => removeSelected(),
    proposal: (src, which) => resetToProposal(which),
    unsave: () => unsave(),
    groupViewer: () => onOpenFrame?.(current),
    label: (src, l) => setLabel(l),
    frame: (src, d) => stepFrame(d),
    scene: (src, d) => stepScene(d),
    flag: (src, d) => stepFlag(d),
    uncertain: () => nextUncertain(),
    trackingToEnd: () => trackingToEnd(),
  };
  const lastAction = useRef(null);                  // [name, args] of the last action done
  const [lastName, setLastName] = useState(null);
  const act = useCallback((name, src, ...args) => {
    lastAction.current = [name, args];
    setLastName(name);
    actions.current[name](src, ...args);
  }, []);
  const repeat = useCallback((src) => {
    if (!lastAction.current) { log('info', 'Nothing to repeat yet'); return; }
    const [name, args] = lastAction.current;
    actions.current[name](src, ...args);
  }, [log]);
  const ACTION_NAMES = {
    accept: 'Save & next', saveNow: 'Save all', copyAll: 'Copy previous', copyRegion: 'Copy previous in region', copyForward: 'Copy region forward',
    draw: 'New shape / track', hide: 'Hide track', remove: 'Delete box', proposal: 'Proposal', unsave: 'Unsave',
    groupViewer: 'Open in Group viewer', label: 'Label', frame: 'Step frame', scene: 'Step scene', flag: 'Flagged frame', uncertain: 'Next uncertain',
    trackingToEnd: 'idtrackerai → end',
  };
  const lastTitle = lastName && lastAction.current
    ? `${ACTION_NAMES[lastName]}${lastAction.current[1].length ? ` ${lastAction.current[1].map((a) => (a === '' ? '?' : a)).join(' ')}` : ''}`
    : null;

  // keys (while shown, not in a field)
  const keys = useRef({});
  keys.current = { act, repeat, drawMode, hideSelected, saveNow, stepFrame, stepScene, stepFlag, accept, undoLast, setLabel, removeSelected, copyPrevious, copyPreviousRegion, toggleFull, full, focusRegion, focusIdx, focus, boxes, selected, nAnimals, log };
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (acceptOpenRef.current || decisionsOpenRef.current || labelCheckOpen.current || conflictVideoOpen.current || staleOpenRef.current) return;    // a dialog has the keyboard
      const t = e.target;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) {
        // a ticked checkbox or a number box (N frames, ZT…) keeps the keyboard: letters are still the tab's
        const passes = t.tagName === 'INPUT' && (['checkbox', 'radio', 'button'].includes(t.type)
          || (t.type === 'number' && /^[a-zA-Z]$/.test(e.key)));
        if (!passes) return;
        t.blur();
      }
      // the shortcuts' toggle reached with the keyboard (a click does not focus it): Enter presses it
      if (e.key === 'Enter' && t.closest?.('.bx-help-toggle')) return;
      const k = keys.current;
      if (e.ctrlKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); k.undoLast(); return; }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyS') { e.preventDefault(); k.act('saveNow', 'key'); return; }
      const label = (n) => {
        if (n >= 1 && n <= k.nAnimals) k.act('label', 'key', String(n));
        else k.log('info', `There is no fly ${n} (${k.nAnimals} flies)`);
      };
      // Ctrl+Shift+0…9: local identity 10…19
      if (e.ctrlKey && e.shiftKey && !e.metaKey && !e.altKey) {
        const d = digitOf(e);
        if (d != null) { e.preventDefault(); label(10 + d); }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Shift+1…9: local identity 1…9, Shift+0: 10
      if (e.shiftKey && digitOf(e) != null) { e.preventDefault(); const d = digitOf(e); label(d === 0 ? 10 : d); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); k.act(e.shiftKey ? 'scene' : 'frame', 'key', -1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); k.act(e.shiftKey ? 'scene' : 'frame', 'key', 1); }
      else if (e.key === 'Enter') { e.preventDefault(); k.act('accept', 'key'); }
      else if (e.key === '?') { e.preventDefault(); setShowKeys((v) => !v); }
      // ".": the last action again (as Vim)
      else if (e.key === '.') { e.preventDefault(); k.repeat('key'); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); k.act('remove', 'key'); }
      else if (e.key === 'Tab' && k.boxes.length) {
        e.preventDefault();
        const n = k.boxes.length;
        setSelected((s) => (s == null ? (e.shiftKey ? n - 1 : 0) : (s + (e.shiftKey ? n - 1 : 1)) % n));
      }
      else if (e.key === 'Escape' && k.drawMode) setDrawMode(null);
      else if (e.code === 'KeyN') k.act('draw', 'key', e.shiftKey ? 'track' : 'shape');
      else if (e.code === 'KeyH') k.act('hide', 'key');
      else if (e.key === 'Escape') { if (k.full && !document.fullscreenElement) k.toggleFull(); else setSelected(null); }
      else if (e.key === 'm' || e.key === 'M') k.toggleFull();
      // Z: zoom to the next region to look at (the first one after a frame opens), Shift+Z: the whole frame
      else if (e.code === 'KeyZ') { if (e.shiftKey) k.focusRegion(null); else k.focusRegion(k.focus?.mode === 'force' ? k.focusIdx + 1 : k.focusIdx); }
      else if (e.key === 'u' || e.key === 'U') k.act('label', 'key', '');
      // I: numbers of the tracked dots, L: limits of the box drawn / selected
      else if (e.code === 'KeyI' && !e.shiftKey) setShowIds((v) => !v);
      else if (e.code === 'KeyL' && !e.shiftKey) setShowLimits((v) => !v);
      // P: the frame before inside the region under the pointer, Shift+P: all of it
      else if (e.code === 'KeyP') k.act(e.shiftKey ? 'copyAll' : 'copyRegion', 'key');
      // C: the region under the pointer into the next N frames
      else if (e.code === 'KeyC' && !e.shiftKey) k.act('copyForward', 'key');
      // D / F: previous / next frame (with Shift: scene), as CVAT; G / Shift+G: next / previous flagged frame
      else if (e.code === 'KeyD') { e.preventDefault(); k.act(e.shiftKey ? 'scene' : 'frame', 'key', -1); }
      else if (e.code === 'KeyF') { e.preventDefault(); k.act(e.shiftKey ? 'scene' : 'frame', 'key', 1); }
      else if (e.code === 'KeyG') k.act('flag', 'key', e.shiftKey ? -1 : 1);
      // J: the next uncertain frame of the scene
      else if (e.code === 'KeyJ' && !e.shiftKey) k.act('uncertain', 'key');
      // Shift+T: idtrackerai's boxes on every frame after this one to the end of the scene (asks first)
      else if (e.code === 'KeyT' && e.shiftKey) { e.preventDefault(); k.act('trackingToEnd', 'key'); }
      else if (digitOf(e) != null) {
        // two digits typed quickly make one number (more than 9 flies)
        const key = String(digitOf(e));
        const now = Date.now();
        const d = digits.current;
        const text = k.nAnimals > 9 && now - d.t < 700 && d.text.length === 1 ? d.text + key : key;
        digits.current = { text, t: now };
        const n = parseInt(text, 10);
        if (n >= 1 && n <= k.nAnimals) k.act('label', 'key', String(n));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  // save: allow = write even when a fragment carries more than one identity (--allow-fragment-identity-conflicts),
  // allowDrop = write even when frames now in the validated tables are not written again (they are lost; save_plan)
  const integrate = useCallback(async (mode, allow = false, allowDrop = false) => {
    const range = { start_zt: zt.start, end_zt: zt.end };
    if (mode === 'save' && !(allow && allowDrop)) {
      const checks = info?.checks;
      const conflicts = !allow && checks && !checks.ok;
      let plan = null;
      let planError = null;
      if (!allowDrop) {
        try {
          log('info', 'Write validated tables: comparing the integration with the validated tables of the database…');
          plan = unwrap((await api.get('/api/annotate/save_plan', { params: range })).data);
        } catch (err) { planError = errorOf(err); }
      }
      const lost = plan?.lost;
      const parts = [];
      if (conflicts) {
        parts.push(`The last check found ${conflictsText(checks.n_fragment_conflicts)} (listed under "After the last integration"): `
          + 'the database would hold flies that change identity inside a fragment. Fix the boxes and integrate again, or write anyway.');
      }
      if (lost) parts.push(dropText(plan, zt0));
      if (!parts.length && !allow) {         // allow: asked already (the write refused for fragments), nothing new to say
        parts.push(plan ? `Write IDENTITY_VAL, ROI_0_VAL and CONCATENATION_VAL of this experiment's database from the last integration: ${writeText(plan)}. `
                          + 'The validated tables are replaced: frames outside this range are no longer in them.'
                        : 'Write IDENTITY_VAL, ROI_0_VAL and CONCATENATION_VAL of this experiment\'s database from the last integration? '
                          + 'The validated tables are replaced: frames outside the range written are no longer in them.'
                          + (planError ? `\n\n(Could not check which frames would be dropped: ${planError})` : ''));
      } else if (parts.length) parts.push(lost ? 'OK to write anyway (the frames above are dropped), Cancel to keep the tables as they are.' : 'OK to write the validated tables anyway.');
      if (parts.length && !window.confirm(parts.join('\n\n'))) return;
      allow = allow || Boolean(conflicts);
      allowDrop = allowDrop || Boolean(lost);
    }
    const experiment = currentExperiment;
    const done = () => setIntegrating((old) => {
      if (!(experiment in old)) return old;
      const { [experiment]: _, ...rest } = old;
      return rest;
    });
    api.post('/api/annotate/integrate', { experiment, mode, ...range, range: onlyAnnotated ? 'annotated' : 'tracked',
                                          allow_fragment_identity_conflicts: allow, allow_drop: allowDrop })
      .then((r) => { const job = unwrap(r.data); setIntegrating((old) => ({ ...old, [experiment]: job })); return trackJob(job); })
      .then((job) => {
        done();
        if (!job) return;
        const res = job.result;
        if (res?.stopped) log('warning', `${res.command}: stopped`);
        else if (res?.refused) {
          log('error', `${res.command}: nothing written, ${conflictsText(res.checks?.n_fragment_conflicts ?? '?')}\n${res.tail.slice(-15).join('\n')}`);
          if (window.confirm(`Nothing was written: ${conflictsText(res.checks?.n_fragment_conflicts ?? '?')} (listed under "After the last integration"). Write the validated tables anyway?`)) {
            integrate('save', true, allowDrop);
          }
        } else if (res?.tail) log(job.status === 'done' ? 'success' : 'error', `${res.command}\n${res.tail.slice(-15).join('\n')}`);
        fetchInfo();
      })
      .catch((err) => {
        done();
        // the server found frames that would be lost (the tables changed since the plan was read): ask again
        const drop = err?.response?.status === 409 ? err.response.data?.drop : null;
        if (mode === 'save' && drop?.lost) {
          if (window.confirm(`${dropText(drop, zt0)}\n\nOK to write anyway (the frames above are dropped), Cancel to keep the tables as they are.`)) {
            integrate('save', allow, true);
          }
          return;
        }
        log('error', `${mode === 'save' ? 'Write validated tables' : 'Integrate'}: ${errorOf(err)}`);
      });
  }, [zt, zt0, onlyAnnotated, trackJob, log, fetchInfo, info?.checks, currentExperiment]);

  // the search for lasting swaps (after Write validated tables, or its button): followed in the console, then the info again
  const [lastingStarting, setLastingStarting] = useState(false);
  const lastingFollowed = useRef(null);
  const lastingJob = info?.lasting_swaps?.job;
  useEffect(() => {
    if (!lastingJob || lastingFollowed.current === lastingJob.id) return;
    lastingFollowed.current = lastingJob.id;
    trackJob(lastingJob).then((job) => {
      if (job?.status === 'done' && job.result) {
        const n = job.result.n_suspects;
        log(n ? 'warning' : 'success', `${job.title}: ${n ? `${n} suspected lasting swap${n === 1 ? '' : 's'}, set ${job.result.set} in Review clips` : 'none found'}`);
      }
      fetchInfo();
    });
  }, [lastingJob, trackJob, log, fetchInfo]);
  // Drive exchange: the publisher sends the problems of its last integration to the annotators; an annotator marks
  // the publisher's rows as looked at
  const [sendingProblems, setSendingProblems] = useState(false);
  const sendProblems = useCallback(() => {
    const minimal = info?.exchange?.kind === 'minimal';
    if (!window.confirm(`Send to the annotators of ${info?.experiment} on Drive:\n${sendWhat(info).map((l) => `  • ${l}`).join('\n')}\n\n`
      + 'This replaces the list sent before. '
      + (minimal ? 'The minimal bundle is built again with the frames of these problems (± 3) and sent (only the clips that change).'
        : 'They come with the next pull of each annotator.'))) return;
    setSendingProblems(true);
    api.post('/api/exchange/send_problems', { experiment: info?.experiment })
      .then((r) => trackJob(r.data.job))
      .then(() => { log('info', `Problems of ${info?.experiment} sent to the annotators`); return fetchInfo(); })
      .catch((err) => log('error', `Send problems: ${errorOf(err)}`))
      .finally(() => setSendingProblems(false));
  }, [info, trackJob, log, fetchInfo]);
  const [seenLocal, setSeenLocal] = useState(null);
  useEffect(() => { setSeenLocal(null); }, [info?.problems_from?.sent_at, info?.problems_from?.seen]);
  const problemsSeen = info?.problems_from ? (seenLocal ?? info.problems_from.seen ?? {}) : undefined;
  const markSeen = useCallback((key, on) => {
    setSeenLocal((prev) => {
      const next = { ...(prev ?? info?.problems_from?.seen ?? {}) };
      if (on) next[key] = { at: Date.now() / 1000 }; else delete next[key];
      return next;
    });
    api.post('/api/exchange/problems_seen', { experiment: info?.experiment, key, seen: on })
      .then((r) => setSeenLocal(r.data.seen))
      .catch((err) => log('error', `Mark as looked at: ${errorOf(err)}`));
  }, [info?.experiment, info?.problems_from?.seen, log]);

  const searchLasting = useCallback(() => {
    setLastingStarting(true);
    api.post('/api/annotate/lasting_swaps', { experiment: info?.experiment })
      .catch((err) => (err.response?.status === 409 && err.response.data?.job ? null : Promise.reject(err)))
      .then(() => fetchInfo())
      .catch((err) => log('error', `Search for lasting swaps: ${errorOf(err)}`))
      .finally(() => setLastingStarting(false));
  }, [info?.experiment, fetchInfo, log]);

  // the unsure chunk boundaries are checked in the background (slow on a cold disk): ask again until they are in
  const boundariesPending = !!info && info.source && info.source.boundaries === null;
  // so are the easy scenes (minutes)
  const easyPending = !!info?.easy?.pending || (!!info && info.quiet === null);
  useEffect(() => {
    if (!active || !(boundariesPending || easyPending)) return undefined;
    const timer = setTimeout(boundariesPending ? fetchInfo : fetchEasy, 5000);
    return () => clearTimeout(timer);
  }, [active, boundariesPending, easyPending, info, fetchInfo, fetchEasy]);

  // an integration started before this page was loaded (the console follows it again)
  // only the loaded experiment's: another experiment's integration runs on its own (one per experiment)
  const infoIsCurrent = !!info && info.forExperiment === currentExperiment;
  const runningIntegration = integrating[currentExperiment] || (infoIsCurrent ? info.integrating : null) || null;
  const [endedElsewhere, setEndedElsewhere] = useState(() => new Set());   // job ids seen ended since the info
  const integrationsElsewhere = (infoIsCurrent ? info.integrating_elsewhere || [] : [])
    .filter((e) => e.experiment !== currentExperiment && !endedElsewhere.has(e.job?.id));
  // Prepare scenes: the same per experiment (this one's job grays its button, other experiments' are only named)
  const preparingHere = preparingJobs[flatName(currentExperiment)];
  const runningPrepare = preparingHere
    || (infoIsCurrent && info.preparing && !endedElsewhere.has(info.preparing.id) ? info.preparing : null) || null;
  const startedElsewhere = Object.entries(preparingJobs).filter(([name]) => name !== flatName(currentExperiment))
    .map(([experiment, job]) => ({ experiment, job }));      // from this page, after the info was read
  const preparesElsewhere = [...(infoIsCurrent ? info.preparing_elsewhere || [] : [])
    .filter((e) => flatName(e.experiment) !== flatName(currentExperiment) && !endedElsewhere.has(e.job?.id)
      && !startedElsewhere.some((o) => o.experiment === flatName(e.experiment))), ...startedElsewhere];
  const elsewhereIds = [...integrationsElsewhere, ...preparesElsewhere,
    // this experiment's Prepare started before the page was loaded (the console follows it): its end re-enables the button
    ...(!preparingHere && runningPrepare ? [{ job: runningPrepare }] : [])]
    .map((e) => e.job?.id).filter(Boolean).join(',');
  useEffect(() => {      // the note goes when those jobs end (the scenes answer is too big to ask again for that)
    if (!active || !elsewhereIds) return undefined;
    const timer = setInterval(() => {
      elsewhereIds.split(',').forEach((id) => api.get(`/api/jobs/${id}`)
        .then((r) => { if (unwrap(r.data)?.status !== 'running') setEndedElsewhere((old) => new Set(old).add(id)); })
        .catch((err) => { if (err?.response?.status === 404) setEndedElsewhere((old) => new Set(old).add(id)); }));
    }, 10000);
    return () => clearInterval(timer);
  }, [active, elsewhereIds]);
  // this experiment's Prepare scenes the console follows (started before the page was loaded) ended: its scenes
  const serverPrepareId = !preparingHere && infoIsCurrent ? info.preparing?.id || null : null;
  useEffect(() => {
    if (serverPrepareId && endedElsewhere.has(serverPrepareId)) fetchInfo();
  }, [serverPrepareId, endedElsewhere, fetchInfo]);
  const stopIntegration = useCallback(() => {
    const experiment = currentExperiment;
    if (!window.confirm(`Stop the running integration of ${experiment}? Nothing is written; run Integrate again when ready.`)) return;
    // the info is read again once the job has ended (read at once, it still says running: Stop stayed)
    const ended = async (id) => {
      for (let i = 0; id && i < 60; i++) {
        try { if (unwrap((await api.get(`/api/jobs/${id}`)).data)?.status !== 'running') return; } catch { return; }
        await new Promise((r) => setTimeout(r, 500));
      }
    };
    api.post('/api/annotate/integrate/stop', { experiment })
      .then((r) => { log('info', `Integration of ${experiment} stopped`); return ended(unwrap(r.data)?.stopped); })
      .catch((err) => log('error', `Stop integration: ${errorOf(err)}`))
      .finally(() => fetchInfo());
  }, [log, fetchInfo, currentExperiment]);

  // the annotate GUI fills the window under the toolbar; the cards come after it
  const mainHeight = full ? null : fillHeight || 640;
  const stageW = Math.max(200, Math.floor(stage.width));
  const stageH = Math.max(200, Math.floor(stage.height));
  const doneFrames = info?.annotated?.length || 0;
  const learnedAvailable = !!(split ? info?.options?.learned_split_available : info?.options?.learned_available);
  const identityOf = (label) => (frame?.concatenation && /^\d+$/.test(label) ? frame.concatenation[label] : undefined);

  const heldFrames = waitingOf(holds.current);
  // "frames a–b" of the frames waiting for one, short when they go on in later scenes
  const heldText = (h) => {
    const later = waitingOf([h]).filter((fn) => fn !== h.frame);
    if (!later.length) return '';
    const here = h.ranges.length ? later.filter((fn) => fn <= h.ranges[0][1]) : later;
    const far = h.ranges.slice(1).filter(([a, b]) => later.some((fn) => fn >= a && fn <= b && fn > h.ranges[0][1])).length;
    const n = (x) => x.toLocaleString();
    const range = here.length ? `${here.length === 1 ? `frame ${n(here[0])}` : `frames ${n(here[0])}–${n(here[here.length - 1])}`}` : '';
    return [range, far ? `${later.length - here.length} in ${far} later scene${far === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
  };

  // under the annotate GUI: the experiments without scenes, the validation queue, the pre-download
  const cards = (
    <div className="bx-cards">
      <PrepareScenes active={active} currentExperiment={currentExperiment} jobs={preparingJobs} prepared={prepared}
                     onPrepare={prepareListed} onOpenExperiment={onOpenExperiment} />
      <ValidationQueue active={active} currentExperiment={currentExperiment} refresh={prepared} onOpenExperiment={onOpenExperiment} />
      {currentExperiment && info && !info.bundle && info.source?.kind === 'scene_qc' && (
        <PreDownload pack={pack} version={packVersion} shownScenes={shownScenes} chunksize={info.chunksize}
                     currentChunk={current != null && info.chunksize ? Math.floor(current / info.chunksize) : null} log={log} />
      )}
    </div>
  );
  if (!currentExperiment) return <div className="ov"><div className="card ov-controls toolbar">Load an experiment first, or open one of the queue.</div>{cards}</div>;

  return (
    <div className={`ov${full ? ' bx-full' : ''}`} ref={setRootEl}>
      {!full && <div className="card ov-controls toolbar" ref={setToolbarEl}>
        <span className="ov-count">
          {info ? `${doneFrames.toLocaleString()} frames annotated · ${scenes.filter((s) => s.complete).length} / ${scenes.length} scenes done${scenes.some((s) => s.quiet != null && s.done < s.length) ? ` (${scenes.filter((s) => s.quiet != null && s.done < s.length).length} ≡ without you)` : ''}` : loading ? 'Reading…' : ''}
        </span>
        <span className="toolbar-sep" />
        <label className="field">
          Frame
          <input type="number" value={jump} style={{ width: 110 }} onChange={(e) => setJump(e.target.value)}
                 onKeyDown={(e) => { if (e.key === 'Enter' && jump !== '') go(Number(jump)); }} />
        </label>
        <button onClick={() => jump !== '' && go(Number(jump))} disabled={jump === ''}>Open</button>
        <button onClick={() => viewerFrame != null && go(viewerFrame)} title="Open the Group viewer's frame">Viewer frame</button>
        <span className="toolbar-sep" />
        <span className="sl-save">
          {pending > 0 ? 'Saving…' : dirty ? 'Edited (saved when you leave the frame)' : frame?.saved ? `Saved by ${frame.author} · ${fmtTime(frame.updated)}` : frame ? 'Proposal, not saved' : ''}
        </span>
        {(() => {
          // frames holding changes not written yet (labels carried into them, regions copied into them): what makes
          // the browser ask before closing / reloading, besides this frame and saves on their way
          const waiting = [...edits.current.keys()].filter((fn) => fn !== current).sort((x, y) => x - y);
          if (!waiting.length) return null;
          const copies = waiting.filter((fn) => edits.current.get(fn)?.kind === 'copy').length;
          const failed = waiting.filter((fn) => edits.current.get(fn)?.kind === 'failed').length;
          const list = waiting.slice(0, 40).map((fn) => fn.toLocaleString()).join(', ') + (waiting.length > 40 ? ', …' : '');
          return (
            <span className="bx-unsaved" title={`Not saved yet: ${list}. ${copies ? `${copies} with a region copied forward (C), ` : ''}${failed ? `${failed} changed by you, the save failed. ` : ''}${waiting.length - copies - failed} with labels carried from an earlier frame. Each is saved when you open it and leave it, or all at once with Save all (Ctrl+S)`}>
              ● {waiting.length} other frame{waiting.length === 1 ? '' : 's'} not saved
              <button onClick={() => go(waiting[0])} title={`Open frame ${waiting[0].toLocaleString()}, the first of them`}>Open first</button>
              <button onClick={() => act('saveNow', 'button')} disabled={duplicates.length > 0} title="Save them, and the frames of the scenes opened (Ctrl+S)">Save all</button>
              <button onClick={() => {
                if (!window.confirm(`Drop the changes carried / copied into ${waiting.length} frame${waiting.length === 1 ? '' : 's'} (${list})? They open again as their proposal or as saved.`)) return;
                for (const fn of waiting) edits.current.delete(fn);
                setEditsVersion((v) => v + 1);
              }} title="Forget these changes: the frames open again as they were">Drop</button>
            </span>
          );
        })()}
        <span className="spacer" />
        {info?.bundle ? (
          <span className="ov-count" title="Downloaded from the Drive exchange as a minimal bundle: only the scene frames are here. Upload your annotations from the Drive exchange tab">
            Minimal bundle: scenes, proposals and the integration are made by the publisher
          </span>
        ) : (<>
        <button onClick={prepare} disabled={!infoIsCurrent || !!runningPrepare}
                className={info && info.source?.kind !== 'scene_qc' ? 'btn-primary' : undefined}
                data-action="annotate-prepare" data-preparing={runningPrepare ? runningPrepare.id : ''}
                title="Run make-identogram and auto-annotate-qc (the first steps of the validation pipeline) in the background: they write flyhostel/validation/scene_qc.csv, the scenes listed here, which Propose needs. Can take a long time on many flies / chunks; follow it in the console. Each experiment prepares on its own: other experiments can prepare at the same time">
          {runningPrepare ? 'Preparing scenes…' : info?.source?.kind === 'scene_qc' ? 'Prepare scenes again' : 'Prepare scenes'}
        </button>
        {preparesElsewhere.length > 0 && (
          <span className="bx-elsewhere" data-preparing-elsewhere={preparesElsewhere.map((e) => e.experiment).join(',')}
                title="Each experiment prepares its scenes on its own: these go on whatever you do here">
            Also preparing: {preparesElsewhere.map((e, i) => (
              <React.Fragment key={e.experiment}>
                {i > 0 && ', '}
                <a href="#" onClick={(ev) => { ev.preventDefault(); onOpenExperiment?.(e.experiment); }}
                   title={`${e.job?.title || 'Prepare scenes'}: open ${e.experiment} in this tab`}>
                  {e.experiment}
                </a>
              </React.Fragment>
            ))}
          </span>
        )}
        <button onClick={propose} disabled={!scenes.length || info?.source?.kind !== 'scene_qc'}
                title="Run yolov7-cvat propose: YOLO detections + the identity solver of the CVAT pipeline (predict --assign, complete), swaps carried from clip to clip. Unsaved frames then open with its boxes; GPU, minutes to hours">
          {info?.proposal_run ? 'Propose again' : 'Propose (YOLO + solver)'}
        </button>
        {info?.proposal_run && (
          <span className="ov-count" title={JSON.stringify(info.proposal_run.summary?.decisions || {})}>
            {todoFlags.length} ⚑ to check · proposed {fmtTime(info.proposal_run.t)}
          </span>
        )}
        <span className="toolbar-sep" />
        <label className="field" data-annotate-option="continuity"
               title={`Tracker of the continuity proposal, which unsaved frames open with (kept in this browser). v1: flies lost are kept only at a notch. v2: every fly not detected is kept where it was last seen, flies reappearing further away are paired, fragments are followed through crossings (on validated 12X: 40 % fewer edits). The server's default is v${contDefault}`}>
          Proposal
          <select value={cont} onChange={(e) => setContChoice(Number(e.target.value))}>
            <option value={1}>Continuity v1{contDefault === 1 ? ' (default)' : ''}</option>
            <option value={2}>Continuity v2{contDefault === 2 ? ' (default)' : ''}</option>
          </select>
        </label>
        <label className="field" data-annotate-option="split"
               title={`Continuity v2 only (kept in this browser). Two touching flies are often detected as one blob: with this on (the default), the proposal cuts that blob in two boxes, one per fly, instead of one box on the blob and one where the other fly was last seen. Both boxes are marked "!" (on validated 12X: half the edits of v2). Also used by the easy scenes, Accept easy and Pre-download. The server's default is ${splitDefault ? 'on' : 'off'}`}>
          <input type="checkbox" checked={split} disabled={cont !== 2} onChange={(e) => setSplitPick(e.target.checked)} />
          Split merged flies
        </label>
        {modeNote && info && !info.bundle && (
          <span className="field bx-mode-note" data-annotate-mode-note={cont}>
            ⚠ {modeNote}
            <button onClick={() => { setContChoice(null); setSplitPick(null); }} data-action="annotate-default-proposals"
                    title={`Use the default proposals: Continuity v${contDefault}${splitDefault && contDefault === 2 ? ' with merged flies split' : ''}. Frames already saved stay as they are`}>
              Use the default
            </button>
          </span>
        )}
        <label className="field" data-annotate-option="easy"
               title={`How the easy scenes (◆) are found (kept in this browser). Rules: the continuity proposal agrees with idtrackerai everywhere and only flies at a notch are missing. Learned: a model trained on the validated experiments scores each scene (on held-out 12X: ${split ? '70 % of scenes at 99.6 % identity precision with split merged flies' : '68 % of scenes at 99 % identity precision'}). ${learnedAvailable ? '' : `No learned model ${split ? 'for split merged flies ' : ''}on this server yet (scripts/train_scene_scorer.py${split ? ' --split' : ''}). `}The server's default is ${info?.options?.easy_default || 'rules'}`}>
          Easy
          <select value={easyChoice || info?.easy?.method || info?.options?.easy_default || 'rules'} onChange={(e) => setEasyChoice(e.target.value)}>
            <option value="rules">Rules{info?.options?.easy_default === 'rules' ? ' (default)' : ''}</option>
            <option value="learned" disabled={info && !learnedAvailable}>Learned{info?.options?.easy_default === 'learned' ? ' (default)' : ''}</option>
          </select>
        </label>
        <span className="toolbar-sep" />
        <label className="field" title="ZT range integrated (hours, as integrate-human-annotations --start-zt / --end-zt). Empty: every tracked chunk (or only from the first to the last saved frame with 'Annotated only')">
          ZT
          <input type="number" placeholder="start" data-annotate-zt="start" value={zt.start} style={{ width: 64 }} onChange={(e) => setZt((z) => ({ ...z, start: e.target.value }))} />
          –
          <input type="number" placeholder="end" data-annotate-zt="end" value={zt.end} style={{ width: 64 }} onChange={(e) => setZt((z) => ({ ...z, end: e.target.value }))} />
        </label>
        <label className="field" title="Without ZT range: integrate only from the first to the last saved frame (--frames-from-annotation) instead of every tracked chunk">
          <input type="checkbox" checked={onlyAnnotated} disabled={zt.start !== '' || zt.end !== ''}
                 onChange={(e) => setOnlyAnnotated(e.target.checked)} />
          Annotated only
        </label>
        {!info?.bundle && (
          <button onClick={() => setLabelCheck({ mode: 'check' })} disabled={!doneFrames} data-action="label-check"
                  title="Look in the saved frames for flies that trade labels and for flies with two labels, which Integrate would write as they are. Nothing is changed">
            Check labels
          </button>
        )}
        {!info?.bundle && (
          <button onClick={() => setConflictVideo(true)} data-action="conflict-video"
                  title="Watch the places of this experiment that are most doubtful (possible swaps, Check labels, merged flies, uncertain proposals), worst first, in one video. It is made when you ask for it; nothing is changed">
            Video of doubtful scenes
          </button>
        )}
        {runningIntegration ? (
          <button className="btn-danger" onClick={stopIntegration}
                  title={`Kill ${runningIntegration.title || 'the running integration'} (and its worker processes), e.g. to add a missing annotation first`}>
            ■ Stop
          </button>
        ) : (
          <button onClick={() => setLabelCheck({ mode: 'integrate' })} disabled={!doneFrames} data-action="integrate"
                  title="Run integrate-human-annotations --source validator: the boxes crossed with the tracking, validated tables written as feathers in flyhostel/validation (the database is not touched). The saved labels are checked first (Check labels)">
            Integrate
          </button>
        )}
        <button onClick={() => integrate('save')} disabled={!doneFrames || !!runningIntegration}
                title="Run save-human-annotations: replace the database's _VAL tables with the last integration of the ZT range (frames outside it are dropped; asked first when frames now in the tables would be lost)">
          Write validated tables…
        </button>
        {integrationsElsewhere.length > 0 && (
          <span className="bx-elsewhere" data-integrating-elsewhere={integrationsElsewhere.map((e) => e.experiment).join(',')}
                title="Each experiment has its own integration: these go on whatever you do here">
            Also running: {integrationsElsewhere.map((e, i) => (
              <React.Fragment key={e.experiment}>
                {i > 0 && ', '}
                <a href="#" onClick={(ev) => { ev.preventDefault(); onOpenExperiment?.(e.experiment); }}
                   title={`${e.job?.title || 'Integration'}: open ${e.experiment} in this tab`}>
                  {e.experiment}
                </a>
              </React.Fragment>
            ))}
          </span>
        )}
        </>)}
      </div>}

      <div className="sl-main" ref={setMainEl} style={mainHeight ? { height: mainHeight } : undefined}>
        {!full && <section className="card sl-list">
          <header className="card-header">
            <span>Scenes to check</span>
            <span className="ov-count">{info?.source?.kind === 'scene_qc' ? 'scene_qc.csv' : info?.source?.kind === 'bundle' ? 'Drive bundle' : info && scenes.length ? 'chunk boundaries only' : ''}</span>
            <span className="ov-count" title="Chunk boundaries the integration may link wrongly (⇄ in the list)">
              {boundariesPending ? '· checking chunk boundaries…' : info?.source?.boundaries ? `· ${info.source.boundaries} ⇄` : ''}
            </span>
            {info?.easy && (
              <span className="ov-count" title={info.easy.error ? `Could not find the easy scenes: ${info.easy.error}` : EASY_TIP}>
                {info.easy.pending ? `· finding easy scenes… ${Math.round(100 * (info.easy.pending.items?.[0]?.progress || 0))}%`
                  : info.easy.error ? '· easy scenes: failed'
                  : `· ${scenes.filter((s) => s.easy != null && !s.complete).length} ◆ to do (${info.easy.method || 'rules'})`}
              </span>
            )}
            {info && info.quiet !== undefined && (
              <span className="ov-count" title={QUIET_TIP} data-quiet-count={info.quiet ? Object.keys(info.quiet).length : ''}>
                {info.quiet === null ? '· finding scenes without fragment events…' : Object.keys(info.quiet).length ? `· ${Object.keys(info.quiet).length} ≡ done without you` : ''}
              </span>
            )}
          </header>
          <SceneCoverage cov={info?.coverage} zt0={zt0} chunksize={info?.chunksize} />
          <FragmentBatches batches={info?.fragment_batches} onUndo={undoFragmentBatch} />
          <StaleBoxesLine stale={leftBehind} onOpen={() => setStaleOpen(true)} />
          {info && info.n_animals > 1 && !info.bundle && (
            <div className="ds-row">
              <label className="ds-toggle" title={SOLVER_TIP}>
                <input type="checkbox" checked={solverOn} onChange={(e) => setSolverOn(e.target.checked)} data-action="solver-toggle" /> Fragment solver
              </label>
              {solverOn && <SolverBar info={info} experiment={currentExperiment} zt={zt} onOpen={() => setDecisionsOpen(true)}
                                      onChanged={() => { forget(null); packRef.current?.markAllStale(); setReloadKey((k) => k + 1); return fetchInfo(); }} />}
            </div>
          )}
          <div className="sl-filters">
            {FILTERS.map(([k, label]) => (
              <button key={k} className={filter === k ? 'btn-primary' : undefined} onClick={() => setFilter(k)}>{label}</button>
            ))}
            <button onClick={fetchInfo} title="Read the scenes and annotated frames again">↻</button>
            {info?.easy?.scenes && !info?.bundle && (
              <button className="bx-accept-open" data-action="accept-easy-open" onClick={() => setAcceptOpen(true)}
                      disabled={!scenes.some((s) => s.easy != null && s.done < s.length) && !(info.accept_batches || []).length && !info.accepting}
                      title="Review the easy scenes not saved yet, untick any, and save their proposals in one go (undoable)">
                Accept easy…
              </button>
            )}
            <span className="sl-zt-filter" title="List only the scenes starting within this ZT interval (hours since ZT0 of the first day, with the “ZT0 at” hour; beyond 24 for the next days). Empty = no limit">
              ZT
              <input type="number" step={0.5} value={sceneZt[0]} placeholder="from" style={{ width: 62 }}
                     onChange={(e) => setSceneZt([e.target.value, sceneZt[1]])} />
              –
              <input type="number" step={0.5} value={sceneZt[1]} placeholder="to" style={{ width: 62 }}
                     onChange={(e) => setSceneZt([sceneZt[0], e.target.value])} />
              {ztFiltered && <button className="icon-btn" onClick={() => setSceneZt(['', ''])} title="No ZT limit">✕</button>}
              {ztFiltered && <span className="ov-count">{shownScenes.length} scene{shownScenes.length === 1 ? '' : 's'}</span>}
            </span>
          </div>
          {info && !info.source?.kind && (
            <div className="qc-muted qc-pad">
              {scenes.length
                ? 'Only the unsure chunk boundaries (⇄) are listed: this experiment has no flyhostel/validation/scene_qc.csv yet, so the stretches inside the chunks where identities fail are not. '
                : 'No scenes to check: this experiment has no flyhostel/validation/scene_qc.csv yet. '}
              Prepare scenes makes it as the
              validation pipeline does (make-identogram + auto-annotate-qc, vsc-scripts manual/validation/main.sh). Any frame can
              still be opened with Frame.
              <div style={{ marginTop: 8 }}>
                <button className="btn-primary" onClick={prepare} disabled={!infoIsCurrent || !!runningPrepare}>
                  {runningPrepare ? 'Preparing scenes…' : 'Prepare scenes'}
                </button>
              </div>
            </div>
          )}
          {tempScene && (
            <div className="bx-temp-scene" role="status" data-temp-scene={`${tempScene.start}-${tempScene.start + tempScene.length - 1}`}>
              <div>
                <b>Check labels scene</b>: frame{tempScene.length === 1 ? ` ${tempScene.start.toLocaleString()}` : `s ${tempScene.start.toLocaleString()}–${(tempScene.start + tempScene.length - 1).toLocaleString()}`}
                {tempScene.flies?.length ? ` · flies ${tempScene.flies.join(', ')}` : ''}
                {current != null && (current < tempScene.start || current >= tempScene.start + tempScene.length) ? ' · the frame open is outside it' : ''}
              </div>
              <div className="qc-muted">F / D step inside it, Shift+F / Shift+D go to its last / first frame. The scenes below are kept as they were.</div>
              <div className="bx-temp-actions">
                {current != null && (current < tempScene.start || current >= tempScene.start + tempScene.length)
                  && <button onClick={() => go(tempScene.frame ?? tempScene.start)}>Open it again</button>}
                <button className="btn-primary" data-action="temp-scene-back" onClick={() => setTempScene(null)}
                        title="Leave the Check labels scene: F / D walk the scenes of the list again">← Back to scenes</button>
              </div>
            </div>
          )}
          <SceneList scenes={shownScenes} currentK={currentScene?.k} onPick={pick} zt0={zt0} />
          {(info?.problems || info?.checks || info?.lasting_swaps?.validated || info?.lasting_swaps?.result || info?.label_check_from
            || (info?.exchange?.role === 'publisher' && info?.label_check_last)) && (
            <details className="bx-problems" data-panel="last-integration"
                     open={(info.problems?.frames.length ?? 0) > 0 || (!!info.checks && (!info.checks.ok || info.checks.n_missing_stretches > 0))
                           || (info.lasting_swaps?.result?.suspects?.length ?? 0) > 0 || !!info.lasting_swaps?.job || lastingStarting
                           || (info.problems_from?.n_items ?? 0) > 0 || (info.label_check_from?.entries?.length ?? 0) > 0}>
              <summary>
                {info.problems_from
                  ? <span data-problems-from={info.problems_from.sent_at}>
                      {`From the publisher${info.problems_from.publisher || info.problems_from.sent_by ? ` (${info.problems_from.sent_by || info.problems_from.publisher})` : ''}: `
                        + [info.problems_from.integration !== false ? `integration at ${fmtTime(info.problems_from.integrated_at)}` : null,
                          info.problems_from.label_checked_at ? `Check labels at ${fmtTime(info.problems_from.label_checked_at)}` : null].filter(Boolean).join(', ')
                        + `, sent ${fmtTime(info.problems_from.sent_at)}`
                        + (info.problems_from.n_items ? ` · ${Object.keys(problemsSeen || {}).length} of ${info.problems_from.n_items} looked at:` : ':')}
                    </span>
                  : info.problems || info.checks
                  ? `After the last integration (${fmtTime(Math.max(info.problems?.mtime ?? 0, info.checks?.mtime ?? 0))}):`
                  : info.exchange?.role === 'publisher' && info.label_check_last ? `Not integrated here; Check labels of ${fmtTime(info.label_check_last.checked)}:`
                  : 'Validated tables:'}
                {!info.problems_from && !info.problems && !info.checks && info.label_check_last && !info.label_check_last.database_changed
                  && <span className={info.label_check_last.n ? 'bx-check-error' : 'bx-check-ok'}> {info.label_check_last.n} finding{info.label_check_last.n === 1 ? '' : 's'} to send</span>}
                {info.problems_from && info.problems_from.n_items === 0 && <span className="bx-check-ok"> ✓ nothing left to fix</span>}
                {info.problems && (!info.problems_from || info.problems.frames.length > 0) && ` ${info.problems.frames.length} frame${info.problems.frames.length === 1 ? '' : 's'} with problems`}
                {info.checks && !info.checks.ok && <span className="bx-check-error"> · {conflictsText(info.checks.n_fragment_conflicts)}</span>}
                {info.checks && info.checks.n_missing_stretches > 0 && <span className="bx-check-warn"> · {info.checks.missing_frames.toLocaleString()} frames missing flies</span>}
                {(info.lasting_swaps?.result?.suspects?.length ?? 0) > 0
                  && <span className="bx-check-error"> · {info.lasting_swaps.result.suspects.length} suspected lasting swap{info.lasting_swaps.result.suspects.length === 1 ? '' : 's'}</span>}
                {(info.lasting_swaps?.job || lastingStarting) && <span className="bx-check-warn"> · searching for lasting swaps…</span>}
              </summary>
              {info.problems_from && (
                <div className="qc-muted bx-checks-more" data-panel="problems-from">
                  {info.problems_from.n_items
                    ? <>Found by the publisher&apos;s {[info.problems_from.integration !== false && 'integration', info.problems_from.label_checked_at && 'Check labels'].filter(Boolean).join(' and ')}
                      {' '}(a copy of the Drive exchange is not integrated or checked here). Click a row to open its frame,
                      fix the boxes, tick “looked at”, then Upload my annotations (Drive exchange tab): the publisher {info.problems_from.integration !== false ? 'integrates' : 'checks the labels'} again and sends a new list.</>
                    : <>The publisher&apos;s last {info.problems_from.integration !== false ? 'integration' : 'Check labels'} found nothing to fix.</>}
                </div>
              )}
              {info.exchange?.role === 'publisher' && (info.problems || info.checks || info.label_check_last) && (
                <div className="bx-lasting-actions" data-panel="send-problems">
                  <button onClick={sendProblems} disabled={sendingProblems || !canSend(info)} data-action="send-problems"
                          title={`Put on Drive for the annotators of this experiment (Drive exchange), replacing the list sent before:\n${sendWhat(info).join('\n')}`}>
                    {sendingProblems ? 'Sending problems…' : 'Send problems to annotators'}
                  </button>
                  <span className="qc-muted" data-problems-sent={info.problems_sent?.sent_at ?? ''}>
                    {info.problems_sent
                      ? `Sent ${fmtTime(info.problems_sent.sent_at)} (${info.problems_sent.n_items} row${info.problems_sent.n_items === 1 ? '' : 's'}: `
                        + [info.problems_sent.integration !== false ? `integration of ${fmtTime(info.problems_sent.integrated_at)}` : null,
                          info.problems_sent.label_checked_at ? `Check labels of ${fmtTime(info.problems_sent.label_checked_at)}` : null].filter(Boolean).join(', ') + ')'
                        + (info.label_check_last && !info.label_check_last.database_changed && (info.label_check_last.checked ?? 0) > (info.problems_sent.label_checked_at ?? 0) + 1 ? ': checked labels again since, not sent' : '')
                        + (info.problems_sent.integrated_at && Math.max(info.problems?.mtime ?? 0, info.checks?.mtime ?? 0) > info.problems_sent.integrated_at + 1 ? ': integrated again since, not sent' : '')
                      : 'Not sent to the annotators yet'}
                  </span>
                  <div className="qc-muted" data-send-what>Sends: {sendWhat(info).join('; ')}.</div>
                </div>
              )}
              <LabelCheckSent found={info.label_check_from} current={current} go={go} zt0={zt0} seen={problemsSeen} onSeen={markSeen} />
              <IntegrationChecks checks={info.checks} current={current} go={go} seen={problemsSeen} onSeen={markSeen} />
              <LastingSwaps state={info.lasting_swaps} current={current} go={go} zt0={zt0} onSearch={searchLasting}
                            starting={lastingStarting} onOpenReview={(set) => onOpenReview?.(set)} seen={problemsSeen} onSeen={markSeen} />
              {info.problems && <div className="ov-scroll bx-problems-list">
                <table className="pe-table ov-table pose-table sl-table">
                  <tbody>
                    {info.problems.frames.map((p) => (
                      <tr key={p.frame_number} data-problem-frame={p.frame_number}
                          className={seenClass(problemsSeen, `frame:${p.frame_number}`, p.frame_number === current)} onClick={() => go(p.frame_number)}>
                        <td className="qc-num">{p.frame_number.toLocaleString()}</td>
                        <td className="qc-muted bx-reason">{p.problems.join(', ')}</td>
                        <SeenCell seen={problemsSeen} k={`frame:${p.frame_number}`} onSeen={markSeen} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
            </details>
          )}
          <div className="qc-muted qc-pad">
            <span className="sl-dot sl-done" /> done <span className="sl-dot sl-pred" /> started <span className="sl-dot sl-sugg" /> to do
          </div>
        </section>}

        <section className="card sl-view bx-view" data-frame={current ?? undefined} data-saving={pending} data-ready={ready && imageFn === current ? 1 : 0}
                 data-updating={updating ? 1 : undefined}
                 data-image={imageFn === current && image ? (image instanceof HTMLImageElement ? "server" : "pack") : undefined}
                 data-boxes={ready ? (frame.fromPack ? 'pack' : 'server') : undefined}>
          <header className="card-header">
            {current != null ? (
              <span>
                Frame {current.toLocaleString()}
                {frame?.source && <span className={`bx-source bx-source-${frame.source}`}>{{ solver: 'solver proposal', tracking: 'idtrackerai proposal', continuity: 'continuity proposal', continuity2: 'continuity v2 proposal', saved: 'saved' }[frame.source]}{frame.source === 'continuity2' && split ? ', merged flies split' : ''}</span>}
                {isContinuity(frame?.source) && frame.anchor && (
                  <span className="ov-count" title={frame.anchor.kind === 'saved'
                    ? 'Identities followed by position from the last frame saved before this one'
                    : 'Identities followed by position from the last frame before the scene where idtrackerai identified every fly (10 frames in a row, none jumping)'}>
                    {' '}from {frame.anchor.kind === 'saved' ? 'saved' : 'idtrackerai'} frame {frame.anchor.frame_number.toLocaleString()}
                  </span>)}
                {edits.current.get(current)?.kind === 'failed'
                  && <span className="bx-source bx-source-carried" title="Your changes to this frame, its save failed: saved again when you leave the frame">your changes, not saved yet</span>}
                {edits.current.get(current) && edits.current.get(current).kind !== 'failed' && (edits.current.get(current).kind === 'copy'
                  ? <span className="bx-source bx-source-carried" title="Boxes of a region copied forward from an earlier frame (C): saved when you leave this frame">region from frame {edits.current.get(current).from}</span>
                  : !frame?.saved && <span className="bx-source bx-source-carried" title="Labels carried from an earlier frame: saved when you leave this frame">labels from frame {edits.current.get(current).from}</span>)}
                <span className="ov-count"> · chunk {frame?.chunk ?? '…'}{currentScene ? ` · ${currentScene.temp ? 'Check labels scene' : 'scene'} ${currentScene.start.toLocaleString()} (${current - currentScene.start + 1} of ${currentScene.length})` : ''}</span>
                <span className="ov-count" title="Zeitgeber time of this frame: hours since ZT0 of the first day (as the ZT range of Integrate)">
                  {' · '}{frame?.clock != null ? fmtZt(frame.clock / 3600 - zt0) : 'ZT …'}
                </span>
                <label className="field bx-zt0" title="Hour of ZT0 (lights on), on the clock of the experiment folder names (UTC). Default 12">
                  ZT0 at
                  <input type="number" min={0} max={23.99} step={0.5} value={zt0} style={{ width: 54 }}
                         onChange={(e) => setZt0(e.target.value === '' ? 12 : Number(e.target.value))} />
                  h
                </label>
              </span>
            ) : <span>No frame open</span>}
            <span className="spacer" />
            <button onClick={() => act('scene', 'button', -1)} title="Previous scene (Shift+← or Shift+D)">⏮</button>
            <button onClick={() => act('frame', 'button', -1)} title="Previous frame (← or D)">◀</button>
            <button onClick={() => act('frame', 'button', 1)} title="Next frame (→ or F)">▶</button>
            <button onClick={() => act('scene', 'button', 1)} title="Next scene (Shift+→ or Shift+F)">⏭</button>
            <button onClick={preloadScene} disabled={!currentScene}
                    className={preload?.running && preload.k === currentScene?.k ? 'btn-primary' : undefined}
                    title={preload?.running ? 'Stop preloading (the frames read so far stay)' : `Read every frame of this scene now and keep it in the browser (~120 kB a frame${currentScene ? `, ~${Math.round(currentScene.length * 0.12)} MB` : ''}), so moving anywhere in it only decodes the image`}>
              {preload?.running ? `⇩ ${preload.done}/${preload.length} ■` : scenePreloaded ? '⇩ Preloaded' : '⇩ Preload scene'}
            </button>
            <button onClick={() => act('flag', 'button', -1)} disabled={!todoFlags.length} title="Previous flagged frame not saved yet (Shift+G)">◀ ⚑</button>
            <button onClick={() => act('flag', 'button', 1)} disabled={!todoFlags.length} title="Next flagged frame not saved yet (G)">⚑ ▶</button>
            <button onClick={() => act('uncertain', 'button')} data-action="next-uncertain" className={canUncertain ? undefined : 'bx-off'}
                    title={canUncertain ? 'Open the next frame of this scene whose proposal is uncertain (J): a crossing, a fly lost or back, merged flies… Only moves: the frames passed over stay unsaved'
                      : info?.bundle ? 'Not available in a minimal bundle' : 'Needs Proposal = Continuity v2'}>
              Uncertain ▶{marks ? ` ${[...marks.keys()].filter((f) => f > current && !annotated.has(f)).length}` : ''}</button>
            <label className="field" title="A label you change is carried to the next frames of the scene, following the fly's idtrackerai fragment (until it ends or a frame you saved); those frames open with it and are saved when you leave them">
              <input type="checkbox" checked={carry} onChange={(e) => setCarry(e.target.checked)} />Carry labels
            </label>
            <label className="field"><input type="checkbox" checked={showMachine} onChange={(e) => setShowMachine(e.target.checked)} />Centroids</label>
            {full && <span className="ov-count">{pending > 0 ? 'Saving…' : dirty ? 'Edited' : frame?.saved ? 'Saved' : ''}</span>}
            <button onClick={toggleFull} className={full ? 'btn-primary' : undefined}
                    title={full ? 'Leave full screen (M or Esc)' : 'Full screen: the frame, its navigation and the labels only (M)'}>{full ? '✕ Full screen' : '⛶ Full screen'}</button>
          </header>
          <div className="card-body bx-view-body">
            {currentScene && (
              <div className="bx-strip" title="Frames of the scene: green = saved, purple = labels carried (not saved yet), yellow = flagged, orange = uncertain (J)">
                {Array.from({ length: currentScene.length }, (_, i) => {
                  const fn = currentScene.start + i;
                  return (
                    <span key={fn} className={`bx-cell${annotated.has(fn) ? ' bx-saved' : edits.current.has(fn) ? ' bx-carried' : flagged.has(fn) ? ' bx-flagged' : marks?.has(fn) ? ' bx-uncertain' : ''}${fn === current ? ' bx-current' : ''}`}
                          onClick={() => go(fn)} title={`Frame ${fn}${annotated.has(fn) ? ' (saved)' : marks?.has(fn) ? `: ${marks.get(fn).join(' · ')}` : ''}`} />
                  );
                })}
              </div>
            )}
            {labelCheck && (
              <LabelCheck experiment={currentExperiment} request={labelCheck} zt={zt} zt0={zt0} labelColor={labelColor}
                          unsaved={Boolean(dirty) || edits.current.size > 0} settle={() => queue.current}
                          onOpenFrame={(fn) => go(fn, scenes.find((x) => fn >= x.start && fn < x.start + x.length)?.k)}
                          onOpenPlace={openPlace} placeOf={placeOfFinding} onLeavePlace={() => setTempScene(null)}
                          onIntegrate={() => { setLabelCheck(null); setTempScene(null); integrate('integrate'); }}
                          onClose={() => { setLabelCheck(null); setTempScene(null); }} onOpenChange={(v) => { labelCheckOpen.current = v; }} />
            )}
            {skippedShown && holds.current.length > 0 && (
              <div className="bx-skipped" role="status" data-annotate-skipped ref={skippedEl}>
                <div className="bx-skipped-head">
                  <b>{skippedNote ? `Save all: ${skippedNote.saved.toLocaleString()} saved, ` : 'Save all: '}{heldFrames.length.toLocaleString()} wait</b>
                  <span>Two split flies may have swapped. Open the frame, fix it if needed and save it; then Save all goes on from it.</span>
                  <button type="button" className="bx-skipped-close" onMouseDown={(e) => e.preventDefault()} onClick={() => keepHolds(false)}
                          title="Dismiss the list. The frames stay unsaved: the next Save all lists them again" aria-label="Dismiss">✕</button>
                </div>
                <div className="bx-skipped-list">
                  {holds.current.map((h) => {
                    const open = !!doubts.current[h.frame] || !annotated.has(h.frame);
                    const text = heldText(h);
                    return (
                      <button type="button" key={h.frame} data-skipped-frame={h.frame} data-checked={open ? undefined : '1'} className={h.frame === current ? 'bx-skipped-on' : undefined}
                              onMouseDown={(e) => e.preventDefault()} onClick={() => { const s = scenes.find((x) => h.frame >= x.start && h.frame < x.start + x.length); go(h.frame, s?.k); }}
                              title="Open this frame">
                        <b>{h.frame.toLocaleString()}</b>
                        {open && [...new Set(h.why.flatMap((x) => x.flies))].map((f) => (
                          <span key={f} className="bx-skipped-fly" title={`Local identity ${f}`}><span className="qc-swatch" style={{ background: labelColor(String(f)) }} />{f}</span>))}
                        {open && <span className="bx-skipped-why">{h.why.map((x) => x.why).join(' · ')}</span>}
                        {open && opened.current.has(h.frame) && <span className="bx-skipped-seen">opened, not saved yet</span>}
                        {!open && <span className="bx-skipped-seen">checked</span>}
                        {text && <span className="bx-skipped-wait">{open ? `${text} wait for this one` : `Save all goes on with ${text}`}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="bx-stage" ref={setStageEl}>
            {updating && (
              <Updating key={`${current}-${reopen}`} text={!corrections.current.has(chunkOf(current)) ? 'Loading the boxes…'
                : `${sending.current.size ? 'Saving' : 'Updating the boxes after'} frame ${corrections.current.get(chunkOf(current)).toLocaleString()}${sending.current.size ? ', then the boxes after it are updated…' : ' was saved…'}`} />
            )}
            {current != null && (
              <BoxCanvas image={image} stale={stale ?? (ready ? null : current)} grey={grey} width={stageW} height={stageH} boxes={stale != null ? NO_BOXES : boxes} fragments={fragments}
                         regions={showRegions && stale == null ? regions : null} focus={focus} machine={stale != null ? null : frame?.machine} selected={selected} setSelected={setSelected}
                         onDraft={onDraft} onCommit={onCommit} newLabel={newLabel} showMachine={showMachine}
                         drawMode={drawMode} onDrawn={() => setDrawMode(null)} onPointer={(q) => { pointer.current = q; if (q) lastPointer.current = q; }} flash={flash}
                         ids={rowIds} idsWithout={idsWithout} showIds={showIds} showLimits={showLimits} outlines={outlines} />
            )}
            {current != null && (frame?.error || imageError?.fn === current) && (
              <div className="bx-failed" role="alert">
                {frame?.error ? `The boxes of frame ${current.toLocaleString()} could not be read: ${frame.error}` : imageError.text}
                <button data-action="annotate-retry" onClick={() => setReloadKey((k) => k + 1)}>Retry</button>
              </div>
            )}
            {current == null && <div className="qc-muted">Pick a scene in the list (or → to start with the first one).</div>}
            </div>
            {current != null && (
              // touch screens (CSS: pointer coarse only): the keyboard's actions next to the frame
              <div className="bx-touchbar" role="toolbar" aria-label="Frame actions">
                <button onClick={() => act('frame', 'button', -1)} title="Previous frame">◀</button>
                <button onClick={() => act('frame', 'button', 1)} title="Next frame">▶</button>
                <button onClick={() => act('uncertain', 'button')} data-action="next-uncertain-touch" className={canUncertain ? undefined : 'bx-off'}
                        title="Next uncertain frame of this scene (nothing is saved)">Uncertain ▶</button>
                <span className="bx-touchbar-labels">
                  {(info?.labels || []).map((l) => (
                    <button key={l} className={`bx-label${(selected != null ? boxes[selected]?.label === l : newLabel === l) ? ' bx-label-on' : ''}`}
                            style={{ '--bx-color': labelColor(l) }} onClick={() => act('label', 'button', l)}
                            title={`Label ${l}${selected != null ? ' on the selected box' : ' of the next box drawn'}`}>{l}</button>
                  ))}
                  <button className="bx-label" style={{ '--bx-color': labelColor('') }} onClick={() => act('label', 'button', '')} title="No label">?</button>
                </span>
                <button onClick={() => { const n = boxes.length; if (n) setSelected((x) => (x == null ? 0 : (x + 1) % n)); }}
                        disabled={!boxes.length} title="Select the next box (Tab)">Next box</button>
                <button onClick={() => act('remove', 'button')} disabled={selected == null} title="Delete the selected box (Del)">
                  <i className="fa fa-trash" /></button>
                <button onClick={() => undoLast()} title="Undo in this frame (Ctrl+Z)"><i className="fa fa-undo" /></button>
                <button className={showIds ? 'btn-primary' : undefined} onClick={() => setShowIds((v) => !v)} data-action="annotate-ids-touch"
                        title="Identities: the number of the fly each tracked dot is given (I)">ID</button>
                <button className={showLimits ? 'btn-primary' : undefined} onClick={() => setShowLimits((v) => !v)} data-action="annotate-limits-touch"
                        title="Limits: the blobs the selected box takes, red = another fly's (L)">⬚</button>
                <button className="btn-primary" onClick={() => act('accept', 'button')} disabled={!frame || !!frame.error || duplicates.length > 0}
                        title="Save this frame and go to the next one (Enter)">Save ▶</button>
              </div>
            )}
            {current != null && (
              <div className="toolbar sl-actions">
                <button className="btn-primary" onClick={() => act('accept', 'button')} disabled={!frame || !!frame.error || duplicates.length > 0}
                        title="Save this frame as shown and go to the next one (Enter)">Save &amp; next (Enter)</button>
                <button onClick={() => act('saveNow', 'button')} disabled={!frame || !!frame.error || duplicates.length > 0}
                        title="Save this frame and every frame of the scenes you opened in this session (as shown, with the labels and tracks carried into them), and stay here (Ctrl+S). Where two split flies may have swapped, that frame and the ones after it wait until you have checked it">Save all (Ctrl+S)</button>
                <button onClick={() => act('copyAll', 'button')} title="All the boxes of the frame just before this one, as you left it (Shift+P)">Copy previous (Shift+P)</button>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => act('copyRegion', 'button')}
                        title="Only inside the dashed region the pointer was last on (or, outside the regions, around the box under it): the boxes there become those of the frame before (P with the pointer there; nothing happens elsewhere)">Copy previous in region (P)</button>
                <span className="bx-forward" title="This frame's boxes inside the dashed region under the pointer (or, outside the regions, the box under it with a small margin) replace those in the same rectangle of the next N frames, up to the end of the scene (C with the pointer there; the button uses where the pointer was last on the frame). Written when each frame is left, or by Save all">
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => act('copyForward', 'button')}>Copy region forward (C)</button>
                  <input type="number" min={1} max={FORWARD_MAX} value={forwardN} style={{ width: 56 }}
                         onChange={(e) => setForwardN(Math.max(1, Math.min(FORWARD_MAX, Number(e.target.value) || 1)))} />
                  frames
                </span>
                <button onClick={() => repeat('button')} disabled={!lastName}
                        title={lastTitle ? `Do the last action again: ${lastTitle} (.)` : 'Do the last action again (.)'}>Repeat (.){lastTitle ? `: ${lastTitle}` : ''}</button>
                <button className={drawMode === 'shape' ? 'btn-primary' : undefined} onClick={() => act('draw', 'button', 'shape')}
                        title="The next drag on the image draws a box of this frame only (N; N / Esc cancels)">New shape (N)</button>
                <button className={drawMode === 'track' ? 'btn-primary' : undefined} onClick={() => act('draw', 'button', 'track')}
                        title="The next drag on the image draws a box that stays in the next frames until it is hidden (Shift+N; Shift+N / Esc cancels)">New track (Shift+N)</button>
                <button onClick={() => act('hide', 'button')} disabled={selected == null || !boxes[selected]?.track}
                        title="The selected track ends here: its box leaves this frame and the next ones (H)">Hide track (H)</button>
                <button onClick={() => act('proposal', 'button', '1')} disabled={!frame?.has_solver}
                        title="The boxes of the YOLO + solver proposal again">Solver proposal</button>
                <button onClick={() => act('proposal', 'button', 'continuity')}
                        title={cont === 2
                          ? `Continuity v2: one box per blob, identities followed by position from the last saved frame (or the last frame before the scene with every fly identified); every fly not detected kept where it was last seen, fragments followed through crossings${split ? '; a blob holding two flies cut in two boxes' : ''}`
                          : 'One box per blob, identities followed by position from the last saved frame (or the last frame before the scene with every fly identified); flies lost at a notch kept there'}>{cont === 2 ? 'Continuity v2' : 'Continuity'}</button>
                <button onClick={() => act('proposal', 'button', 'tracking')} title="One box per blob of idtrackerai, with its local identity">idtrackerai boxes</button>
                <button onClick={() => act('trackingToEnd', 'button')} data-action="annotate-tracking-to-end"
                        disabled={!currentScene || current >= currentScene.start + currentScene.length - 1 || !!applying}
                        title="idtrackerai boxes on every frame after this one, to the end of the scene, saved (frames already saved are overwritten; asks first with the counts). This frame and those before it are not changed (Shift+T)">
                  {applying ? `idtrackerai → end… ${applying.done}/${applying.total}` : 'idtrackerai → end (Shift+T)'}
                </button>
                {undoableTracking && (
                  <button onClick={() => undoTracking(undoableTracking)} data-action="annotate-tracking-undo" data-tracking-batch={undoableTracking.id}
                          title={`Take back "idtrackerai → end" of frames ${undoableTracking.first}–${undoableTracking.last} (batch ${undoableTracking.id}): each frame not saved again since goes back to what it was (Ctrl+Z when there is nothing to undo in the frame)`}>
                    ↶ Undo idtrackerai
                  </button>
                )}
                <button onClick={() => act('unsave', 'button')} disabled={!frame?.saved} title="This frame no longer counts as annotated">Unsave</button>
                {onOpenFrame && <button onClick={() => act('groupViewer', 'button')}>Open in Group viewer</button>}
              </div>
            )}
          </div>
        </section>

        <section className="card sl-side">
          <header className="card-header">
            <span>Labels</span>
            <span className="spacer" />
            <span className="ov-count">{selected != null ? 'applied to the selected box' : 'of the next box drawn'}</span>
          </header>
          <div className="bx-labels">
            {(info?.labels || []).map((l) => {
              const sel = selected != null ? boxes[selected]?.label === l : newLabel === l;
              return (
                <button key={l} className={`bx-label${sel ? ' bx-label-on' : ''}${missing.includes(l) ? ' bx-label-missing' : ''}`}
                        style={{ '--bx-color': labelColor(l) }} onClick={() => act('label', 'button', l)}
                        title={`Local identity ${l}${identityOf(l) != null ? ` (identity ${identityOf(l)} in this chunk)` : ''}${missing.includes(l) ? ': no box in this frame' : ''}`}>
                  {l}
                </button>
              );
            })}
            <button className="bx-label" style={{ '--bx-color': labelColor('') }} onClick={() => act('label', 'button', '')} title="Not assigned: ignored by the integration (U)">?</button>
            {(info?.tags || []).map((t) => (
              <button key={t} className="bx-label bx-tag" style={{ '--bx-color': TAG_COLOR }} onClick={() => act('label', 'button', t)}
                      title={{ FMB: 'Fragment must break here', 'NEW-FRAGMENT': 'This fly gets a new fragment from here to the end of the chunk', CROSSING: 'This box is a crossing' }[t]}>
                {t}
              </button>
            ))}
          </div>
          <div className="qc-pad bx-regions">
            <div className="bx-regions-head bx-overlays">
              <b>On the frame</b>
              <span className="spacer" />
              <label className="field" data-annotate-ids title="Identities (I): each tracked dot in the colour of the fly the integration gives it, with its number where no box says it: solid = a label a person gave its fragment (this frame's boxes, else the frame of the chunk saved last before / first after), outlined = idtrackerai's own local identity">
              <input type="checkbox" checked={showIds} onChange={(e) => setShowIds(e.target.checked)} />Identities (I)</label>
              <label className="field" data-annotate-limits title="Limits (L): the blobs (or YOLO's squares) the box being drawn or the selected box covers; thick = the one the integration matches it with, red = a person labelled it as another fly (the box would take that fly's fragment)">
              <input type="checkbox" checked={showLimits} onChange={(e) => setShowLimits(e.target.checked)} />Limits (L)</label>
            </div>
            <div className="bx-regions-head">
              <b>Where to look</b>
              <span className="spacer" />
              <label className="field" title="Draw the regions on the frame"><input type="checkbox" checked={showRegions} onChange={(e) => setShowRegions(e.target.checked)} />Show</label>
              <label className="field" title="Zoom to the first region when a frame opens (only when it is out of view)"><input type="checkbox" checked={zoomProblems} onChange={(e) => setZoomProblems(e.target.checked)} />Zoom</label>
            </div>
            {openRegions === 0 && <div className="qc-muted">Nothing suspicious in this frame</div>}
            {regions.map((r, k) => (
              <div key={k} className={`bx-region${r.resolved ? ' bx-region-resolved' : ''}${focus?.mode === 'force' && focusIdx === k ? ' bx-region-on' : ''}`} onClick={() => focusRegion(k)}
                   title={r.resolved ? 'No longer a problem in this frame (kept so P / C can still use it). Zoom here' : 'Zoom here (Z: next region, Shift+Z: whole frame)'}>
                <span className="bx-region-n">{k + 1}</span>{r.resolved ? 'resolved: ' : ''}{r.reasons.join(' · ')}
              </div>
            ))}
          </div>
          {!frame?.saved && frame?.uncertain?.length > 0 && (
            <div className="qc-pad bx-flags bx-why" data-annotate-why title="Why this frame's proposal is uncertain (J goes to the next such frame)">
              <b>Uncertain</b>
              {frame.uncertain.map((t, i) => <div key={i}>{t}</div>)}
            </div>
          )}
          {frame?.flags?.length > 0 && (
            <div className="qc-pad bx-flags">
              {frame.flags.map((t, i) => <div key={i}>⚑ {t}</div>)}
            </div>
          )}
          <div className="qc-pad bx-warnings">
            {duplicates.length > 0 && <div className="sl-error">Local identity {duplicates.join(', ')} on two boxes</div>}
            {frame && !frame.error && missing.length > 0 && <div className="qc-muted">No box for {missing.join(', ')}</div>}
            {unassigned > 0 && <div className="qc-muted">{unassigned} box{unassigned > 1 ? 'es' : ''} without label (ignored)</div>}
          </div>
          <div className="ov-scroll">
            <table className="pe-table ov-table pose-table sl-table">
              <thead><tr><th>Label</th><th title="Identity of that local identity in this chunk (CONCATENATION)">Id</th><th title="idtrackerai fragment of the blob in the box: frames of one fragment share its identity, so a fragment corrected once is corrected in all its frames">Frag</th><th>x</th><th>y</th><th>w×h</th><th title="The solver's note">!</th></tr></thead>
              <tbody>
                {boxes.map((b, i) => (
                  <tr key={i} className={i === selected ? 'pose-selected' : undefined} onClick={() => setSelected(i)}>
                    <td><span className="qc-swatch" style={{ background: labelColor(b.label), border: '1px solid #0006' }} />{b.track ? <span title="Track: kept in the next frames until hidden (H)">{TRACK_MARK} </span> : null}{b.label || '?'}</td>
                    <td className="qc-num qc-muted">{identityOf(b.label) ?? ''}</td>
                    <td className="qc-num">{fragments[i] ?? (fragments.shared?.has(i)
                      ? <span title="One blob holding this fly and another (a crossing): its fragment carries no label to this box">{fragments.shared.get(i)}×</span>
                      : '')}</td>
                    <td className="qc-num">{((b.x0 + b.x1) / 2).toFixed(0)}</td>
                    <td className="qc-num">{((b.y0 + b.y1) / 2).toFixed(0)}</td>
                    <td className="qc-num qc-muted">{(b.x1 - b.x0).toFixed(0)}×{(b.y1 - b.y0).toFixed(0)}</td>
                    <td title={b.note ? `${b.confidence ? `${b.confidence} confidence: ` : ''}${b.note}` : ''}>
                      {b.inherited != null ? <span className="bx-inherited" title={`Label from frame ${b.inherited}, where you gave it to this fragment`}>↳</span> : null}
                      {b.auto ? <span className="bx-auto" data-auto-kind={b.auto.kind} title={autoTip(b.auto)}>{AUTO_MARK[b.auto.kind] || '•'}</span> : null}
                      {unsure(b) ? <span className={b.confidence === 'low' ? 'sl-error' : 'bx-flag'}>!</span> : b.note ? <span className="qc-muted">i</span> : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="bx-help-toggle" data-action="annotate-shortcuts" aria-expanded={showKeys} aria-controls="bx-help"
                  onMouseDown={(e) => e.preventDefault()} onClick={() => setShowKeys((v) => !v)}
                  title={`${showKeys ? 'Hide' : 'Show'} the keyboard shortcuts (?). They are also in How to use`}>
            <span aria-hidden="true">{showKeys ? '▾' : '▸'}</span> <span className="bx-help-touch">Touch and keyboard</span><span className="bx-help-keys">Keyboard</span> shortcuts
          </button>
          {showKeys && <div id="bx-help" className="qc-muted qc-pad bx-help">
            <span className="bx-help-touch">Touch: tap a box to select it, drag it to move, drag its edges / corners to resize, drag outside the boxes to pan, two fingers to zoom; New shape then drag draws a box; the bar under the frame labels, deletes, undoes and saves. </span>
            N / Shift+N then drag: new shape (this frame) / new track (kept in the next frames until H hides it) · drag inside a box: move · drag its edges or corners: resize · drag outside the boxes: pan · 1–9 or Shift+1–9: label (Shift+0: 10, Ctrl+Shift+1…9: 11…19
            {nAnimals > 9 ? '; or two digits quickly' : ''}) · U: no label · Del: delete · Tab: next box · Enter: save &amp; next · Ctrl+S: save all ·
            ←/→ or D/F: frame · Shift+←/→ or Shift+D/F: scene · G / Shift+G: next / previous flagged frame · J: next uncertain frame of the scene (Continuity v2; saves nothing) · Shift+T: idtrackerai boxes on every frame after this one to the end of the scene, saved (asks first; Ctrl+Z / ↶ Undo idtrackerai takes it back) · P: copy the frame before inside the dashed region under the pointer · Shift+P: copy the whole frame before · C: copy the region forward N frames · .: repeat · Z / Shift+Z: zoom to the next region to look at / whole frame · I: identities of the tracked dots · L: limits of the selected box (the blobs it takes) · M: full screen · Ctrl+Z undo · wheel zoom · right/middle drag or Shift+drag: pan · double click: reset zoom · ?: hide this
          </div>}
        </section>
      </div>
      {!full && cards}
      {conflictVideo && (
        <ConflictVideo experiment={currentExperiment} zt0={zt0} unsaved={Boolean(dirty) || edits.current.size > 0} settle={() => queue.current}
                       onOpenFrame={(fn) => go(fn, scenes.find((x) => fn >= x.start && fn < x.start + x.length)?.k)}
                       onClose={() => setConflictVideo(false)} />
      )}
      {staleOpen && (
        <StaleBoxes experiment={currentExperiment} stale={leftBehind} zt0={zt0} nAnimals={nAnimals} labelColor={labelColor} checks={staleChecks}
                    unsavedIn={(a, b) => (Boolean(dirty) && current >= a && current <= b) || [...edits.current.keys()].some((fn) => fn >= a && fn <= b)}
                    settle={() => queue.current} onChanged={staleChanged} onClose={() => setStaleOpen(false)}
                    onOpenFrame={(fn) => { setStaleOpen(false); go(fn, scenes.find((x) => fn >= x.start && fn < x.start + x.length)?.k); }} />
      )}
      {decisionsOpen && (
        <DecisionsQueue experiment={currentExperiment} onClose={() => setDecisionsOpen(false)}
                        onOpenFrame={(fn) => go(fn, scenes.find((x) => fn >= x.start && fn < x.start + x.length)?.k)}
                        onChanged={() => { forget(null); packRef.current?.markAllStale(); setReloadKey((k) => k + 1); return fetchInfo(); }} />
      )}
      {acceptOpen && (
        <AcceptEasy experiment={currentExperiment} info={info} scenes={scenes} cont={cont} split={split} zt0={zt0}
                    onClose={() => setAcceptOpen(false)}
                    onOpenScene={(sc) => { setAcceptOpen(false); go(sc.start, sc.k); }}
                    onChanged={() => { forget(null); packRef.current?.markAllStale(); setReloadKey((k) => k + 1); return fetchInfo(); }} />
      )}
    </div>
  );
}
