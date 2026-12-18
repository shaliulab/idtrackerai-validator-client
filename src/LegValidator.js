// LegValidator.js  —  Leg movements tab: validation of the middle-leg movement detector.
//
// The detector (leg_movements.py of the FlyHostel analysis repository) finds repeated movements of a middle leg while the thorax
// stays in place, from the raw pose. This tab plays each event in the fly's HLS movie (the Ethograms tab's movie, so any fly can be
// shown without loading its experiment), draws what the detector saw (distance of every leg tip from its resting position, strokes,
// thorax speed) and saves a verdict per event (/api/legs/*, leg_validation.py). The queue is one fly's events or a random sample of
// every fly's (same size and seed = same queue, so a review can be continued later). The selections "counted movements" sample the
// events the classifier counts as real movements (leg_movements_per_fly.py, model/movements.csv), all, near another fly or away from
// others; for those a review also says whether the moving leg touches the other fly (keys t / g / o / x) and, separately, whether
// the other fly touches the focal fly (touched by partner, keys p / Shift+P). "body" (body_movement: still / jolt / moves_away,
// keys s / j / m) says whether the focal fly's body moves during the shaded window: a pure rejection (only the leg) or an arousal
// reaction (it jolts, or walks / flies off). The keys line under the table folds (fh-legs-keys).
//
// The leg-kick classifier's calls (model/gui_predictions.csv, /api/legs/predictions; optional): rejection (p_middle), touch
// (p_touch) and side, each with ✓ / ✗ against the saved review (the server compares: leg_validation.compare_predictions, and
// answers every save with the new marks). Blind labelling: on events without a verdict the calls stay hidden unless "show model
// before review" (fh-legs-show-pred) is ticked; so does the movements' p of those events. Selections "disagreements with the model"
// (reviewed events, the model's most confident first, filter any / rejection / touch / side: fh-legs-disagree) and "difficult for
// the model" (sampled with the seed as the other selections). "deepethogram bouts missed by the detector" (deg_missed:
// model/deg_missed_queue.csv, the whole file in its order) lists bouts that are not detector events (deg_missed: synthetic event
// id, leg both, no p, strokes or trace): the event line says why the detector missed it and names the deepethogram clip.
//
// Colours: Okabe-Ito, and every leg also has its own line type (left middle solid, right middle dashed, front dotted, hind dash-dot).

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import api, { apiUrl } from './api';
import { useFillHeight, useElementSize } from './layout';
import { clipKey, clipMessage, isNoVideo, stepPlace, upcomingOf, useClipStatus, useEventLoop } from './clipVideo';

const API = '/api/legs';
const GAP = 12;

const VERDICTS = [
  { id: 'middle', label: 'middle legs', title: 'a middle leg moves repeatedly, the other legs stay still', color: '#009E73' },
  { id: 'groom', label: 'grooming', title: 'the middle legs move as part of grooming, with the front or hind legs', color: '#CC79A7' },
  { id: 'walk', label: 'walk / turn', title: 'the fly walks or turns: not in place', color: '#56B4E9' },
  { id: 'posture', label: 'one shift', title: 'a single posture adjustment, not repeated', color: '#E69F00' },
  { id: 'pose_error', label: 'pose error', title: 'no leg movement: the keypoints jump', color: '#D55E00' },
  { id: 'other', label: 'other', title: 'something else (write it in the notes)', color: '#999999' },
  { id: 'unsure', label: 'unsure', title: 'cannot tell', color: '#F0E442' },
];
const WHICH = [
  { id: 'left', key: 'l' },
  { id: 'right', key: 'r' },
  { id: 'both', key: 'b' },
];
// does the moving leg touch the other fly, during the movement or in the second before it? (keys t / g / o / x)
const TOUCHES = [
  { id: 'yes', key: 't', label: 'touches it', title: 'the moving leg clearly lands on the other fly (stays on it, or pushes it or its leg)', color: '#E69F00' },
  { id: 'graze', key: 'g', label: 'graze / unclear', title: 'the leg barely brushes the other fly, or you cannot tell whether it touches', color: '#F0E442' },
  { id: 'no', key: 'o', label: 'does not touch', title: 'another fly is in the clip, a gap stays between the moving leg and it', color: '#56B4E9' },
  { id: 'no_partner', key: 'x', label: 'no other fly', title: 'no other fly in the clip', color: '#BBBBBB' },
];
// does the other fly touch the focal fly (any part of it, during the movement or in the second before it)? Separate from TOUCHES,
// which is what the focal fly's moving leg does: an event can be 'does not touch' and 'touched by partner'. (keys p / Shift+P)
const PARTNER = [
  { id: 'yes', key: 'p', label: 'yes', title: 'the other fly touches the focal fly (walks into it, its legs land on it...)', color: '#CC79A7' },
  { id: 'no', key: 'P', label: 'no', title: 'the other fly does not touch the focal fly', color: '#56B4E9' },
];
// does the focal fly's body move during the shaded window? (keys s / j / m; movement just before / after it goes in the notes)
const BODY = [
  { id: 'still', key: 's', label: 'still', title: 'only the leg moves: the body stays where it is', color: '#009E73' },
  { id: 'jolt', key: 'j', label: 'jolt', title: 'the body shifts or pushes, but the fly stays in place', color: '#E69F00' },
  { id: 'moves_away', key: 'm', label: 'moves away', title: 'the fly walks off, runs, flies or jumps', color: '#D55E00' },
];
const BODY_HINT = 'in the shaded window only: movement just before or after it goes in the note';
const SELECTIONS = [
  { id: 'all', label: 'all events' },
  { id: 'immobile', label: 'while immobile' },
  { id: 'alone', label: 'middle legs alone' },
  { id: 'alone_immobile', label: 'middle legs alone, while immobile' },
  { id: 'clean', label: 'clean pose' },
  { id: 'clean_alone_immobile', label: 'clean pose, middle legs alone, while immobile' },
  { id: 'model', label: 'model: review queue of the classifier (leg_movements_model.py: uncertain or contact events)' },
  { id: 'deg_missed', label: 'deepethogram bouts missed by the detector' },
  { id: 'movements', label: 'counted movements (classifier), all' },
  { id: 'movements_near', label: 'counted movements, near another fly' },
  { id: 'movements_away', label: 'counted movements, away from other flies' },
  { id: 'disagreements', label: 'disagreements with the model (reviewed, most confident first)', model: true },
  { id: 'difficult', label: 'difficult for the model (unsure calls)', model: true },
];
// which call of the model disagrees with the review (selection "disagreements")
const DISAGREE = [
  { id: 'any', label: 'any call' },
  { id: 'rejection', label: 'rejection' },
  { id: 'touch', label: 'touch' },
  { id: 'side', label: 'side' },
];
const fmtP = (p) => (p == null ? '—' : p.toFixed(2));
// leg -> colour and dash (Okabe-Ito + line types)
const LEG_STYLE = {
  mL: { color: '#0072B2', dash: null, width: 2, label: 'middle left' },
  mR: { color: '#D55E00', dash: '7 4', width: 2, label: 'middle right' },
  fL: { color: '#009E73', dash: '2 3', width: 1, label: 'front' },
  fR: { color: '#009E73', dash: '2 3', width: 1, label: null },
  rL: { color: '#CC79A7', dash: '8 3 2 3', width: 1, label: 'hind' },
  rR: { color: '#CC79A7', dash: '8 3 2 3', width: 1, label: null },
};
const AMPLITUDE = 0.08;   // stroke threshold of the detector (body lengths)
const LEAD_RATE = 2;       // playback rate of the seconds before the event with "before: fast"
const STILL_BL_S = 0.3;   // thorax speed above which strokes do not count (body lengths / s)
const LEG_NAME = { mL: 'left', mR: 'right', both: 'both' };

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const keyOf = (e) => `${e.fly}|${e.start}|${e.end}`;
// Long queues (the 15,937 difficult events of 2026-12-17: 26 s to list, 0.9 s a step with every row in the page) render only the
// rows in view of the table's scroll box, with spacers above and below: rows are one line (nowrap) of ROW_H px (tr.leg-vrow in
// index.css: the same height whatever the row holds, the verdict chip included).
const VIRTUAL_MIN = 600;
const ROW_H = 30;
const OVERSCAN = 25;
// the two middle-leg detectors (events/<fly>.csv's detector; v2 = the looser one of 2026-12-17); 'all' = no filter
const DETECTOR_FILTER = [
  { id: 'all', label: 'v1 + v2' },
  { id: 'v1', label: 'v1 only' },
  { id: 'v2', label: 'v2 only' },
];
const formatZT = (zt) => {
  const s = Math.round(zt);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};
