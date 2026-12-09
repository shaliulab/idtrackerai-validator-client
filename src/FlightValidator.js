// FlightValidator.js  —  Flight tab: labelling flight / jump candidates, the training data of a flight detector.
//
// Built like the Leg movements tab (LegValidator.js; same layout classes .leg-*, .pe-*): the candidate finder of the analysis
// repository writes per fly candidates/<fly>.csv and traces/<fly>.feather, plus a review queue (queue.csv), in $FLIGHT_DIR. Each
// candidate plays in the fly's HLS movie (the Ethograms tab's movie: any fly, without loading its experiment), slowly (0.25× by
// default, 0.1× possible) and frame by frame (, and . step one movie frame, 47 fps), with the candidate's window shaded on the
// clip bar under the movie and on the traces (speed, wing separation, wing lateral extent, wing scores). A review (verdict,
// displaced, partner contact, notes) is saved at once to flight_annotations.db (/api/flight/*, flight_validation.py).
// Selections: the queue (queue.csv's order), a seeded random sample (with a type filter), one fly's candidates; reviewed ones first.
// The short help of the verdicts and keys is folded behind "?" (fh-flight-help).

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Hls from 'hls.js/light';
import api, { apiUrl } from './api';
import { useFillHeight, useElementSize } from './layout';
import { clipKey, clipMessage, isNoVideo, stepPlace, upcomingOf, useClipStatus } from './clipVideo';

const API = '/api/flight';
const GAP = 12;
const DEFAULT_FPS = 47;
const WING_REST = 0.3;     // wing_sep_bl of folded wings (body lengths)

// key: 1–9 in the order of v1.18.0 (stored values and keys unchanged), then letters free in the tab
export const VERDICTS = [
  { key: '1', id: 'flight', label: 'flight', help: 'takes off and flies', color: '#0072B2' },
  { key: '2', id: 'jump', label: 'jump', help: 'leaves the ground without sustained flight', color: '#56B4E9' },
  { key: '3', id: 'aborted_flight', label: 'aborted flight', help: 'starts a flight (wings open, take-off posture) but does not leave, or lands right away in place', color: '#E69F00' },
  { key: '4', id: 'wing_display', label: 'wing display', help: 'wings opened for another reason: threat, scissoring (wing cleaning: groom)', color: '#CC79A7' },
  { key: '5', id: 'walk', label: 'walk / run', help: 'fast walking or running, no take-off', color: '#009E73' },
  { key: '6', id: 'pose_error', label: 'pose error', help: 'nothing happens: pose / tracking glitch', color: '#D55E00' },
  { key: '7', id: 'other', label: 'other', help: 'something else (write it in the notes)', color: '#999999' },
  { key: '8', id: 'unsure', label: 'unsure', help: 'cannot tell', color: '#F0E442' },
  { key: '9', id: 'groom', label: 'groom', help: 'grooming: wing cleaning (legs sweep the wings), no take-off', color: '#882255' },
  { key: 't', id: 'tumbling', label: 'tumbling', help: 'the fly tumbles / rolls over or falls (loses footing), no take-off', color: '#44AA99' },
];
// does the fly end somewhere else? (d / Shift+D)
const DISPLACED = [
  { id: 'yes', key: 'd', label: 'yes', help: 'the fly ends somewhere else', color: '#56B4E9' },
  { id: 'no', key: 'D', label: 'no', help: 'the fly ends where it started', color: '#BBBBBB' },
];
// is there contact with another fly, during the candidate or the second before? (c / Shift+C / x)
const CONTACT = [
  { id: 'yes', key: 'c', label: 'yes', help: 'another fly touches it or is touched by it', color: '#CC79A7' },
  { id: 'no', key: 'C', label: 'no', help: 'another fly is in the clip, no contact', color: '#56B4E9' },
  { id: 'no_partner', key: 'x', label: 'no other fly', help: 'no other fly in the clip', color: '#BBBBBB' },
];
const SELECTIONS = [
  { id: 'queue', label: 'review queue (queue.csv)' },
  { id: 'random', label: 'random sample of every fly' },
  { id: 'fly', label: 'one fly' },
];
const SHORT_TYPE = {
  'displacement burst': 'burst',
  'flight/jump (wings open)': 'burst + wings',
  'wing opening, no displacement': 'wings only',
};
const TRACE_STYLE = {
  speed_bl_s: { color: 'var(--text)', dash: null, label: 'speed' },
  wing_sep_bl: { color: '#0072B2', dash: null, label: 'wing separation' },
  wing_lat_bl: { color: '#D55E00', dash: '6 3', label: 'wing lateral' },
  lW_score: { color: '#009E73', dash: null, label: 'left wing' },
  rW_score: { color: '#CC79A7', dash: '6 3', label: 'right wing' },
};

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const keyOf = (e) => `${e.fly}|${e.start}|${e.end}`;
const keyLabel = (k) => (k.length === 1 && k !== k.toLowerCase() ? `⇧${k.toLowerCase()}` : k);
const formatZT = (zt) => {
  const s = Math.round(zt);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};
