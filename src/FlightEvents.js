// FlightEvents.js  —  the flight classifier's calls in the Ethograms tab (the "Flight" lane, next to the Leg events lane).
//
// /api/flight/keypoints?fly= (flight_predictions.py: $FLIGHT_PREDICTIONS, one row per flight candidate) gives the fly's candidates
// the classifier calls airborne (flight or jump) or tumbling (slips while climbing the glass); rest calls are hidden, except the ones
// the owner labelled in the Flight tab (hollow grey: the label disagrees with the call). Times are s since ZT0 (the pose's t), the
// leg events' convention: they go to movie time with the same ztClock (track.clock.toMovie) as the Leg events lane, so both lanes
// and the frames line up (tests/test_flight_predictions.py checks the candidates' own frames against the ethogram's ZT).
// EthogramTrack draws one lane per fly (FLIGHT_COLORS: airborne blue, tumbling vermillion; a dot = labelled in the Flight tab),
// hover gives the call, p_airborne / p_tumbling, start – end, the candidate type and the label; a click (a tap) moves the cursor and
// the movie to it and selects it (outlined), and FlightEventBar shows its details. FlightEventBar is the switcher: ◀ / ▶ (keys
// Shift+F / F) go to the previous / next airborne event (or tumbling, or both: "step through"), from the selected one while the
// cursor is still on it, else from the cursor.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from './api';
import './FlightEvents.css';

export const FLIGHT_COLORS = { airborne: '#0072B2', tumbling: '#D55E00', rest: '#8C8C8C' };
export const FLIGHT_LABELS = { airborne: 'airborne', tumbling: 'tumbling', rest: 'rest' };
const STEPS = [
  { id: 'airborne', label: 'airborne' },
  { id: 'tumbling', label: 'tumbling' },
  { id: 'both', label: 'airborne + tumbling' },
];

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const stored = (key, initial) => {
  try { const v = localStorage.getItem(key); return v == null ? initial : JSON.parse(v); } catch { return initial; }
};
const useStored = (key, initial) => {
  const [v, setV] = useState(() => stored(key, initial));
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }, [key, v]);
  return [v, setV];
};
const typing = (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable;
export const flightKey = (fly, e) => `${fly}|${e.start}|${e.end}`;
const pf = (v) => (v == null ? '—' : v.toFixed(2));
const pad2 = (n) => String(n).padStart(2, '0');
// ZT seconds as HH:MM:SS.ss (candidates last a few frames: whole seconds would not tell start from end)
export const ztText = (seconds) => {
  const sign = seconds < 0 ? '-' : '';
  const cs = Math.round(Math.abs(seconds) * 100);
  const a = Math.floor(cs / 100);
  return `${sign}${pad2(Math.floor(a / 3600))}:${pad2(Math.floor((a % 3600) / 60))}:${pad2(a % 60)}.${pad2(cs % 100)}`;
};

// the details of an event, shared by the bar and EthogramTrack's tooltip
export function flightSummary(e) {
  const r = e.review;
  return {
    call: e.call ? FLIGHT_LABELS[e.call] || e.call : 'no call',
    p: `p airborne ${pf(e.p_airborne)} · p tumbling ${pf(e.p_tumbling)}`,
    times: `ZT ${ztText(e.start)} – ${ztText(e.end)} (${(e.end - e.start).toFixed(2)} s)`,
    label: r?.verdict ? `labelled ${r.verdict}${r.reviewer ? ` by ${r.reviewer}` : ''}${e.oof ? ' · p out of fold' : ''}` : 'not labelled',
  };
}

// ── state of the fly's flight events: fetched once per fly, the selected one, the switcher ──
// clock: movie time ↔ ZT of the fly's ethogram (ztClock.js makeZtClock)
export function useFlightEvents({ fly, active, clock = null }) {
  const [data, setData] = useState(null);           // /api/flight/keypoints
  const [error, setError] = useState(null);
  const [show, setShow] = useStored('fh-ethogram-flight-show', true);
  const [step, setStep] = useStored('fh-ethogram-flight-step', 'airborne');
  const [selKey, setSelKey] = useState(null);

  useEffect(() => { setData(null); setError(null); setSelKey(null); }, [fly]);
  useEffect(() => {
    if (!active || !fly) return undefined;
    let gone = false;
    api.get('/api/flight/keypoints', { params: { fly } })
      .then(({ data: raw }) => { if (!gone) { setData(unwrap(raw)); setError(null); } })
      .catch((err) => {
        if (gone) return;
        setData(null);
        setError(err.response?.status === 404 ? null : (err.response?.data?.error || err.message));   // 404: an older server
      });
    return () => { gone = true; };
  }, [active, fly]);

  const all = useMemo(() => (data?.events || []).map((e) => ({
    ...e, fly, key: flightKey(fly, e), t: clock ? clock.toMovie(e.start) : null, tEnd: clock ? clock.toMovie(e.end) : null,
  })), [data, fly, clock]);
  const stepPool = useMemo(() => all.filter((e) => (step === 'both' ? e.call === 'airborne' || e.call === 'tumbling'
    : e.call === step)), [all, step]);
  const selected = useMemo(() => all.find((e) => e.key === selKey) || null, [all, selKey]);
  const counts = data?.counts || null;

  // the event holding a ZT second (time order); the nearest within `slack` s else
  const eventAt = useCallback((zt, slack = 0) => {
    if (zt == null || !all.length) return null;
    let lo = 0, hi = all.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (all[m].start <= zt) lo = m + 1; else hi = m; }
    let best = null, bestD = Infinity;
    for (let i = Math.max(0, lo - 8); i < Math.min(all.length, lo + 2); i++) {
      const e = all[i];
      const d = zt < e.start ? e.start - zt : zt > e.end ? zt - e.end : 0;
      if (d < bestD) { best = e; bestD = d; }
    }
    return bestD <= slack ? best : null;
  }, [all]);

  // where we are: the selected event while the cursor is still on it, else the event at the cursor (half a second of slack:
  // most candidates last a few frames)
  const here = useCallback((cursorT) => {
    const zt = cursorT != null && clock ? clock.toZt(cursorT) : null;
    if (selected && zt != null && zt >= selected.start - 0.6 && zt <= selected.end + 0.6) return selected;
    return eventAt(zt, 0.5);
  }, [selected, clock, eventAt]);

  // the next / previous event of the ones stepped through: from `here`, else from the cursor
  const neighbour = useCallback((dir, cursorT) => {
    if (!stepPool.length) return null;
    const h = here(cursorT);
    const ref = h ? h.start : (cursorT != null && clock ? clock.toZt(cursorT) : null);
    if (ref == null) return dir > 0 ? stepPool[0] : stepPool[stepPool.length - 1];
    const eps = h ? 1e-6 : 0.05;
    if (dir > 0) return stepPool.find((e) => e.start > ref + eps) || null;
    for (let i = stepPool.length - 1; i >= 0; i--) if (stepPool[i].start < ref - eps) return stepPool[i];
    return null;
  }, [stepPool, here, clock]);

  // what EthogramTrack draws
  const keypoints = useMemo(() => (show && clock && all.length ? all.map((e) => ({
    key: e.key, t: e.t, end: e.tEnd, call: e.call, labelled: Boolean(e.review?.verdict), event: e,
  })) : null), [show, clock, all]);

  return { data, error, all, stepPool, selected, selKey, setSelKey, counts, show, setShow, step, setStep, eventAt, here, neighbour,
    keypoints, clock };
}