const stored = (key, initial) => {
  try { const v = localStorage.getItem(key); return v == null ? initial : JSON.parse(v); } catch { return initial; }
};
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } };
// ── Sorting the events table ──
// A click on a column header sorts the rows by it (again: reversed, a third time or a click on '#': back to the selection's own
// order, the server's). Numbers numerically (on the raw values: '2.9 s' by 2.9, '0.82 / 19%' by 0.82, ZT by time), text
// case-insensitively in natural order (FlyHostel2 < FlyHostel10); empty values last in both directions; ties keep the selection's
// order. prev / next / next unreviewed and the advance after a verdict follow the order shown. Kept in fh-legs-sort.
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const text = (v) => (v == null || v === '' ? null : String(v));
const nearText = (e) => (e.near == null ? null : e.near ? (e.partner ? `fly ${e.partner.split('__').pop()}` : 'yes') : 'no');
// the model column, ascending: events not reviewed yet by p_middle (shown only with 'show model before review'), then reviewed ones
// with nothing compared (·), all agreeing (✓), disagreeing (✗) by how many calls disagree
const modelValue = (e, visible) => {
  if (!e.prediction || !visible) return null;
  if (!e.verdict) return e.prediction.p_middle == null ? null : e.prediction.p_middle - 2;
  const c = e.compare || {};
  if (c.disagree?.length) return c.disagree.length + 1;
  return ['rejection', 'touch', 'side'].some((k) => c[k] != null) ? 1 : 0;
};
// id -> [kind, value of an event (vis = the model's calls may show on it)]
const SORT_COLUMNS = {
  fly: ['text', (e) => text(e.fly)],
  zt: ['num', (e) => num(e.start)],
  dur: ['num', (e) => num(e.end - e.start)],
  leg: ['text', (e) => text(LEG_NAME[e.leg] || e.leg)],
  strokes: ['num', (e) => num(e.strokes)],
  amplitude: ['num', (e) => num(e.amplitude)],
  front_hind: ['num', (e) => num(e.front_strokes)],
  tip: ['num', (e) => num(e.tip_score)],
  p: ['num', (e, vis) => (vis ? num(e.p_middle) : null)],
  near: ['text', nearText],
  immobile: ['num', (e) => num(e.immobile_s)],
  verdict: ['text', (e) => text(VERDICTS.find((v) => v.id === e.verdict)?.label)],
  leg_seen: ['text', (e) => text(e.which_leg)],
  touches: ['text', (e) => text(TOUCHES.find((tc) => tc.id === e.touches)?.label)],
  partner: ['text', (e) => text(e.touched_by_partner)],
  body: ['text', (e) => text(BODY.find((b) => b.id === e.body_movement)?.label)],
  model: ['num', modelValue],
  notes: ['text', (e) => text(e.notes?.trim())],
  det: ['text', (e) => text(e.detector_version)],
};
// indices of `events` in the order shown
function sortOrder(events, sort, visible) {
  const idx = events.map((_, i) => i);
  const col = sort && SORT_COLUMNS[sort.key];
  if (!col) return idx;
  const [kind, get] = col;
  const vals = events.map((e) => get(e, visible(e)));
  const cmp = kind === 'num' ? (a, b) => a - b : (a, b) => collator.compare(a, b);
  return idx.sort((i, j) => {
    const a = vals[i], b = vals[j];
    if (a == null || b == null) return (a == null) - (b == null) || i - j;   // empty last, whatever the direction
    return sort.dir * cmp(a, b) || i - j;
  });
}