const stored = (key, initial) => {
  try { const v = localStorage.getItem(key); return v == null ? initial : JSON.parse(v); } catch { return initial; }
};
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } };
const fmt = (v, d = 2) => (v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(d));
const typing = (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable;

// ── Sorting the table (as the Leg movements tab: a header click sorts, again reverses, a third time back to the selection's order)
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const text = (v) => (v == null || v === '' ? null : String(v));
const SORT_COLUMNS = {
  fly: ['text', (e) => text(e.fly)],
  zt: ['num', (e) => num(e.start)],
  dur: ['num', (e) => num(e.end - e.start)],
  type: ['text', (e) => text(SHORT_TYPE[e.type] || e.type)],
  speed: ['num', (e) => num(e.peak_speed_bl_s)],
  disp: ['num', (e) => num(e.net_disp_bl_2s)],
  sep: ['num', (e) => num(e.max_sep_bl)],
  lat: ['num', (e) => num(e.max_lat_bl)],
  score: ['num', (e) => num(e.wing_score)],
  verdict: ['text', (e) => text(VERDICTS.find((v) => v.id === e.verdict)?.label)],
  displaced: ['text', (e) => text(e.displaced)],
  contact: ['text', (e) => text(CONTACT.find((c) => c.id === e.partner_contact)?.label)],
  notes: ['text', (e) => text(e.notes?.trim())],
};
function sortOrder(events, sort) {
  const idx = events.map((_, i) => i);
  const col = sort && SORT_COLUMNS[sort.key];
  if (!col) return idx;
  const [kind, get] = col;
  const vals = events.map(get);
  const cmp = kind === 'num' ? (a, b) => a - b : (a, b) => collator.compare(a, b);
  return idx.sort((i, j) => {
    const a = vals[i], b = vals[j];
    if (a == null || b == null) return (a == null) - (b == null) || i - j;
    return sort.dir * cmp(a, b) || i - j;
  });
}

// ── The clip bar under the movie: the loop, the candidate shaded, the playhead; click / drag to seek ──
function ClipBar({ win, playT, onSeek, fps }) {
  const [el, setEl] = useState(null);
  const { width } = useElementSize(el);
  if (!win) return <div ref={setEl} className="fl-clipbar" />;
  const W = Math.max(100, width), H = 26;
  const t0 = win.start - (win.m0 - win.from), t1 = win.start + (win.to - win.m0);
  const x = (t) => ((t - t0) / (t1 - t0 || 1)) * W;
  const seek = (ev) => {
    if (ev.type === 'pointermove' && !ev.buttons) return;
    const r = ev.currentTarget.getBoundingClientRect();
    onSeek(t0 + ((ev.clientX - r.left) / r.width) * (t1 - t0));
  };
  const frame = playT == null ? null : Math.round((playT - win.start) * fps);
  return (
    <div ref={setEl} className="fl-clipbar" data-flight-clipbar>
      <svg width={W} height={H} onPointerDown={seek} onPointerMove={seek} style={{ display: 'block', cursor: 'pointer', touchAction: 'none' }}>
        <rect x={0} y={6} width={W} height={H - 12} fill="var(--btn-bg)" stroke="var(--border)" />
        <rect x={x(win.start)} y={2} width={Math.max(3, x(win.end) - x(win.start))} height={H - 4}
              fill="var(--accent-soft)" stroke="var(--accent)" data-flight-shade />
        {playT != null && playT >= t0 && playT <= t1 && (
          <line x1={x(playT)} x2={x(playT)} y1={0} y2={H} stroke="var(--text)" strokeWidth={2} />
        )}
      </svg>
      <span className="fl-clip-readout" data-flight-frame={frame ?? ''}>
        {playT == null ? '' : `${playT - win.start >= 0 ? '+' : ''}${(playT - win.start).toFixed(3)} s · frame ${frame >= 0 ? '+' : ''}${frame}`}
      </span>
    </div>
  );
}

// ── The traces: speed, wing separation / lateral extent, wing scores; candidate shaded, playhead, click to seek ──
function FlightTrace({ trace, event, playT, onSeek }) {
  const [el, setEl] = useState(null);
  const { width, height } = useElementSize(el);
  if (!trace) return <div ref={setEl} className="leg-trace leg-empty">no trace</div>;
  const W = Math.max(200, width), H = Math.max(180, height);
  const m = { l: 44, r: 10, t: 18, b: 22 };
  const inner = H - m.t - m.b;
  const gap = 16;
  const speedH = Math.round((inner - 2 * gap) * 0.38);
  const wingH = Math.round((inner - 2 * gap) * 0.42);
  const scoreH = inner - 2 * gap - speedH - wingH;
  const tops = { speed: m.t, wing: m.t + speedH + gap, score: m.t + speedH + wingH + 2 * gap };
  const t0 = trace.t[0], t1 = trace.t[trace.t.length - 1];
  const finite = (arr) => (arr || []).filter((v) => v != null);
  const smax = Math.max(1, ...finite(trace.speed_bl_s)) * 1.05;
  const wmax = Math.max(WING_REST * 2, ...finite(trace.wing_sep_bl), ...finite(trace.wing_lat_bl)) * 1.05;
  const x = (t) => m.l + ((t - t0) / (t1 - t0 || 1)) * (W - m.l - m.r);
  const yOf = (top, h, max) => (v) => top + h - (Math.min(v, max) / max) * h;
  const ys = yOf(tops.speed, speedH, smax), yw = yOf(tops.wing, wingH, wmax), yc = yOf(tops.score, scoreH, 1);
  const path = (values, yf) => {
    let d = '', pen = false;
    (values || []).forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(trace.t[i]).toFixed(1)},${yf(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const line = (col, yf) => (
    <path key={col} d={path(trace[col], yf)} fill="none" stroke={TRACE_STYLE[col].color}
          strokeWidth={col === 'speed_bl_s' ? 1.2 : 1.6} strokeDasharray={TRACE_STYLE[col].dash} />
  );
  const axis = (top, h, max, label, ticks) => (
    <g>
      <line x1={m.l} x2={W - m.r} y1={top + h} y2={top + h} stroke="var(--border-strong)" />
      {ticks.filter((v) => v <= max).map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={yOf(top, h, max)(v)} y2={yOf(top, h, max)(v)} stroke="var(--border)" />
          <text x={m.l - 4} y={yOf(top, h, max)(v) + 3} fontSize={9} textAnchor="end" fill="var(--subtext)">{v}</text>
        </g>
      ))}
      <text x={m.l + 4} y={top - 4} fontSize={10} fill="var(--subtext)">{label}</text>
    </g>
  );
  const nice = (max) => { const step = max > 20 ? 10 : max > 8 ? 4 : max > 4 ? 2 : 1; const out = []; for (let v = 0; v <= max; v += step) out.push(v); return out; };
  const ticks = [];
  for (let s = Math.ceil(t0 - event.start); s <= t1 - event.start; s += 1) {
    if (x(event.start + s) < W - m.r - 100) ticks.push(s);   // room for 's from the start'
  }
  const seek = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const t = t0 + ((ev.clientX - r.left - m.l) / (W - m.l - m.r)) * (t1 - t0);
    if (t >= t0 && t <= t1) onSeek(t);
  };
  return (
    <div ref={setEl} className="leg-trace" data-flight-trace>
      <svg width={W} height={H} onClick={seek} style={{ cursor: 'pointer', display: 'block' }}>
        <rect x={x(event.start)} y={m.t - 4} width={Math.max(2, x(event.end) - x(event.start))} height={inner + 4}
              fill="var(--accent-soft)" opacity={0.7} />
        {axis(tops.speed, speedH, smax, 'speed (body lengths / s)', nice(smax))}
        {line('speed_bl_s', ys)}
        {axis(tops.wing, wingH, wmax, 'wings (body lengths)', [0, 0.5, 1, 1.5, 2])}
        <line x1={m.l} x2={W - m.r} y1={yw(WING_REST)} y2={yw(WING_REST)} stroke="var(--border-strong)" strokeDasharray="3 3" />
        <text x={W - m.r} y={yw(WING_REST) - 2} fontSize={9} textAnchor="end" fill="var(--subtext)">rest</text>
        {line('wing_sep_bl', yw)}
        {line('wing_lat_bl', yw)}
        {axis(tops.score, scoreH, 1, 'wing scores', [0, 0.5, 1])}
        {line('lW_score', yc)}
        {line('rW_score', yc)}
        {ticks.map((s) => (
          <text key={s} x={x(event.start + s)} y={H - 6} fontSize={10} textAnchor="middle" fill="var(--subtext)">{s > 0 ? `+${s}` : s}</text>
        ))}
        <text x={W - m.r} y={H - 6} fontSize={10} textAnchor="end" fill="var(--subtext)">s from the start</text>
        {playT != null && playT >= t0 && playT <= t1 && (
          <line x1={x(playT)} x2={x(playT)} y1={m.t - 6} y2={H - m.b} stroke="var(--text)" strokeWidth={1.5} data-flight-playhead />
        )}
      </svg>
    </div>
  );
}