// ── the switcher and the details: above the ethogram, under the Leg events bar ──
export function FlightEventBar({ flight, cursorT, onOpen, active }) {
  const { data, error, all, stepPool, counts, show, setShow, step, setStep, here, neighbour } = flight;
  const h = here(cursorT);
  const pos = h ? stepPool.findIndex((e) => e.key === h.key) : -1;
  const go = useCallback((dir) => {
    const e = neighbour(dir, cursorT);
    if (e) onOpen(e);
  }, [neighbour, cursorT, onOpen]);

  // keys: F next, Shift+F previous (of the ones stepped through)
  const keyRef = useRef(null);
  keyRef.current = go;
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'f') { e.preventDefault(); keyRef.current(1); }
      else if (e.key === 'F') { e.preventDefault(); keyRef.current(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  if (!data && !error) return null;
  if (error) return <div className="lk-bar lk-note" data-eth-flight-events="error">Flight: {error}</div>;
  if (!data.predictions?.available) return null;      // no predictions file on this server
  if (!all.length) return <div className="lk-bar lk-note" data-eth-flight-events="0">No airborne or tumbling calls for this fly.</div>;
  const prev = neighbour(-1, cursorT), next = neighbour(1, cursorT);
  const s = h ? flightSummary(h) : null;
  return (
    <div className="lk-bar fl-bar" data-eth-flight-events={all.length} data-eth-flight-step-n={stepPool.length}>
      <label className="lk-title" title="Show the flight classifier's calls as a lane under the ethogram">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} data-eth-flight-show /> Flight
      </label>
      <span className="lk-legend" aria-hidden="true">
        <span><i className="lk-sw" style={{ background: FLIGHT_COLORS.airborne }} />airborne {counts ? `(${counts.airborne})` : ''}</span>
        <span><i className="lk-sw" style={{ background: FLIGHT_COLORS.tumbling }} />tumbling {counts ? `(${counts.tumbling})` : ''}</span>
        <span><i className="fl-dot" />labelled</span>
      </span>
      <span className="lk-group">
        <button onClick={() => go(-1)} disabled={!prev} title="Previous (Shift+F)" data-action="eth-flight-prev">◀</button>
        <span className="lk-pos" data-eth-flight-pos={pos + 1}>
          {h && pos >= 0 ? <><b>{pos + 1}</b> / {stepPool.length}</> : <>{stepPool.length}</>}
        </span>
        <button onClick={() => go(1)} disabled={!next} title="Next (F)" data-action="eth-flight-next">▶</button>
        <label title="What ◀ ▶ step through">
          <select value={step} onChange={(e) => setStep(e.target.value)} data-eth-flight-step>
            {STEPS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </label>
      </span>
      <span className="fl-here" data-eth-flight-here={h ? h.key : ''} data-eth-flight-call={h?.call || ''}>
        {s ? (
          <>
            <i className="lk-sw" style={{ background: FLIGHT_COLORS[h.call] || FLIGHT_COLORS.rest }} />
            <b>{s.call}</b> <span className="lk-dim">{s.p}</span> · {s.times}
            <span className="lk-dim"> · {h.type || '—'}</span> · <span className={h.review?.verdict ? '' : 'lk-dim'} data-eth-flight-label={h.review?.verdict || ''}>{s.label}</span>
          </>
        ) : <span className="lk-dim">no flight call at the cursor</span>}
      </span>
    </div>
  );
}