const typing = (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable;


// ── What the detector saw: leg tips' distance from rest, strokes, thorax speed ──
function LegTrace({ trace, event, playT, onSeek, showOthers }) {
  const [el, setEl] = useState(null);
  const { width, height } = useElementSize(el);
  if (!trace) return <div ref={setEl} className="leg-trace leg-empty">no trace</div>;
  const W = Math.max(200, width), H = Math.max(160, height);
  const m = { l: 44, r: 10, t: 22, b: 22 };
  const speedH = Math.round((H - m.t - m.b) * 0.18);
  const strokeH = 22;
  const mainH = H - m.t - m.b - speedH - strokeH - 16;
  const t0 = trace.t[0], t1 = trace.t[trace.t.length - 1];
  const legs = showOthers ? ['fL', 'fR', 'rL', 'rR', 'mL', 'mR'] : ['mL', 'mR'];
  const ymax = Math.max(0.2, ...legs.flatMap((leg) => trace[leg].filter((v) => v != null))) * 1.05;
  const smax = Math.max(STILL_BL_S * 2, ...trace.speed) * 1.05;
  const x = (t) => m.l + ((t - t0) / (t1 - t0 || 1)) * (W - m.l - m.r);
  const y = (v) => m.t + mainH - (v / ymax) * mainH;
  const sTop = m.t + mainH + 8 + strokeH + 8;
  const ys = (v) => sTop + speedH - (Math.min(v, smax) / smax) * speedH;
  const path = (values, yf) => {
    let d = '', pen = false;
    values.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(trace.t[i]).toFixed(1)},${yf(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const runs = (flags) => {
    const out = []; let a = null;
    flags.forEach((f, i) => {
      if (f && a == null) a = i;
      if ((!f || i === flags.length - 1) && a != null) { out.push([trace.t[a], trace.t[f ? i : i - 1]]); a = null; }
    });
    return out;
  };
  const ticks = [];
  for (let s = Math.ceil(t0 - event.start); s <= t1 - event.start; s += 1) ticks.push(s);
  const yticks = [0, AMPLITUDE, ...[0.2, 0.4, 0.6, 0.8, 1.0].filter((v) => v < ymax)];
  const seek = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const t = t0 + ((ev.clientX - r.left - m.l) / (W - m.l - m.r)) * (t1 - t0);
    if (t >= t0 && t <= t1) onSeek(t);
  };
  return (
    <div ref={setEl} className="leg-trace">
      <svg width={W} height={H} onClick={seek} style={{ cursor: 'pointer', display: 'block' }}>
        <rect x={x(event.start)} y={m.t} width={Math.max(1, x(event.end) - x(event.start))} height={H - m.t - m.b}
              fill="var(--accent-soft)" opacity={0.6} />
        {yticks.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} stroke="var(--border)"
                  strokeDasharray={v === AMPLITUDE ? '4 3' : null} />
            <text x={m.l - 4} y={y(v) + 3} fontSize={10} textAnchor="end" fill="var(--subtext)">{v.toFixed(2)}</text>
          </g>
        ))}
        <text x={W - m.r} y={y(AMPLITUDE) - 3} fontSize={10} textAnchor="end" fill="var(--subtext)">stroke threshold</text>
        <text x={4} y={12} fontSize={10} fill="var(--subtext)">leg tip from its resting position (body lengths)</text>
        {legs.map((leg) => (
          <path key={leg} d={path(trace[leg], y)} fill="none" stroke={LEG_STYLE[leg].color}
                strokeWidth={LEG_STYLE[leg].width} strokeDasharray={LEG_STYLE[leg].dash} />
        ))}
        {/* strokes of the middle legs: left row, right row */}
        {['mL', 'mR'].map((leg, k) => {
          const top = m.t + mainH + 8 + k * (strokeH / 2);
          return (
            <g key={leg}>
              <text x={m.l - 4} y={top + 8} fontSize={9} textAnchor="end" fill="var(--subtext)">{leg}</text>
              {runs(trace[`stroke_${leg}`]).map(([a, b]) => (
                <rect key={a} x={x(a)} y={top + 1} width={Math.max(2, x(b) - x(a))} height={strokeH / 2 - 2}
                      fill={LEG_STYLE[leg].color} stroke={leg === 'mR' ? 'var(--text)' : 'none'} strokeWidth={0.6}
                      strokeDasharray={leg === 'mR' ? '2 1' : null} />
              ))}
            </g>
          );
        })}
        <line x1={m.l} x2={W - m.r} y1={ys(STILL_BL_S)} y2={ys(STILL_BL_S)} stroke="var(--border-strong)" strokeDasharray="4 3" />
        <path d={path(trace.speed, ys)} fill="none" stroke="var(--text)" strokeWidth={1} />
        <text x={m.l - 4} y={sTop + 8} fontSize={9} textAnchor="end" fill="var(--subtext)">speed</text>
        <line x1={m.l} x2={W - m.r} y1={sTop + speedH} y2={sTop + speedH} stroke="var(--border-strong)" />
        {ticks.map((s) => (
          <text key={s} x={x(event.start + s)} y={H - 6} fontSize={10} textAnchor="middle" fill="var(--subtext)">
            {s > 0 ? `+${s}` : s}
          </text>
        ))}
        <text x={W - m.r} y={H - 6} fontSize={10} textAnchor="end" fill="var(--subtext)">s from the start</text>
        {playT != null && playT >= t0 && playT <= t1 && (
          <line x1={x(playT)} x2={x(playT)} y1={m.t - 6} y2={H - m.b} stroke="var(--text)" strokeWidth={1.5} />
        )}
      </svg>
    </div>
  );
}

function Legend({ showOthers }) {
  const legs = showOthers ? ['mL', 'mR', 'fL', 'rL'] : ['mL', 'mR'];
  return (
    <span className="leg-legend">
      {legs.map((leg) => (
        <span key={leg}>
          <svg width={28} height={10}><line x1={1} x2={27} y1={5} y2={5} stroke={LEG_STYLE[leg].color}
            strokeWidth={LEG_STYLE[leg].width + 0.5} strokeDasharray={LEG_STYLE[leg].dash} /></svg>
          {LEG_STYLE[leg].label}
        </span>
      ))}
      <span><svg width={18} height={10}><rect x={1} y={1} width={16} height={8} fill="var(--accent-soft)" /></svg>event</span>
    </span>
  );
}

// ── The classifier's calls on the event, ✓ / ✗ against the saved review ──
function ModelCalls({ event, info, visible, onShow }) {
  if (!info) return null;
  if (!info.available) {
    return <span className="leg-model-note">{info.error ? `model: ${info.error}` : 'model: no predictions file'}</span>;
  }
  if (!event) return null;
  const p = event.prediction;
  if (!p) return <span className="leg-model-note">{event.deg_missed ? 'model: a deepethogram bout, not scored' : 'model: no prediction for this event'}</span>;
  if (!visible) {
    return (
      <span className="leg-model-note" data-leg-model="hidden">
        model's calls hidden until the event has a verdict{' '}
        <button onClick={onShow} title="show the model's calls on events without a verdict too">show</button>
      </span>
    );
  }
  const c = event.compare || {};
  const mark = (v, kind) => {
    if (v == null) return <span className="leg-mark" title={`${kind}: not compared (no review of it)`}>·</span>;
    return v
      ? <span className="leg-mark ok" title={`${kind}: the review agrees`}>✓</span>
      : <span className="leg-mark bad" title={`${kind}: the review disagrees`}>✗</span>;
  };
  const yesNo = (v) => (v == null ? '—' : v ? 'yes' : 'no');
  return (
    <>
      <span className={`leg-call${c.rejection === false ? ' bad' : ''}`} data-leg-call="rejection"
            title={`rejection (verdict middle) when p_middle ≥ ${p.middle_threshold}`}>
        rejection <b>{yesNo(p.rejection_call)}</b> <small>p {fmtP(p.p_middle)}</small> {mark(c.rejection, 'rejection')}
      </span>
      <span className={`leg-call${c.touch === false ? ' bad' : ''}`} data-leg-call="touch"
            title={`the moving leg touches the other fly when p_touch ≥ ${p.touch_threshold} (only called for rejections); compared with touches yes / graze vs no, when the verdict is middle`}>
        touch <b>{yesNo(p.touch_call)}</b> <small>p {fmtP(p.p_touch)}</small> {mark(c.touch, 'touch')}
      </span>
      <span className={`leg-call${c.side === false ? ' bad' : ''}`} data-leg-call="side" title="side of the moving leg, against which leg">
        side <b>{p.side_call || '—'}</b> {mark(c.side, 'side')}
      </span>
      {c.in_sample && (
        <span className="leg-insample" title="the model was trained on this event (oof 0, reviewed before the predictions were written): a disagreement here means less than on an out-of-fold prediction">
          in-sample
        </span>
      )}
    </>
  );
}