function Legend() {
  return (
    <span className="leg-legend">
      {Object.entries(TRACE_STYLE).map(([k, s]) => (
        <span key={k}>
          <svg width={26} height={10}><line x1={1} x2={25} y1={5} y2={5} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash} /></svg>
          {s.label}
        </span>
      ))}
      <span><svg width={18} height={10}><rect x={1} y={1} width={16} height={8} fill="var(--accent-soft)" /></svg>candidate</span>
    </span>
  );
}


export default function FlightValidator({ active }) {
  const [info, setInfo] = useState(null);           // /api/flight/flies
  const [selection, setSelection] = useState(() => stored('fh-flight-selection', 'queue'));
  const [fly, setFly] = useState(() => stored('fh-flight-fly', ''));
  const [kind, setKind] = useState(() => stored('fh-flight-type', 'all'));
  const [sampleN, setSampleN] = useState(() => stored('fh-flight-sample', 100));
  const [seed, setSeed] = useState(() => stored('fh-flight-seed', 2026));
  const [speed, setSpeed] = useState(() => stored('fh-flight-speed', 0.25));
  const [pad, setPad] = useState(() => stored('fh-flight-pad', 1.5));
  const [loop, setLoop] = useState(() => stored('fh-flight-loop', true));
  // after a review: stay, go on once the verdict is given, or once verdict, displaced and partner contact are all given
  const [advance, setAdvance] = useState(() => stored('fh-flight-advance', 'complete'));
  const [help, setHelp] = useState(() => stored('fh-flight-help', false));
  const [sort, setSort] = useState(() => stored('fh-flight-sort', null));
  useEffect(() => store('fh-flight-selection', selection), [selection]);
  useEffect(() => store('fh-flight-fly', fly), [fly]);
  useEffect(() => store('fh-flight-type', kind), [kind]);
  useEffect(() => store('fh-flight-sample', sampleN), [sampleN]);
  useEffect(() => store('fh-flight-seed', seed), [seed]);
  useEffect(() => store('fh-flight-speed', speed), [speed]);
  useEffect(() => store('fh-flight-pad', pad), [pad]);
  useEffect(() => store('fh-flight-loop', loop), [loop]);
  useEffect(() => store('fh-flight-advance', advance), [advance]);
  useEffect(() => store('fh-flight-help', help), [help]);
  useEffect(() => store('fh-flight-sort', sort), [sort]);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const [events, setEvents] = useState([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [mediaError, setMediaError] = useState(null);
  const [trace, setTrace] = useState(null);
  const [playT, setPlayT] = useState(null);
  const [win, setWin] = useState(null);             // the loop of the open candidate (windowRef, for the clip bar)
  const [fps, setFps] = useState(DEFAULT_FPS);
  const [notesDraft, setNotesDraft] = useState('');
  const [aspect, setAspect] = useState(1);

  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const hlsFlyRef = useRef(null);
  const hlsVersionRef = useRef(null);
  const windowRef = useRef(null);                   // {fly, m0, start, end, from, to}: movie seconds of the loop
  const tableRef = useRef(null);
  const fpsRef = useRef(fps);
  fpsRef.current = fps;

  const event = events[idx] || null;
  const shownSort = sort && SORT_COLUMNS[sort.key] && !(sort.key === 'fly' && selection === 'fly') ? sort : null;
  const queueSig = useMemo(() => events.map(keyOf).join('\n'), [events]);
  const eventsRef = useRef(events);
  eventsRef.current = events;
  const sortKey = shownSort ? `${shownSort.key}:${shownSort.dir}` : '';
  // made when the queue or the sort changes, not on each review (a row does not move away under the reviewer)
  const order = useMemo(() => sortOrder(eventsRef.current, shownSort), [queueSig, sortKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pos = useMemo(() => order.indexOf(idx), [order, idx]);

  // ── is the clip in the fly's movie (clipVideo.js): the candidate shown and the next ones, encoded on demand ──
  const clipRef = useRef({});
  const clipStatuses = useClipStatus(active, upcomingOf(order, events, clipRef.current, pos), pad);
  clipRef.current = clipStatuses;
  const clip = event ? clipStatuses[clipKey(event)] : null;
  const clipReady = clip?.state === 'ready';
  const clipNote = event ? clipMessage(clip) : null;
  const nNoVideo = useMemo(() => events.filter((e) => isNoVideo(clipStatuses, e)).length, [events, clipStatuses]);
  // how the open candidate was reached: one without video is stepped over in that direction (dir 0: chosen in the table)
  const navRef = useRef({ dir: 1, unreviewed: true });
  const nReviewed = useMemo(() => events.filter((e) => e.verdict).length, [events]);
  const clickColumn = (key) => {
    if (key == null) { setSort(null); return; }
    if (!shownSort || shownSort.key !== key) setSort({ key, dir: 1 });
    else if (shownSort.dir === 1) setSort({ key, dir: -1 });
    else setSort(null);
  };
  const sortTh = (key, label, title) => {
    const on = key == null ? !shownSort : shownSort?.key === key;
    const arrow = key == null ? (on ? '' : ' ↺') : on ? (shownSort.dir > 0 ? ' ▲' : ' ▼') : '';
    return (
      <th key={key || '#'} className={`leg-sortable${on && key != null ? ' on' : ''}`} onClick={() => clickColumn(key)}
          title={key == null ? "The selection's own order" : `${title ? `${title}. ` : ''}Sort by this column (again: reverse, a third time: the selection's order)`}>
        {label}<span className="leg-sort-arrow">{arrow}</span>
      </th>
    );
  };

  // ── flies, types ──
  const loadInfo = useCallback(async () => {
    try {
      const { data } = await api.get(`${API}/flies`);
      setInfo(unwrap(data));
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  }, []);
  useEffect(() => { if (active && !info) loadInfo(); }, [active, info, loadInfo]);
  // one fly: the first fly when none chosen yet
  useEffect(() => {
    if (selection === 'fly' && info?.flies?.length && !info.flies.some((f) => f.fly === fly)) setFly(info.flies[0].fly);
  }, [selection, info, fly]);

  // ── the queue ──
  const sortRef = useRef(null);
  sortRef.current = shownSort;
  const loadEvents = useCallback(async () => {
    if (selection === 'fly' && !fly) return;
    setLoading(true); setError(null);
    try {
      const params = { selection, type: kind };
      if (selection === 'random') Object.assign(params, { sample: sampleN, seed });
      if (selection === 'fly') params.fly = fly;
      const { data } = await api.get(`${API}/events`, { params });
      const rows = unwrap(data);
      setEvents(rows);
      // continue where the review stopped: the first candidate without a verdict, in the order shown
      const first = sortOrder(rows, sortRef.current).find((i) => !rows[i].verdict && !isNoVideo(clipRef.current, rows[i]));
      navRef.current = { dir: 1, unreviewed: true };
      setIdx(first ?? 0);
    } catch (e) {
      setEvents([]); setError(e.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  }, [selection, fly, kind, sampleN, seed]);
  useEffect(() => { if (active) loadEvents(); }, [active, loadEvents]);

  // ── trace ──
  useEffect(() => {
    setTrace(null);
    if (!event) return undefined;
    let cancelled = false;
    api.get(`${API}/trace`, { params: { fly: event.fly, event: event.event } })
      .then(({ data }) => { if (!cancelled) setTrace(unwrap(data)); })
      .catch(() => { if (!cancelled) setTrace(null); });
    return () => { cancelled = true; };
  }, [event?.fly, event?.event]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setNotesDraft(event?.notes || ''); }, [event?.fly, event?.start]);   // eslint-disable-line react-hooks/exhaustive-deps

  // the movie's frame rate (the recording's: frame stepping)
  useEffect(() => {
    if (!event?.fly) return undefined;
    let cancelled = false;
    api.get(`/api/ethogram/${event.fly}/properties`)
      .then(({ data }) => { const f = unwrap(data).framerate; if (!cancelled && f > 0) setFps(f); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [event?.fly]);

  // ── movie: the fly's HLS stream at the candidate ──
  const startLoop = useCallback(() => {
    const video = videoRef.current, w = windowRef.current;
    if (!video || !w) return;
    video.currentTime = Math.max(0, w.from);
    video.playbackRate = speedRef.current;
    video.play().catch(() => { /* autoplay refused: the user presses play */ });
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    setMediaError(null);
    if (!active || !event || !video) return undefined;
    if (!clipReady) {   // encoding, or no video: clipNote says which
      windowRef.current = null; setWin(null);
      video.pause();
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await api.get(`/api/ethogram/${event.fly}/locate`, { params: { zt: event.start } });
        if (cancelled) return;
        const loc = unwrap(data);
        const m0 = loc.movie_time;
        if (m0 == null || loc.in_movie === false) { setMediaError(`the candidate is not in the movie of ${event.fly}`); return; }
        const w = { fly: event.fly, m0, start: event.start, end: event.end, from: m0 - pad, to: m0 + (event.end - event.start) + pad };
        windowRef.current = w; setWin(w);
        // the same movie as loaded (a chunk encoded since changes its version: load it again)
        const version = clipRef.current[clipKey(event)]?.version ?? null;
        if (hlsFlyRef.current === event.fly && hlsVersionRef.current === version && (hlsRef.current || video.src)) { startLoop(); return; }
        if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
        const src = apiUrl(`/api/ethogram/${event.fly}/movie/movie.m3u8${version ? `?v=${version}` : ''}`);
        hlsFlyRef.current = event.fly;
        hlsVersionRef.current = version;
        if (Hls.isSupported()) {
          const hls = new Hls({ startPosition: Math.max(0, m0 - pad) });
          hlsRef.current = hls;
          hls.loadSource(src);
          hls.attachMedia(video);
          hls.on(Hls.Events.MANIFEST_PARSED, () => startLoop());
          hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) setMediaError(`movie: ${d.details}`); });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = src;
          video.addEventListener('loadedmetadata', startLoop, { once: true });
        }
      } catch (e) {
        if (!cancelled) setMediaError(e.response?.data?.error || e.message);
      }
    })();
    return () => { cancelled = true; };
  }, [active, event?.fly, event?.start, pad, clipReady]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (hlsRef.current) hlsRef.current.destroy(); }, []);

  // a candidate found to have no video is stepped over, in the direction it was reached from (not when chosen in the table)
  useEffect(() => {
    if (clip?.state !== 'no_video' || !navRef.current.dir || pos < 0) return;
    const { dir, unreviewed } = navRef.current;
    const q = stepPlace(order, events, clipStatuses, pos + dir, dir, unreviewed ? (e) => !e.verdict : null);
    if (q != null) setIdx(order[q]);
  }, [clip?.state, event?.fly, event?.start]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (videoRef.current) videoRef.current.playbackRate = speed; }, [speed]);
  useEffect(() => { if (!active) videoRef.current?.pause(); }, [active]);

  // playhead and loop, every animation frame while the tab is shown
  useEffect(() => {
    if (!active) return undefined;
    let raf;
    const tick = () => {
      const video = videoRef.current, w = windowRef.current;
      if (video && w && w.fly === event?.fly) {
        const t = video.currentTime;
        if (!video.paused && t > w.to) {
          if (loop) video.currentTime = Math.max(0, w.from); else video.pause();
        }
        if (video.playbackRate !== speedRef.current) video.playbackRate = speedRef.current;
        setPlayT(w.start + (t - w.m0));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, loop, event?.fly]);

  const seekTo = useCallback((t) => {
    const video = videoRef.current, w = windowRef.current;
    if (video && w) video.currentTime = Math.max(0, w.m0 + (t - w.start));
  }, []);
  // one movie frame back / forward (pauses): to the middle of the frame, so the frame shown is unambiguous
  const step = useCallback((dir) => {
    const video = videoRef.current;
    if (!video || !windowRef.current) return;
    video.pause();
    const f = fpsRef.current;
    const k = Math.floor(video.currentTime * f + 1e-3);
    video.currentTime = Math.max(0, (k + dir + 0.5) / f);
  }, []);
  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); }
  }, []);

  // ── saving ──
  const save = useCallback(async (e, changes) => {
    const next = { ...e, ...changes };
    setEvents((list) => list.map((x) => (keyOf(x) === keyOf(e) ? next : x)));
    try {
      const { data } = await api.post(`${API}/annotate`, {
        fly: e.fly, event: e.event, start: e.start, end: e.end, type: e.type,
        verdict: next.verdict, displaced: next.displaced, partner_contact: next.partner_contact, notes: next.notes,
      });
      const answer = unwrap(data);
      setEvents((list) => list.map((x) => (keyOf(x) === keyOf(e)
        ? { ...x, reviewer: answer?.deleted ? null : answer?.reviewer, reviewed_at: answer?.deleted ? null : answer?.reviewed_at } : x)));
      if (Boolean(next.verdict) !== Boolean(e.verdict)) loadInfo();   // reviewed counts of the fly list
    } catch (err) {
      setEvents((list) => list.map((x) => (keyOf(x) === keyOf(e) ? e : x)));
      setError(`not saved: ${err.response?.data?.error || err.message}`);
    }
    return next;
  }, [loadInfo]);

  // candidates known to have no video are stepped over (they stay unreviewed)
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

  // set (or, same value again, clear) one field of the open candidate, then go on when the advance rule says so
  const setField = useCallback((field, value) => {
    if (!event) return;
    const changes = { [field]: event[field] === value ? null : value };
    const next = { ...event, ...changes };
    save(event, changes);
    const cleared = changes[field] == null;
    const ready = advance === 'verdict' ? field === 'verdict'
      : advance === 'complete' ? Boolean(next.verdict && next.displaced && next.partner_contact) : false;
    const q = pos >= 0 ? stepPlace(order, events, clipRef.current, pos + 1, 1) : null;
    if (!cleared && ready && q != null) {
      navRef.current = { dir: 1, unreviewed: false };
      setTimeout(() => setIdx(order[q]), 150);
    }
  }, [event, events, save, advance, order, pos]);

  // ── keyboard ──
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const v = VERDICTS.find((x) => x.key === e.key);
      if (v) { e.preventDefault(); setField('verdict', v.id); return; }
      const d = DISPLACED.find((x) => x.key === e.key);
      if (d) { e.preventDefault(); setField('displaced', d.id); return; }
      const c = CONTACT.find((x) => x.key === e.key);
      if (c) { e.preventDefault(); setField('partner_contact', c.id); return; }
      if (e.key === '0' || e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault(); if (event) save(event, { verdict: null, displaced: null, partner_contact: null, notes: '' }); return;
      }
      if (e.key === ',' || e.key === '<') { e.preventDefault(); step(-1); return; }
      if (e.key === '.' || e.key === '>') { e.preventDefault(); step(1); return; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(pos + 1); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(pos - 1); return; }
      if (e.key === 'n') { e.preventDefault(); nextUnreviewed(1); return; }
      if (e.key === 'N') { e.preventDefault(); nextUnreviewed(-1); return; }
      if (e.key === 'Enter') { e.preventDefault(); startLoop(); return; }
      if (e.key === ' ') { e.preventDefault(); togglePlay(); return; }
      if (e.key === '?') { e.preventDefault(); setHelp((h) => !h); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, event, pos, go, nextUnreviewed, setField, save, startLoop, step, togglePlay]);

  useEffect(() => {
    tableRef.current?.querySelector('tr.selected')?.scrollIntoView({ block: 'nearest' });
  }, [idx, order]);

  // ── layout ──
  const [layoutEl, setLayoutEl] = useState(null);
  const layoutH = useFillHeight(layoutEl, [active]);
  const mediaH = layoutH ? Math.max(260, Math.min(460, Math.round(layoutH * 0.47))) : 380;
  const CLIPBAR_H = 30;
  const videoH = mediaH - 16 - CLIPBAR_H;
  const videoW = Math.round(videoH * aspect);

  const choice = (field, opt, e) => {
    const on = e?.[field] === opt.id;
    return (
      <button key={opt.id} onClick={() => setField(field, opt.id)} title={`${opt.help} (${keyLabel(opt.key)})`} disabled={!e}
              data-flight-field={field} data-flight-value={opt.id} aria-pressed={on}
              style={{ fontWeight: on ? 'bold' : 'normal', background: on ? opt.color : 'var(--btn-bg)', color: on ? '#000' : 'var(--text)',
                       border: on ? '2px solid var(--text)' : '1px solid var(--border-strong)' }}>
        <span className="leg-key">{keyLabel(opt.key)}</span>{opt.label}
      </button>
    );
  };
  const flyLabel = (f) => `${f.fly} · ${f.candidates} candidates · ${f.reviewed} reviewed${f.has_movie ? '' : ' · no movie'}`;
  const verdictOf = (e) => VERDICTS.find((v) => v.id === e.verdict);

  return (
    <div className="leg-layout fl-layout" ref={setLayoutEl} style={{ height: layoutH ?? undefined }} data-flight-tab>
      {/* ── Queue and playback ── */}
      <section className="card">
        <div className="card-header">
          Flight
          <span className="spacer" />
          <div className="readout" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
            <span><b data-flight-pos>{events.length ? pos + 1 : 0}</b> / {events.length}</span>
            <span>reviewed <b data-flight-reviewed>{nReviewed}</b> / {events.length}</span>
            {nNoVideo > 0 && (
              <span data-flight-no-video={nNoVideo} title="candidates whose chunk is not in the fly's movie and cannot be encoded (no single-animal video, or the encoding failed): stepped over, left unreviewed">
                · <b>{nNoVideo}</b> without video (skipped)
              </span>
            )}
          </div>
        </div>
        <div className="card-body pe-controls">
          <div className="toolbar">
            <span className="pe-group">
              Candidates
              <select value={selection} onChange={(e) => setSelection(e.target.value)} data-flight-selection>
                {SELECTIONS.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.id === 'queue' && info && !info.has_queue}>
                    {s.label}{s.id === 'queue' && info && !info.has_queue ? ' (no queue.csv)' : ''}
                  </option>
                ))}
              </select>
            </span>
            {selection === 'fly' && (
              <span className="pe-group">
                <select value={fly} onChange={(e) => setFly(e.target.value)} style={{ maxWidth: 460 }} data-flight-fly>
                  {(info?.flies || []).map((f) => <option key={f.fly} value={f.fly}>{flyLabel(f)}</option>)}
                </select>
              </span>
            )}
            {selection === 'random' && (
              <span className="pe-group">
                size <input type="number" min={1} value={sampleN} style={{ width: 70 }}
                            onChange={(e) => setSampleN(Math.max(1, Number(e.target.value) || 1))} />
                seed <input type="number" value={seed} style={{ width: 70 }} onChange={(e) => setSeed(Number(e.target.value) || 0)} />
              </span>
            )}
            <span className="pe-group">
              type
              <select value={kind} onChange={(e) => setKind(e.target.value)} data-flight-type>
                <option value="all">all</option>
                {(info?.types || []).map((t) => <option key={t.type} value={t.type}>{t.type} ({t.n})</option>)}
              </select>
            </span>
            <span className="pe-group">
              <button disabled={pos <= 0} onClick={() => go(pos - 1)} title="previous row (←)">← prev</button>
              <button disabled={pos >= events.length - 1} onClick={() => go(pos + 1)} title="next row (→)">next →</button>
              <button onClick={() => nextUnreviewed(1)} title="next candidate without a verdict (n)">next unreviewed ⏭</button>
            </span>
          </div>
          <div className="toolbar">
            <span className="pe-group">
              speed
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} data-flight-speed>
                {[0.1, 0.25, 0.5, 1].map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
              ± <input type="number" min={0} max={3} step={0.5} value={pad} style={{ width: 50 }}
                       onChange={(e) => setPad(Math.max(0, Math.min(3, Number(e.target.value) || 0)))} /> s
              <label><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> loop</label>
            </span>
            <span className="pe-group">
              <button onClick={() => step(-1)} title="one frame back (,)" data-action="flight-step-back">◀ frame</button>
              <button onClick={togglePlay} title="play / pause (Space)" data-action="flight-play">⏯</button>
              <button onClick={() => step(1)} title="one frame forward (.)" data-action="flight-step-forward">frame ▶</button>
              <button onClick={startLoop} title="play the candidate again (Enter)">↻ replay</button>
            </span>
            <span className="pe-group">
              <label title="go to the next candidate after a review">
                next
                <select value={advance} onChange={(e) => setAdvance(e.target.value)} data-flight-advance>
                  <option value="complete">when verdict, displaced, contact given</option>
                  <option value="verdict">after the verdict</option>
                  <option value="off">never</option>
                </select>
              </label>
            </span>
            <span className="spacer" style={{ flex: 1 }} />
            <button className={`fl-help-btn${help ? ' on' : ''}`} onClick={() => setHelp((h) => !h)} title="what the verdicts mean, keys (?)"
                    data-action="flight-help" aria-pressed={help}>?</button>
            <a href={apiUrl(`${API}/export`)} className="leg-export" title={info ? `reviews in ${info.database}` : undefined}
               data-action="flight-export">⤓ reviews (csv)</a>
          </div>
          {(error || loading) && <div className="pe-notice">{loading ? 'loading…' : error}</div>}
        </div>
      </section>

      {/* ── Movie and clip bar | traces ── */}
      <section className="card leg-media" style={{ height: mediaH, marginTop: GAP }}>
        <div className="leg-video fl-video" style={{ width: videoW, height: mediaH - 16 }}>
          <div className="fl-video-box" style={{ height: videoH }}>
            <video ref={videoRef} muted playsInline controls data-flight-video
                   onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight); }}
                   style={{ width: '100%', height: '100%', background: '#000' }} />
            {(clipNote || mediaError) && (
              <div className="leg-video-error" data-flight-media-error data-clip-state={clip?.state || 'checking'}>{clipNote || mediaError}</div>
            )}
          </div>
          <ClipBar win={mediaError || clipNote ? null : win} playT={playT} onSeek={seekTo} fps={fps} />
        </div>
        <div className="leg-trace-col">
          {event && (
            <div className="leg-event-line" data-flight-event={`${event.fly}|${event.event}`}>
              <b>{event.fly}</b> · #{event.event} · ZT {formatZT(event.start)} · {((event.end - event.start) * 1000).toFixed(0)} ms ·{' '}
              <b>{event.type}</b> · peak {fmt(event.peak_speed_bl_s, 1)} bl/s · moved {fmt(event.net_disp_bl_2s)} bl in 2 s ·
              wings sep {fmt(event.max_sep_bl)} / lat {fmt(event.max_lat_bl)} bl · score {fmt(event.wing_score)}
            </div>
          )}
          <Legend />
          {event && <FlightTrace trace={trace} event={event} playT={playT} onSeek={seekTo} />}
        </div>
      </section>

      {/* ── Review of the open candidate ── */}
      <section className="card" style={{ marginTop: GAP }}>
        <div className="card-body pe-controls">
          <div className="toolbar">
            <span className="pe-group">
              What happens?
              {VERDICTS.map((v) => {
                const on = event?.verdict === v.id;
                return (
                  <button key={v.id} title={`${v.help} (${v.key})`} onClick={() => setField('verdict', v.id)} disabled={!event}
                          className="leg-verdict" data-flight-field="verdict" data-flight-value={v.id} aria-pressed={on}
                          style={{ padding: '3px 8px', background: on ? v.color : 'var(--btn-bg)', color: on ? '#000' : 'var(--text)',
                                   border: on ? '2px solid var(--text)' : '1px solid var(--border-strong)', fontWeight: on ? 'bold' : 'normal' }}>
                    <span className="leg-key">{v.key}</span>{v.label}
                  </button>
                );
              })}
            </span>
            <span className="pe-group">displaced {DISPLACED.map((o) => choice('displaced', o, event))}</span>
            <span className="pe-group">partner contact {CONTACT.map((o) => choice('partner_contact', o, event))}</span>
            <span className="pe-group" style={{ flex: 1, minWidth: 200 }}>
              notes
              <input type="text" value={notesDraft} style={{ flex: 1 }} disabled={!event} data-flight-notes
                     onChange={(e) => setNotesDraft(e.target.value)}
                     onBlur={() => { if (event && notesDraft !== (event.notes || '')) save(event, { notes: notesDraft }); }}
                     onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            </span>
          </div>
          {event?.reviewer && (
            <div className="fl-reviewed" data-flight-saved>saved by {event.reviewer}{event.reviewed_at ? ` · ${event.reviewed_at.slice(0, 16).replace('T', ' ')} UTC` : ''}</div>
          )}
          {help && (
            <div className="fl-help" data-flight-help>
              <dl>
                {VERDICTS.map((v) => (
                  <React.Fragment key={v.id}><dt><span className="leg-key">{v.key}</span>{v.label}</dt><dd>{v.help}</dd></React.Fragment>
                ))}
                <dt>displaced</dt><dd>the fly ends somewhere else (d yes / ⇧d no)</dd>
                <dt>partner contact</dt><dd>contact with another fly during the candidate or the second before (c yes / ⇧c no / x no other fly)</dd>
              </dl>
              <div className="fl-keys">
                keys: <b>1–9</b>, <b>t</b> verdict (again: clear) · <b>0</b> clear the review · <b>,</b> / <b>.</b> one frame back / forward ·{' '}
                <b>Space</b> play/pause · <b>Enter</b> replay · <b>←/→</b> candidates · <b>n</b> / <b>⇧n</b> next / previous unreviewed ·
                click the clip bar or the traces to seek · <b>?</b> this help
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── The queue ── */}
      <section className="card pe-bouts" style={{ marginTop: GAP }}>
        <div className="scroll" ref={tableRef}>
          <table className="pe-table" data-flight-table>
            <thead>
              <tr>
                {sortTh(null, '#')}
                {selection !== 'fly' && sortTh('fly', 'fly')}
                {sortTh('zt', 'ZT')}
                {sortTh('dur', 'dur')}
                {sortTh('type', 'type')}
                {sortTh('speed', 'peak speed', 'body lengths / s')}
                {sortTh('disp', 'moved 2 s', 'net displacement in 2 s (body lengths)')}
                {sortTh('sep', 'wing sep', 'largest wing separation (body lengths; ~0.3 at rest)')}
                {sortTh('lat', 'wing lat', 'largest lateral extent of the wings (body lengths)')}
                {sortTh('score', 'wing score')}
                {sortTh('verdict', 'verdict')}
                {sortTh('displaced', 'displaced')}
                {sortTh('contact', 'contact')}
                {sortTh('notes', 'notes')}
              </tr>
            </thead>
            <tbody>
              {order.map((i) => [i, events[i]]).filter(([, e]) => e).map(([i, e]) => (
                <tr key={keyOf(e)} className={i === idx ? 'selected' : undefined}
                    onClick={() => { navRef.current = { dir: 0 }; setIdx(i); }}>
                  <td title={isNoVideo(clipStatuses, e) ? `no video: ${clipStatuses[clipKey(e)].reason || ''}` : undefined}>
                    {i + 1}{isNoVideo(clipStatuses, e) ? ' ⊘' : ''}
                  </td>
                  {selection !== 'fly' && <td>{e.fly.split('__').length > 1 ? `${e.fly.split('__')[0].replace(/^FlyHostel/, 'FH')} · ${e.fly.split('__').pop()}` : e.fly}</td>}
                  <td>{formatZT(e.start)}</td>
                  <td>{((e.end - e.start) * 1000).toFixed(0)} ms</td>
                  <td title={e.type}>{SHORT_TYPE[e.type] || e.type}</td>
                  <td>{fmt(e.peak_speed_bl_s, 1)}</td>
                  <td>{fmt(e.net_disp_bl_2s)}</td>
                  <td>{fmt(e.max_sep_bl)}</td>
                  <td>{fmt(e.max_lat_bl)}</td>
                  <td>{fmt(e.wing_score)}</td>
                  <td>
                    {verdictOf(e)
                      ? <span className="leg-chip" style={{ background: verdictOf(e).color }}>{verdictOf(e).label}</span>
                      : <span style={{ color: 'var(--subtext)' }}>—</span>}
                  </td>
                  <td>{e.displaced || ''}</td>
                  <td>{CONTACT.find((c) => c.id === e.partner_contact)?.label || ''}</td>
                  <td style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