export default function LegValidator({ active }) {
  const [flies, setFlies] = useState([]);
  const [info, setInfo] = useState(null);
  const [source, setSource] = useState(() => stored('fh-legs-source', 'sample'));    // 'sample' or a fly id
  const [which, setWhich] = useState(() => stored('fh-legs-which', 'alone_immobile'));
  const [sampleN, setSampleN] = useState(() => stored('fh-legs-sample', 100));
  const [seed, setSeed] = useState(() => stored('fh-legs-seed', 2026));
  const [speed, setSpeed] = useState(() => stored('fh-legs-speed', 0.5));
  const [pad, setPad] = useState(() => stored('fh-legs-pad', 2));
  const [loop, setLoop] = useState(() => stored('fh-legs-loop', true));
  // the seconds before the event (the shaded stretch of the trace): played at `speed`, fast (LEAD_RATE) or skipped
  const [lead, setLead] = useState(() => stored('fh-legs-lead', 'play'));
  const [advance, setAdvance] = useState(() => stored('fh-legs-advance', true));
  const [blind, setBlind] = useState(() => stored('fh-legs-blind', false));
  const [showOthers, setShowOthers] = useState(() => stored('fh-legs-others', true));
  const [showPred, setShowPred] = useState(() => stored('fh-legs-show-pred', false));   // the model's calls before a review
  const [disagree, setDisagree] = useState(() => stored('fh-legs-disagree', 'any'));
  const [detector, setDetector] = useState(() => stored('fh-legs-detector', 'all'));   // v1 / v2 / all (server ?detector=)
  useEffect(() => store('fh-legs-detector', detector), [detector]);
  const [sort, setSort] = useState(() => stored('fh-legs-sort', null));   // {key, dir} or null = the selection's order
  useEffect(() => store('fh-legs-sort', sort), [sort]);
  useEffect(() => store('fh-legs-show-pred', showPred), [showPred]);
  const [showKeys, setShowKeys] = useState(() => stored('fh-legs-keys', true));   // the keys line under the table
  useEffect(() => store('fh-legs-keys', showKeys), [showKeys]);
  useEffect(() => store('fh-legs-disagree', disagree), [disagree]);
  useEffect(() => store('fh-legs-source', source), [source]);
  useEffect(() => store('fh-legs-which', which), [which]);
  useEffect(() => store('fh-legs-sample', sampleN), [sampleN]);
  useEffect(() => store('fh-legs-seed', seed), [seed]);
  useEffect(() => store('fh-legs-speed', speed), [speed]);
  useEffect(() => store('fh-legs-pad', pad), [pad]);
  useEffect(() => store('fh-legs-loop', loop), [loop]);
  useEffect(() => store('fh-legs-lead', lead), [lead]);
  useEffect(() => store('fh-legs-advance', advance), [advance]);
  useEffect(() => store('fh-legs-blind', blind), [blind]);
  useEffect(() => store('fh-legs-others', showOthers), [showOthers]);

  const [events, setEvents] = useState([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [trace, setTrace] = useState(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [aspect, setAspect] = useState(16 / 9);     // of the movie (width / height), once loaded
  const [predInfo, setPredInfo] = useState(null);   // /api/legs/predictions

  const tableRef = useRef(null);

  const event = events[idx] || null;
  // the model's calls show on reviewed events; on the others only when asked (blind labelling)
  const predVisible = (e) => Boolean(e && (e.verdict || showPred));

  // order of the table (indices of events). A sort by a hidden column (blind, no predictions, one fly) falls back to the
  // selection's order. The order is made when the sort, the queue or what is shown changes, not on every review: a verdict saved
  // while sorted by verdict does not move the row away from under the reviewer (clicking the header again sorts anew).
  const shownSort = (sort && SORT_COLUMNS[sort.key]
    && !(blind && ['leg', 'strokes', 'amplitude', 'front_hind', 'tip', 'p', 'near'].includes(sort.key))
    && !(sort.key === 'fly' && source !== 'sample')
    && !(sort.key === 'model' && !predInfo?.available)) ? sort : null;
  const queueSig = useMemo(() => events.map(keyOf).join('\n'), [events]);
  const eventsRef = useRef(events);
  eventsRef.current = events;
  const sortKey = shownSort ? `${shownSort.key}:${shownSort.dir}` : '';
  const order = useMemo(
    () => sortOrder(eventsRef.current, shownSort, (e) => Boolean(e.verdict || showPred)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queueSig, sortKey, showPred],
  );
  const pos = useMemo(() => order.indexOf(idx), [order, idx]);   // place of the open event in the table

  // ── is the clip in the fly's movie (clipVideo.js): the event shown and the next ones, encoded on demand ──
  const clipRef = useRef({});
  const clipStatuses = useClipStatus(active, upcomingOf(order, events, clipRef.current, pos), pad);
  clipRef.current = clipStatuses;
  const clip = event ? clipStatuses[clipKey(event)] : null;
  const clipReady = clip?.state === 'ready';
  const clipNote = event ? clipMessage(clip) : null;
  const nNoVideo = useMemo(() => events.filter((e) => isNoVideo(clipStatuses, e)).length, [events, clipStatuses]);
  // how the open event was reached: an event without video is stepped over in that direction (dir 0: chosen in the table)
  const navRef = useRef({ dir: 1, unreviewed: true });
  const clickColumn = (key) => {
    if (key == null) { setSort(null); return; }                   // '#': the selection's order
    if (!shownSort || shownSort.key !== key) setSort({ key, dir: 1 });
    else if (shownSort.dir === 1) setSort({ key, dir: -1 });
    else setSort(null);
  };
  const sortTh = (key, label, title, attrs = {}) => {
    const on = key == null ? !shownSort : shownSort?.key === key;
    const arrow = key == null ? (on ? '' : ' ↺') : on ? (shownSort.dir > 0 ? ' ▲' : ' ▼') : '';
    return (
      <th key={key || '#'} className={`leg-sortable${on && key != null ? ' on' : ''}`} onClick={() => clickColumn(key)}
          aria-sort={on && key != null ? (shownSort.dir > 0 ? 'ascending' : 'descending') : 'none'} data-leg-sort={key || '#'}
          title={key == null
            ? (shownSort ? "Back to the selection's own order" : "The selection's own order")
            : `${title ? `${title}. ` : ''}Sort by this column (click again: reverse, a third time: the selection's order)`}
          {...attrs}>
        {label}<span className="leg-sort-arrow">{arrow}</span>
      </th>
    );
  };
  const nReviewed = useMemo(() => events.filter((e) => e.verdict).length, [events]);

  // ── flies with detector output ──
  const loadFlies = useCallback(async () => {
    try {
      const { data } = await api.get(`${API}/flies`);
      const d = unwrap(data);
      setFlies(d.flies); setInfo(d);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  }, []);
  useEffect(() => { if (active && !info) loadFlies(); }, [active, info, loadFlies]);

  // ── the queue ──
  const sortRef = useRef(null);
  sortRef.current = shownSort;
  const showPredRef = useRef(showPred);
  showPredRef.current = showPred;
  const loadEvents = useCallback(async () => {
    setLoading(true); setError(null);
    api.get(`${API}/predictions`).then(({ data }) => setPredInfo(unwrap(data))).catch(() => setPredInfo(null));
    try {
      const params = source === 'sample' ? { sample: sampleN, seed, which } : { fly: source, which };
      if (which === 'disagreements') params.disagree = disagree;
      if (detector !== 'all' && which !== 'deg_missed') params.detector = detector;
      const { data } = await api.get(`${API}/events`, { params });
      const rows = unwrap(data);
      setEvents(rows);
      // continue where the review stopped: the first event without a verdict
      // continue where the review stopped: the first event without a verdict, in the order shown
      const first = sortOrder(rows, sortRef.current, (r) => Boolean(r.verdict || showPredRef.current))
        .find((i) => !rows[i].verdict && !isNoVideo(clipRef.current, rows[i]));
      navRef.current = { dir: 1, unreviewed: true };
      setIdx(first ?? 0);
    } catch (e) {
      setEvents([]); setError(e.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  }, [source, sampleN, seed, which, disagree, detector]);
  useEffect(() => { if (active) loadEvents(); }, [active, loadEvents]);

  // ── trace of the event ──
  useEffect(() => {
    setTrace(null);
    if (!event || event.deg_missed) return undefined;   // a deepethogram bout: the detector has no trace of it
    let cancelled = false;
    api.get(`${API}/trace`, { params: { fly: event.fly, event: event.event } })
      .then(({ data }) => { if (!cancelled) setTrace(unwrap(data)); })
      .catch(() => { if (!cancelled) setTrace(null); });
    return () => { cancelled = true; };
  }, [event?.fly, event?.event]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setNotesDraft(event?.notes || ''); }, [event?.fly, event?.start]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── movie: the fly's HLS stream, looped over the event (clipVideo.useEventLoop, shared with the Ethograms tab) ──
  const { videoRef, playT, mediaError, startLoop, seekTo: seekTrace } = useEventLoop({
    active, event, pad, speed, loop, lead, leadRate: LEAD_RATE, ready: clipReady,
    version: event ? clipStatuses[clipKey(event)]?.version ?? null : null,
  });

  // an event found to have no video is stepped over, in the direction it was reached from (not when chosen in the table)
  useEffect(() => {
    if (clip?.state !== 'no_video' || !navRef.current.dir || pos < 0) return;
    const { dir, unreviewed } = navRef.current;
    const q = stepPlace(order, events, clipStatuses, pos + dir, dir, unreviewed ? (e) => !e.verdict : null);
    if (q != null) setIdx(order[q]);
  }, [clip?.state, event?.fly, event?.start]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ── saving ──
  const save = useCallback(async (e, changes) => {
    const next = { ...e, ...changes };
    setEvents((list) => list.map((x) => (keyOf(x) === keyOf(e) ? next : x)));
    try {
      const { data } = await api.post(`${API}/annotate`, {
        fly: e.fly, event: e.event, start: e.start, end: e.end, leg: e.leg,
        verdict: next.verdict, which_leg: next.which_leg, touches: next.touches,
        touched_by_partner: next.touched_by_partner, body_movement: next.body_movement, notes: next.notes,
      });
      // the model's marks against the review just saved (the server compares)
      const answer = unwrap(data);
      if (answer && 'compare' in answer) {
        setEvents((list) => list.map((x) => (keyOf(x) === keyOf(e) ? { ...x, compare: answer.compare } : x)));
      }
      if (Boolean(next.verdict) !== Boolean(e.verdict)) loadFlies();   // reviewed counts of the fly list
    } catch (err) {
      setEvents((list) => list.map((x) => (keyOf(x) === keyOf(e) ? e : x)));
      setError(`not saved: ${err.response?.data?.error || err.message}`);
    }
  }, [loadFlies]);

  // p = a place in the table (order), not an index of events
  // events known to have no video are stepped over (they stay unreviewed)
  const go = useCallback((p) => {
    if (!order.length) return;
    const target = Math.max(0, Math.min(order.length - 1, p));
    const dir = Math.sign(target - pos) || 1;
    const q = stepPlace(order, events, clipRef.current, target, dir);
    if (q == null) return;
    navRef.current = { dir, unreviewed: false };
    setIdx(order[q]);
  }, [order, events, pos]);
  const nextUnreviewed = useCallback((dir = 1) => {
    const n = order.length;
    for (let k = 1; k <= n; k++) {
      const i = order[(pos + dir * k + n * k) % n];
      if (!events[i].verdict && !isNoVideo(clipRef.current, events[i])) {
        navRef.current = { dir, unreviewed: true };
        setIdx(i);
        return;
      }
    }
  }, [events, order, pos]);

  const setVerdict = useCallback((verdict) => {
    if (!event) return;
    const same = event.verdict === verdict;
    save(event, { verdict: same ? null : verdict });
    const q = pos >= 0 ? stepPlace(order, events, clipRef.current, pos + 1, 1) : null;
    if (!same && advance && q != null) {
      navRef.current = { dir: 1, unreviewed: false };
      setTimeout(() => setIdx(order[q]), 150);
    }
  }, [event, events, save, advance, order, pos]);
  const setWhichLeg = useCallback((leg) => {
    if (event) save(event, { which_leg: event.which_leg === leg ? null : leg });
  }, [event, save]);
  const setTouches = useCallback((t) => {
    if (event) save(event, { touches: event.touches === t ? null : t });
  }, [event, save]);
  const setPartner = useCallback((t) => {
    if (event) save(event, { touched_by_partner: event.touched_by_partner === t ? null : t });
  }, [event, save]);

  const setBody = useCallback((b) => {
    if (event) save(event, { body_movement: event.body_movement === b ? null : b });
  }, [event, save]);

  // ── keyboard ──
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= VERDICTS.length) { e.preventDefault(); setVerdict(VERDICTS[n - 1].id); return; }
      const pt = PARTNER.find((x) => x.key === e.key);
      if (pt) { e.preventDefault(); setPartner(pt.id); return; }
      const w = WHICH.find((x) => x.key === e.key.toLowerCase());
      if (w) { e.preventDefault(); setWhichLeg(w.id); return; }
      const tc = TOUCHES.find((x) => x.key === e.key.toLowerCase());
      if (tc) { e.preventDefault(); setTouches(tc.id); return; }
      const bd = BODY.find((x) => x.key === e.key.toLowerCase());
      if (bd) { e.preventDefault(); setBody(bd.id); return; }
      if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault(); if (event) save(event, { verdict: null, which_leg: null, touches: null, touched_by_partner: null, body_movement: null, notes: '' }); return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(pos + 1); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(pos - 1); return; }
      if (e.key === 'n') { e.preventDefault(); nextUnreviewed(1); return; }
      if (e.key === 'N') { e.preventDefault(); nextUnreviewed(-1); return; }
      if (e.key === 'Enter') { e.preventDefault(); startLoop(); return; }
      if (e.key === ' ') {
        e.preventDefault();
        const v = videoRef.current;
        if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, event, pos, go, nextUnreviewed, setVerdict, setWhichLeg, setTouches, setPartner, setBody, save, startLoop]);

  // ── the rows in view (long queues only: VIRTUAL_MIN) ──
  const theadRef = useRef(null);
  const virtual = order.length > VIRTUAL_MIN;
  const rowH = ROW_H;
  const [box, setBox] = useState({ top: 0, height: 800 });    // the scroll box: scrollTop, clientHeight
  const boxFrame = useRef(0);
  const onTableScroll = useCallback(() => {
    if (boxFrame.current) return;
    boxFrame.current = requestAnimationFrame(() => {
      boxFrame.current = 0;
      const el = tableRef.current;
      if (el) setBox((b) => (b.top === el.scrollTop && b.height === el.clientHeight ? b : { top: el.scrollTop, height: el.clientHeight }));
    });
  }, []);
  useEffect(() => {
    const el = tableRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(onTableScroll);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onTableScroll]);
  const headH = theadRef.current?.offsetHeight || 0;
  const inView = Math.ceil(box.height / rowH) + 2 * OVERSCAN;
  // (a scroll position of a longer queue than this one: the last rows)
  const first = virtual ? Math.max(0, Math.min(Math.floor((box.top - headH) / rowH) - OVERSCAN, order.length - inView)) : 0;
  const last = virtual ? Math.min(order.length, first + inView) : order.length;

  // keep the selected row in view
  useEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    if (!virtual) { el.querySelector('tr.selected')?.scrollIntoView({ block: 'nearest' }); return; }
    if (pos < 0) return;
    const head = theadRef.current?.offsetHeight || 0;
    const y = head + pos * rowH;          // the row's top in the scroll box's content
    if (y < el.scrollTop + head) el.scrollTop = y - head;
    else if (y + rowH > el.scrollTop + el.clientHeight) el.scrollTop = y + rowH - el.clientHeight;
  }, [idx, order]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── layout ──
  const [layoutEl, setLayoutEl] = useState(null);
  const layoutH = useFillHeight(layoutEl, [active]);
  const mediaH = layoutH ? Math.max(240, Math.min(440, Math.round(layoutH * 0.45))) : 360;
  const videoW = Math.round((mediaH - 16) * aspect);

  const modelCell = (e) => {
    if (!e.prediction || !predVisible(e)) return '';
    if (!e.verdict) return <span className="leg-model-p">p {fmtP(e.prediction.p_middle)}</span>;
    const c = e.compare || {};
    const compared = ['rejection', 'touch', 'side'].filter((k) => c[k] != null);
    const insample = c.in_sample ? <span className="leg-insample" title="in-sample prediction">in</span> : null;
    if (c.disagree?.length) return <span className="leg-mark bad">✗ {c.disagree.join(', ')} {insample}</span>;
    return compared.length ? <span className="leg-mark ok">✓ {insample}</span> : <span className="leg-mark">·</span>;
  };
  const flyLabel = (f) => `${f.fly} · ${f.events} events (${f.immobile} immobile) · ${f.reviewed} reviewed${f.has_movie ? '' : ' · no movie'}`;
  const verdictButton = (v, i, e, small) => {
    const on = e.verdict === v.id;
    return (
      <button key={v.id} title={`${v.title} (${i + 1})`} data-legs-verdict={v.id} data-small={small ? '1' : undefined}
              onClick={(ev) => { ev.stopPropagation(); if (e === event) setVerdict(v.id); else save(e, { verdict: on ? null : v.id }); }}
              className="leg-verdict"
              style={{
                padding: small ? '1px 5px' : '3px 8px',
                background: on ? v.color : 'var(--btn-bg)',
                color: on ? '#000' : 'var(--text)',
                border: on ? '2px solid var(--text)' : '1px solid var(--border-strong)',
                fontWeight: on ? 'bold' : 'normal',
              }}>
        {small ? '' : <span className="leg-key">{i + 1}</span>}{v.label}
      </button>
    );
  };

  return (
    <div className="leg-layout" ref={setLayoutEl} style={{ height: layoutH ?? undefined }}>
      {/* ── Queue and playback ── */}
      <section className="card">
        <div className="card-header">
          Leg movements
          <span className="spacer" />
          <div className="readout" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
            <span title={shownSort ? 'place in the sorted table' : undefined}><b>{events.length ? pos + 1 : 0}</b> / {events.length}</span>
            <span>reviewed <b>{nReviewed}</b> / {events.length}</span>
            {nNoVideo > 0 && (
              <span data-legs-no-video={nNoVideo} title="events whose chunk is not in the fly's movie and cannot be encoded (no single-animal video, or the encoding failed): stepped over, left unreviewed">
                · <b>{nNoVideo}</b> without video (skipped)
              </span>
            )}
          </div>
        </div>
        <div className="card-body pe-controls">
          <div className="toolbar">
            <span className="pe-group">
              Events of
              <select value={source} onChange={(e) => setSource(e.target.value)} style={{ maxWidth: 520 }}>
                <option value="sample">a random sample of every fly</option>
                {flies.map((f) => <option key={f.fly} value={f.fly}>{flyLabel(f)}</option>)}
              </select>
            </span>
            {source === 'sample' && (
              <span className="pe-group">
                size <input type="number" min={1} value={sampleN} style={{ width: 70 }}
                            onChange={(e) => setSampleN(Math.max(1, Number(e.target.value) || 1))} />
                seed <input type="number" value={seed} style={{ width: 70 }} onChange={(e) => setSeed(Number(e.target.value) || 0)} />
              </span>
            )}
            <span className="pe-group">
              <select value={which} onChange={(e) => setWhich(e.target.value)} data-leg-selection>
                {SELECTIONS.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.model && predInfo && !predInfo.available}>
                    {s.label}{s.model && predInfo && !predInfo.available ? ' (no predictions file)' : ''}
                  </option>
                ))}
              </select>
              <label title="the middle-leg detector that found the event: v1, or the looser v2 of 2026-12-17 (events numbered after v1's)">
                detector
                <select value={detector} onChange={(e) => setDetector(e.target.value)} data-legs-detector
                        disabled={which === 'deg_missed'}>
                  {DETECTOR_FILTER.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
              {which === 'disagreements' && (
                <label title="which call of the model disagrees with the review">
                  disagreeing
                  <select value={disagree} onChange={(e) => setDisagree(e.target.value)} data-leg-disagree>
                    {DISAGREE.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                  </select>
                </label>
              )}
            </span>
            <span className="pe-group">
              <button disabled={pos <= 0} onClick={() => go(pos - 1)} title="previous row of the table (←)">← prev</button>
              <button disabled={pos >= events.length - 1} onClick={() => go(pos + 1)} title="next row of the table (→)">next →</button>
              <button onClick={() => nextUnreviewed(1)} title="next event without a verdict (n)">next unreviewed ⏭</button>
            </span>
          </div>
          <div className="toolbar">
            <span className="pe-group">
              speed
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                {[0.1, 0.25, 0.5, 1].map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
              ± <input type="number" min={0} max={3} step={0.5} value={pad} style={{ width: 50 }}
                       onChange={(e) => setPad(Math.max(0, Math.min(3, Number(e.target.value) || 0)))} /> s
              <label title="the seconds before the event (left of the shaded stretch): played at the speed chosen, fast, or skipped (the loop starts at the event)">
                before
                <select value={lead} onChange={(e) => setLead(e.target.value)}>
                  <option value="play">play</option>
                  <option value="fast">fast ({LEAD_RATE}×)</option>
                  <option value="skip">skip</option>
                </select>
              </label>
              <label><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> loop</label>
              <button onClick={startLoop} title="play the event again (Enter)">↻ replay</button>
            </span>
            <span className="pe-group">
              <label title="go to the next event after a verdict">
                <input type="checkbox" checked={advance} onChange={(e) => setAdvance(e.target.checked)} /> next after verdict
              </label>
              <label title="draw the front and hind legs too">
                <input type="checkbox" checked={showOthers} onChange={(e) => setShowOthers(e.target.checked)} /> other legs
              </label>
              <label title="hide what the detector found (trace, leg, strokes) to judge from the movie only">
                <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} /> hide detector's call
              </label>
              <label title="show the classifier's calls on events without a verdict too (off: they show once the event has a verdict)">
                <input type="checkbox" checked={showPred} onChange={(e) => setShowPred(e.target.checked)} data-leg-show-pred /> show model before review
              </label>
            </span>
            <span className="spacer" style={{ flex: 1 }} />
            <a href={apiUrl(`${API}/export`)} className="leg-export" title={info ? `reviews in ${info.database}` : undefined}>⤓ reviews (csv)</a>
          </div>
          {(error || loading) && <div className="pe-notice">{loading ? 'loading…' : error}</div>}
        </div>
      </section>

      {/* ── Movie | trace ── */}
      <section className="card leg-media" style={{ height: mediaH, marginTop: GAP }}>
        <div className="leg-video" style={{ width: videoW, height: mediaH - 16 }}>
          <video ref={videoRef} muted playsInline controls data-legs-video
                 onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight); }}
                 style={{ width: '100%', height: '100%', background: '#000' }} />
          {(clipNote || mediaError) && (
            <div className="leg-video-error" data-clip-state={clip?.state || 'checking'}>{clipNote || mediaError}</div>
          )}
        </div>
        <div className="leg-trace-col">
          {event && (
            <div className={`leg-event-line${event.deg_missed ? ' leg-deg' : ''}`} data-legs-event={keyOf(event)}>
              <b>{event.fly}</b> · ZT {formatZT(event.start)} · {(event.end - event.start).toFixed(1)} s
              {event.detector_version && <span data-legs-detector-version={event.detector_version}> · detector {event.detector_version}</span>}
              {event.deg_missed ? <span data-legs-deg>
                {' '}· <b>deepethogram bout missed by the detector</b>
                {!blind && <>{event.deg_reason ? `: ${event.deg_reason}` : ''} · p —
                  {event.deg_clip && <> · clip <span className="leg-deg-clip" title={event.deg_note}>{event.deg_clip}</span></>}</>}
                {event.frame_start != null && <span data-legs-deg-frames={event.frame_start}> · frames {event.frame_start}–{event.frame_end}</span>}
              </span> : <>
              {!blind && <> · {LEG_NAME[event.leg] || event.leg} · {event.strokes} strokes
                {event.alone ? ' · middle legs alone' : ` · front ${event.front_strokes}, hind ${event.hind_strokes} strokes`}</>}
              {' '}· immobile {event.immobile_s != null ? `${Math.round(event.immobile_s)} s` : '—'} before
              {!blind && predVisible(event) && event.p_middle != null && <> · classifier p = {event.p_middle.toFixed(2)}{event.movement ? ' (counted)' : ''}</>}
              {!blind && event.near != null && (event.near
                ? <> · <b>near {event.partner ? `fly ${event.partner.split('__').pop()}` : 'another fly'}</b></>
                : ' · away from other flies')}
              </>}
            </div>
          )}
          {blind ? <div className="leg-trace leg-empty">detector's call hidden</div> : event?.deg_missed ? (
            <div className="leg-trace leg-empty" data-legs-deg-note>
              no detector trace: deepethogram found this bout, the detector did not{event.deg_note ? ` (${event.deg_note})` : ''}
            </div>
          ) : (
            <>
              <Legend showOthers={showOthers} />
              {event && <LegTrace trace={trace} event={event} playT={playT} onSeek={seekTrace} showOthers={showOthers} />}
            </>
          )}
        </div>
      </section>

      {/* ── Verdict of the current event ── */}
      <section className="card" style={{ marginTop: GAP }}>
        <div className="card-body pe-controls">
          <div className="toolbar">
            <span className="pe-group">
              What is the fly doing?
              {event && VERDICTS.map((v, i) => verdictButton(v, i, event, false))}
            </span>
            <span className="pe-group">
              which leg
              {event && WHICH.map((w) => (
                <button key={w.id} onClick={() => setWhichLeg(w.id)} title={`${w.id} (${w.key})`}
                        style={{ fontWeight: event.which_leg === w.id ? 'bold' : 'normal',
                                 background: event.which_leg === w.id ? 'var(--accent-soft)' : 'var(--btn-bg)',
                                 border: event.which_leg === w.id ? '2px solid var(--accent)' : '1px solid var(--border-strong)' }}>
                  <span className="leg-key">{w.key}</span>{w.id}
                </button>
              ))}
            </span>
            <span className="pe-group">
              moving leg and the other fly
              {event && TOUCHES.map((tc) => {
                const on = event.touches === tc.id;
                return (
                  <button key={tc.id} onClick={() => setTouches(tc.id)} title={`${tc.title} (${tc.key})`}
                          style={{ fontWeight: on ? 'bold' : 'normal', background: on ? tc.color : 'var(--btn-bg)',
                                   color: on ? '#000' : 'var(--text)',
                                   border: on ? '2px solid var(--text)' : '1px solid var(--border-strong)' }}>
                    <span className="leg-key">{tc.key}</span>{tc.label}
                  </button>
                );
              })}
            </span>
            <span className="pe-group">
              touched by partner
              {event && PARTNER.map((pt) => {
                const on = event.touched_by_partner === pt.id;
                return (
                  <button key={pt.id} onClick={() => setPartner(pt.id)} title={`${pt.title} (${pt.key === 'P' ? 'Shift+P' : pt.key})`}
                          style={{ fontWeight: on ? 'bold' : 'normal', background: on ? pt.color : 'var(--btn-bg)',
                                   color: on ? '#000' : 'var(--text)',
                                   border: on ? '2px solid var(--text)' : '1px solid var(--border-strong)' }}>
                    <span className="leg-key">{pt.key === 'P' ? '⇧P' : pt.key}</span>{pt.label}
                  </button>
                );
              })}
            </span>
            <span className="pe-group" style={{ flexWrap: 'wrap' }} data-legs-body={event?.body_movement || ''}>
              <span title={`does the focal fly's body move? ${BODY_HINT}`}>body</span>
              {event && BODY.map((bd) => {
                const on = event.body_movement === bd.id;
                return (
                  <button key={bd.id} onClick={() => setBody(bd.id)} title={`${bd.title} (${bd.key})`}
                          data-action={`legs-body-${bd.id}`} aria-pressed={on}
                          style={{ fontWeight: on ? 'bold' : 'normal', background: on ? bd.color : 'var(--btn-bg)',
                                   color: on ? '#000' : 'var(--text)',
                                   border: on ? '2px solid var(--text)' : '1px solid var(--border-strong)' }}>
                    <span className="leg-key">{bd.key}</span>{bd.label}
                  </button>
                );
              })}
              <small className="leg-hint" title={BODY_HINT} data-legs-body-hint>shaded window only · just before / after → note</small>
            </span>
            <span className="pe-group" style={{ flex: 1, minWidth: 200 }}>
              notes
              <input type="text" value={notesDraft} style={{ flex: 1 }} disabled={!event}
                     onChange={(e) => setNotesDraft(e.target.value)}
                     onBlur={() => { if (event && notesDraft !== (event.notes || '')) save(event, { notes: notesDraft }); }}
                     onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            </span>
          </div>
          {predInfo && (
            <div className="toolbar leg-model" data-leg-model-row>
              <span className="pe-group" title={predInfo.available ? `${predInfo.path} (${predInfo.n} events, ${predInfo.mtime})` : predInfo.path}>
                model{predInfo.model_versions?.length ? <small> {predInfo.model_versions.join(', ')}</small> : null}
              </span>
              <span className="pe-group">
                <ModelCalls event={event} info={predInfo} visible={predVisible(event)} onShow={() => setShowPred(true)} />
              </span>
            </div>
          )}
        </div>
      </section>

      {/* ── The queue ── */}
      <section className="card pe-bouts" style={{ marginTop: GAP }}>
        <div className="scroll" ref={tableRef} onScroll={virtual ? onTableScroll : undefined}>
          <table className="pe-table" data-legs-table data-legs-rows={order.length} data-legs-virtual={virtual ? '1' : undefined}>
            <thead ref={theadRef}>
              <tr>
                {sortTh(null, '#')}
                {source === 'sample' && sortTh('fly', 'fly')}
                {sortTh('zt', 'ZT')}
                {sortTh('dur', 'dur')}
                {sortTh('det', 'det', 'the detector that found the event: v1, or the looser v2 of 2026-12-17')}
                {!blind && <>{sortTh('leg', 'leg')}{sortTh('strokes', 'strokes')}{sortTh('amplitude', 'amplitude')}
                  {sortTh('front_hind', 'front / hind', 'by the front legs\' strokes')}
                  {sortTh('tip', 'tip score / jumps', 'median score of the tip / fraction of its path in single-frame jumps; sorted by the score')}
                  {sortTh('p', 'p', 'classifier: probability of a real middle-leg movement')}
                  {sortTh('near', 'near', 'during a contact with another fly or in the 10 s after')}</>}
                {sortTh('immobile', 'immobile')}
                {sortTh('verdict', 'verdict')}
                {sortTh('leg_seen', 'leg seen')}
                {sortTh('touches', 'touches')}
                {sortTh('partner', 'touched by partner', 'the other fly touches the focal fly')}
                {sortTh('body', 'body', "the focal fly's body during the shaded window: still / jolt / moves away")}
                {predInfo?.available && sortTh('model', 'model', "the classifier's calls against the review: ✓ all agree, ✗ the calls that disagree (· nothing compared); before a review p_middle, only with 'show model before review'; sorted: unreviewed by p, then ·, ✓, ✗ (most disagreeing calls last)")}
                {sortTh('notes', 'notes')}
              </tr>
            </thead>
            <tbody>
              {first > 0 && <tr className="leg-spacer" style={{ height: first * rowH }} aria-hidden="true" />}
              {order.slice(first, last).map((i, k) => [events[i], first + k]).filter(([e]) => e).map(([e, p]) => (
                <tr key={keyOf(e)} className={`${order[p] === idx ? 'selected' : ''}${virtual ? ' leg-vrow' : ''}` || undefined}
                    data-legs-row={keyOf(e)}
                    onClick={() => { navRef.current = { dir: 0 }; setIdx(order[p]); }}>
                  <td title={isNoVideo(clipStatuses, e) ? `no video: ${clipStatuses[clipKey(e)].reason || ''}` : undefined}>
                    {order[p] + 1}{isNoVideo(clipStatuses, e) ? ' ⊘' : ''}
                  </td>
                  {source === 'sample' && <td>{e.fly}</td>}
                  <td>{formatZT(e.start)}</td>
                  <td>{(e.end - e.start).toFixed(1)} s</td>
                  <td>{e.detector_version || '—'}</td>
                  {!blind && <>
                    <td>{LEG_NAME[e.leg] || e.leg}</td>
                    <td title={e.deg_missed ? e.deg_note : undefined}>{e.deg_missed ? `DEG: ${e.deg_reason || 'missed'}` : e.strokes}</td>
                    <td>{e.amplitude?.toFixed(2)}</td>
                    <td>{e.front_strokes == null ? '—' : `${e.front_strokes} / ${e.hind_strokes}`}</td>
                    <td className={e.clean === true || e.clean === 'True' ? undefined : 'leg-unclean'}>
                      {e.tip_score != null ? `${e.tip_score.toFixed(2)} / ${Math.round(100 * e.jump_fraction)}%` : '—'}
                    </td>
                    <td>{!predVisible(e) ? '' : e.p_middle != null ? e.p_middle.toFixed(2) : '—'}</td>
                    <td>{e.near == null ? '—' : e.near ? (e.partner ? `fly ${e.partner.split('__').pop()}` : 'yes') : 'no'}</td>
                  </>}
                  <td>{e.immobile_s != null ? `${Math.round(e.immobile_s)} s` : '—'}</td>
                  <td>
                    {e.verdict
                      ? <span className="leg-chip" style={{ background: VERDICTS.find((v) => v.id === e.verdict)?.color }}>
                          {VERDICTS.find((v) => v.id === e.verdict)?.label}
                        </span>
                      : <span style={{ color: 'var(--subtext)' }}>—</span>}
                  </td>
                  <td>{e.which_leg || ''}</td>
                  <td>{TOUCHES.find((tc) => tc.id === e.touches)?.label || ''}</td>
                  <td>{e.touched_by_partner || ''}</td>
                  <td>{BODY.find((bd) => bd.id === e.body_movement)?.label || ''}</td>
                  {predInfo?.available && <td>{modelCell(e)}</td>}
                  <td style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.notes}</td>
                </tr>
              ))}
              {last < order.length && <tr className="leg-spacer" style={{ height: (order.length - last) * rowH }} aria-hidden="true" />}
            </tbody>
          </table>
        </div>
        <div className="pe-keys" data-legs-keys={showKeys ? 'shown' : 'hidden'}>
          <button className="leg-keys-toggle" onClick={() => setShowKeys((v) => !v)} data-action="legs-keys-toggle"
                  title={showKeys ? 'hide the keyboard shortcuts' : 'show the keyboard shortcuts'}>
            {showKeys ? '▾' : '▸'} keys
          </button>
          {showKeys && <>
          {' '}<b>1–7</b> verdict (same key again clears it) · <b>l</b>/<b>r</b>/<b>b</b> leg seen: left / right / both ·{' '}
          <b>t</b>/<b>g</b>/<b>o</b>/<b>x</b> the moving leg touches the other fly / grazes / does not / no other fly ·{' '}
          <b>p</b>/<b>Shift+P</b> the other fly touches the focal fly / does not ·{' '}
          <b>s</b>/<b>j</b>/<b>m</b> body (shaded window): still / jolt / moves away ·{' '}
          <b>0</b>/<b>Backspace</b> clear the review · <b>←/→</b> events · <b>n</b>/<b>Shift+n</b> next / previous unreviewed ·{' '}
          <b>Space</b> play/pause · <b>Enter</b> replay · click the trace to seek
          </>}
        </div>
      </section>
    </div>
  );
}
