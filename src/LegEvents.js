// LegEvents.js  —  the fly's leg events in the Ethograms tab (the leg-kick "supercut" as an interactive view).
//
// Every leg event of the shown fly (/api/legs/keypoints: the middle-leg detector's events and the classifier's population of
// gui_predictions.csv, leg_validation.fly_keypoints) is a keypoint on the ethogram's time axis (EthogramTrack's "Leg events" strip):
// green = the classifier calls it a rejection, grey = not, hollow = not scored; ▲ orange on top = the focal fly's leg touches the
// partner (touch_call), ▼ pink below = the partner touches the focal fly (partner_touch_call); a dot = reviewed in the Leg movements
// tab. LegEventBar is the fast switcher: ◀ / ▶ (keys , and .) go to the previous / next event of the ones shown (filters: only
// rejections, only touches of the leg / the partner / either; the population: classified events or every detector event), from the
// open event or else from the cursor. The open event plays in LegEventPanel in place of the fly's movie, looped over [start − pad,
// end + pad] as in the Leg movements tab (clipVideo.useEventLoop, clips encoded on demand: useClipStatus), with the shaded window
// (ClipBar) and beside it the event's predictions (side, rejection, leg touch and partner touch with their p and calls, the pose
// contact before / during / after from contact_timing.csv, the owner's review). "Supercut" (key a) plays event after event, once
// each, and fast-forwards between them: the ethogram's cursor and the video sweep to the next event in at most FF_MAX_S seconds.
// Missing files or columns show "—", never an error.
// The card (LegEventPanel) is optional in the Ethograms tab ("Event card", fh-ethogram-legs-card, closed by default): closed, ◀ / ▶
// only move the ethogram's cursor and the fly's movie to the event (a Supercut still opens it while it runs). LegIndicators shows
// above the video the three calls of the event at the current frame (rejection, focal touches partner, partner touches focal) as
// lights, lit = yes; "confidence" (fh-ethogram-legs-conf) adds under the "Leg events" strip one lane per call with each event's p
// and the call's threshold (EthogramTrack). The Leg events tab (LegEventsTab.js) browses the same events with the same parts.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from './api';
import { formatClock } from './EthogramTrack';
import { ClipBar, clipKey, clipMessage, isNoVideo, useClipStatus, useEventLoop } from './clipVideo';
import './LegEvents.css';

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
export const LEG_COLORS = { rejection: '#009E73', other: '#8C8C8C', touch: '#E69F00', partner: '#CC79A7' };
const SPEEDS = [0.1, 0.25, 0.5, 1, 2];
const TOUCH_KINDS = [
  { id: 'leg', label: 'leg touches partner' },
  { id: 'partner', label: 'partner touches focal' },
  { id: 'either', label: 'either' },
];
const FF_RATE = 120;      // fast forward between events: 120x (the supercut's one frame every 4 s at 30 fps)
const FF_MIN_S = 0.4;
const FF_MAX_S = 2.5;
const AHEAD = 3;          // clips asked for ahead of the open event (encoded on demand)

const stored = (key, initial) => {
  try { const v = localStorage.getItem(key); return v == null ? initial : JSON.parse(v); } catch { return initial; }
};
const useStored = (key, initial) => {
  const [v, setV] = useState(() => stored(key, initial));
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }, [key, v]);
  return [v, setV];
};
export const legKey = (e) => clipKey(e);
const typing = (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable;

// the three calls of an event: the card's fields, the indicator lights, the confidence lanes
export const CALLS = [
  { id: 'rejection', label: 'Rejection', short: 'rejection', call: 'rejection_call', p: 'p_middle', threshold: 'middle_threshold',
    color: LEG_COLORS.rejection },
  { id: 'touch', label: 'Focal touches partner', short: 'focal touches', call: 'touch_call', p: 'p_touch', threshold: 'touch_threshold',
    color: LEG_COLORS.touch },
  { id: 'partner', label: 'Partner touches focal', short: 'partner touches', call: 'partner_touch_call', p: 'p_partner_touch',
    threshold: 'partner_touch_threshold', color: LEG_COLORS.partner },
];

const touches = (e, kind) => {
  const p = e.prediction || {};
  if (kind === 'leg') return p.touch_call === 1;
  if (kind === 'partner') return p.partner_touch_call === 1;
  return p.touch_call === 1 || p.partner_touch_call === 1;
};

// ── state of the fly's events: fetched, filtered, the open one, the switcher ──
// clock: movie time ↔ ZT of the fly's ethogram (ztClock.js makeZtClock), null outside the Ethograms tab
export function useLegEvents({ fly, active, clock = null, panelAlways = false }) {
  const [data, setData] = useState(null);          // /api/legs/keypoints
  const [error, setError] = useState(null);
  const [show, setShow] = useStored('fh-ethogram-legs-show', true);
  const [population, setPopulation] = useStored('fh-ethogram-legs-population', 'scored');
  const [onlyRejections, setOnlyRejections] = useStored('fh-ethogram-legs-rejections', false);
  const [onlyTouches, setOnlyTouches] = useStored('fh-ethogram-legs-touches', false);
  const [touchKind, setTouchKind] = useStored('fh-ethogram-legs-touch-kind', 'leg');
  // the middle-leg detector of the event (detector_version: v1, or the looser v2 of 2026-12-17; none said = v1), or both
  const [detector, setDetector] = useStored('fh-ethogram-legs-detector', 'all');
  const [speed, setSpeed] = useStored('fh-ethogram-legs-speed', 0.5);
  const [pad, setPad] = useStored('fh-ethogram-legs-pad', 2);
  const [loop, setLoop] = useStored('fh-ethogram-legs-loop', true);
  const [card, setCard] = useStored('fh-ethogram-legs-card', false);    // the event card in the Ethograms tab
  const [conf, setConf] = useStored('fh-ethogram-legs-conf', true);     // the confidence lanes under the strip
  const [openKey, setOpenKey] = useState(null);
  const [autoplay, setAutoplay] = useState(false);

  const load = useCallback(async () => {
    if (!fly) return;
    try {
      const { data: raw } = await api.get('/api/legs/keypoints', { params: { fly } });
      setData(unwrap(raw)); setError(null);
    } catch (err) {
      setData(null);
      setError(err.response?.status === 404 ? null : (err.response?.data?.error || err.message));   // 404: a server without it
    }
  }, [fly]);
  useEffect(() => { setData(null); setOpenKey(null); setAutoplay(false); }, [fly]);
  useEffect(() => { if (active && fly) load(); }, [active, fly, load]);

  const all = useMemo(() => (data?.events || []).map((e) => ({
    ...e, fly, key: legKey({ fly, start: e.start, end: e.end }), t: clock ? clock.toMovie(e.start) : null,
  })), [data, fly, clock]);
  const nScored = useMemo(() => all.filter((e) => e.scored).length, [all]);
  // the classified events (the classifier's population) unless there are none or every detector event is asked for
  const pop = population === 'all' || !nScored ? 'all' : 'scored';
  const pool = useMemo(() => (pop === 'all' ? all : all.filter((e) => e.scored)), [all, pop]);
  const pass = useCallback((e) => (!onlyRejections || e.prediction?.rejection_call === 1)
    && (!onlyTouches || touches(e, touchKind))
    && (detector === 'all' || (e.detector_version || 'v1') === detector), [onlyRejections, onlyTouches, touchKind, detector]);
  const shown = useMemo(() => pool.filter(pass), [pool, pass]);
  const open = useMemo(() => all.find((e) => e.key === openKey) || null, [all, openKey]);
  // the card is up: the open event plays in LegEventPanel (always in the Leg events tab; in the Ethograms tab when asked for,
  // or while a supercut runs)
  const panel = Boolean(open) && (panelAlways || card || autoplay);

  // the event at a ZT second (pool, time order): the first one holding it
  const eventAt = useCallback((zt) => {
    if (zt == null) return null;
    let lo = 0, hi = pool.length;          // first event starting after zt
    while (lo < hi) { const m = (lo + hi) >> 1; if (pool[m].start <= zt) lo = m + 1; else hi = m; }
    for (let i = lo - 1; i >= 0 && i >= lo - 8; i--) if (pool[i].end >= zt) return pool[i];
    return null;
  }, [pool]);

  // the next / previous shown event: from the open one while its card is up, else from the cursor (movie s)
  const neighbour = useCallback((dir, cursorT) => {
    if (!shown.length) return null;
    const atCursor = cursorT != null && clock ? clock.toZt(cursorT) : null;
    const ref = panel || atCursor == null ? (open ? open.start : atCursor) : atCursor;
    const eps = panel ? 1e-6 : 0.05;       // the movie may put the cursor a frame off the start it was sent to
    if (ref == null) return dir > 0 ? shown[0] : shown[shown.length - 1];
    if (dir > 0) return shown.find((e) => e.start > ref + eps) || null;
    for (let i = shown.length - 1; i >= 0; i--) if (shown[i].start < ref - eps) return shown[i];
    return null;
  }, [shown, open, clock, panel]);
  const openPos = open ? shown.findIndex((e) => e.key === open.key) : -1;

  // the confidence lanes EthogramTrack draws under the strip: one per call, its p and threshold (the file's, never hard-coded)
  const confLanes = useMemo(() => {
    if (!show || !conf || !clock || !pool.some((e) => e.scored)) return null;
    const first = (field) => {
      for (const e of pool) { const v = e.prediction?.[field]; if (v != null) return v; }
      return null;
    };
    return CALLS.map((c) => ({
      ...c, threshold: first(c.threshold) ?? (c.id === 'partner' ? data?.partner_touch_threshold ?? null : null),
    }));
  }, [show, conf, clock, pool, data]);

  // what EthogramTrack draws
  const keypoints = useMemo(() => (show && clock ? pool.map((e) => ({
    key: e.key, t: e.t, end: clock.toMovie(e.end),
    rejection: e.prediction?.rejection_call ?? null,
    touch: e.prediction?.touch_call === 1, partner: e.prediction?.partner_touch_call === 1,
    reviewed: Boolean(e.review?.verdict), dim: !pass(e), scored: e.scored, event: e,
  })) : null), [show, pool, pass, clock]);

  return {
    data, error, reload: load, all, pool, shown, open, openPos, openKey, setOpenKey, neighbour, keypoints, eventAt, panel, clock, confLanes,
    card, setCard, conf, setConf, show, setShow, population: pop, setPopulation, nScored, onlyRejections, setOnlyRejections, onlyTouches, setOnlyTouches,
    touchKind, setTouchKind, detector, setDetector, speed, setSpeed, pad, setPad, loop, setLoop, autoplay, setAutoplay,
  };
}

// ── the switcher: above the ethogram ──
export function LegEventBar({ legs, cursorT, onOpen, active, inTab = false }) {
  const {
    data, error, all, pool, shown, open, neighbour, show, setShow, population, setPopulation, nScored, panel, eventAt,
    card, setCard, conf, setConf, setOpenKey, clock,
    onlyRejections, setOnlyRejections, onlyTouches, setOnlyTouches, touchKind, setTouchKind, autoplay, setAutoplay,
    detector, setDetector,
  } = legs;
  // where we are: the open event while its card is up, else the event at the cursor
  const here = panel ? open : (cursorT != null && clock ? eventAt(clock.toZt(cursorT)) : null);
  const herePos = here ? shown.findIndex((e) => e.key === here.key) : -1;
  // opening the card shows the event at the cursor, else the last one gone to
  const toggleCard = useCallback(() => {
    if (!card && here) setOpenKey(here.key);
    setCard(!card);
  }, [card, here, setOpenKey, setCard]);
  const go = useCallback((dir) => {
    const e = neighbour(dir, cursorT);
    if (e) onOpen(e);
  }, [neighbour, cursorT, onOpen]);
  const toggleAuto = useCallback(() => {
    if (!autoplay && !panel) { const e = here || neighbour(1, cursorT); if (!e) return; onOpen(e); }
    setAutoplay(!autoplay);
  }, [autoplay, panel, here, neighbour, cursorT, onOpen, setAutoplay]);

  // keys: , / . previous / next event, a supercut on / off
  const keyRef = useRef(null);
  keyRef.current = { go, toggleAuto };
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ',' || e.key === '<') { e.preventDefault(); keyRef.current.go(-1); }
      else if (e.key === '.' || e.key === '>') { e.preventDefault(); keyRef.current.go(1); }
      else if (e.key === 'a' || e.key === 'A') { e.preventDefault(); keyRef.current.toggleAuto(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  if (!data && !error) return null;
  if (error) return <div className="lk-bar lk-note" data-leg-events="error">Leg events: {error}</div>;
  if (!all.length) return <div className="lk-bar lk-note" data-leg-events="0">No leg events for this fly.</div>;
  const nRej = pool.filter((e) => e.prediction?.rejection_call === 1).length;
  const nV1 = all.filter((e) => (e.detector_version || 'v1') === 'v1').length;
  const prev = neighbour(-1, cursorT), next = neighbour(1, cursorT);
  return (
    <div className="lk-bar" data-leg-events={all.length} data-leg-shown={shown.length}>
      {inTab ? <span className="lk-title">Leg events</span> : (
        <label className="lk-title" title="Show the leg events as keypoints on the ethogram">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Leg events
        </label>
      )}
      <span className="lk-legend" aria-hidden="true">
        <span><i className="lk-sw" style={{ background: LEG_COLORS.rejection }} />rejection</span>
        <span><i className="lk-sw" style={{ background: LEG_COLORS.other }} />no</span>
        <span><b style={{ color: LEG_COLORS.touch }}>▲</b>leg touches</span>
        <span><b style={{ color: LEG_COLORS.partner }}>▼</b>partner touches</span>
      </span>
      <span className="lk-group">
        <button onClick={() => go(-1)} disabled={!prev} title="Previous event (,)" data-action="leg-prev">◀</button>
        <span className="lk-pos" data-leg-pos={herePos + 1}>
          {here && herePos >= 0 ? <><b>{herePos + 1}</b> / {shown.length}</> : <>{shown.length} shown</>}
        </span>
        <button onClick={() => go(1)} disabled={!next} title="Next event (.)" data-action="leg-next">▶</button>
        <button className={autoplay ? 'active' : ''} onClick={toggleAuto} disabled={!shown.length}
                title="Supercut (a): play the events one after the other, fast-forwarding between them" data-action="leg-autoplay">
          {autoplay ? '■ Stop supercut' : '▶▶ Supercut'}
        </button>
        {!inTab && (
          <button className={card ? 'active' : ''} onClick={toggleCard} aria-pressed={card} data-action="leg-card" data-leg-card={card ? 1 : 0}
                  title="Show the event's card (its clip, predictions and label) above the ethogram. Off: ◀ ▶ move the ethogram and the movie to the event">
            ▣ Event card
          </button>
        )}
      </span>
      <span className="lk-group">
        <label title="The classifier's events (gui_predictions.csv), or every event of the middle-leg detector">
          <select value={population} onChange={(e) => setPopulation(e.target.value)} data-leg-population>
            <option value="scored" disabled={!nScored}>classified events ({nScored})</option>
            <option value="all">all detector events ({all.length})</option>
          </select>
        </label>
        <label title={`Only the events called a rejection (${nRej})`}>
          <input type="checkbox" checked={onlyRejections} onChange={(e) => setOnlyRejections(e.target.checked)} data-leg-only-rejections />
          only rejections
        </label>
        <label title="Only the events with a touch call">
          <input type="checkbox" checked={onlyTouches} onChange={(e) => setOnlyTouches(e.target.checked)} data-leg-only-touches />
          only touches
        </label>
        {onlyTouches && (
          <select value={touchKind} onChange={(e) => setTouchKind(e.target.value)} data-leg-touch-kind>
            {TOUCH_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        )}
        <label title="The middle-leg detector that found the event: v1, or the looser v2 of 2026-12-17 (its touch calls may be missing for a while: shown —)">
          <select value={detector} onChange={(e) => setDetector(e.target.value)} data-leg-detector>
            <option value="all">detectors v1 + v2</option>
            <option value="v1">detector v1 only ({nV1})</option>
            <option value="v2">detector v2 only ({all.length - nV1})</option>
          </select>
        </label>
        {!inTab && (
          <label title="Under the Leg events strip: each event's p of the three calls, with the call's threshold (dashed)">
            <input type="checkbox" checked={conf} onChange={(e) => setConf(e.target.checked)} disabled={!show} data-leg-conf-toggle />
            confidence
          </label>
        )}
      </span>
    </div>
  );
}

// ── the three calls of the event at the current frame, as lights above the video: lit = yes, dim = no, dashed = no call ──
export function LegIndicators({ event, note }) {
  const p = event?.prediction || null;
  return (
    <div className="lk-lights" data-leg-indicators={event ? event.key : ''} role="status" aria-live="off">
      {CALLS.map((c) => {
        const v = p ? p[c.call] : null;
        const state = v == null ? 'na' : v === 1 ? 'on' : 'off';
        const prob = p?.[c.p];
        return (
          <span key={c.id} className={`lk-light ${state}`} style={{ '--lk-c': c.color }} data-light={c.id} data-value={state}
                title={event ? `${c.label}: ${state === 'na' ? 'no call' : state === 'on' ? 'yes' : 'no'}${prob != null ? ` (p ${prob.toFixed(2)})` : ''}`
                  : 'no leg event at this frame'}>
            <i className="lk-lamp" aria-hidden="true" />
            <span className="lk-light-name">{c.label}</span>
            <b>{state === 'na' ? '—' : state === 'on' ? 'yes' : 'no'}</b>
          </span>
        );
      })}
      <span className="lk-lights-note" data-leg-indicators-note>
        {event ? <>event #{event.event ?? '—'}{!event.scored && ' · not classified'}</> : (note || 'no leg event at this frame')}
      </span>
    </div>
  );
}

// ── what the classifier and the pose say about the event, and the owner's review ──
const yesNo = (v) => (v == null ? '—' : v ? 'yes' : 'no');
const fmtP = (p) => (p == null ? '—' : p.toFixed(2));
function Call({ call, p, threshold, testId }) {
  return (
    <span className={`lk-call${call === 1 ? ' yes' : ''}`} data-leg-call={testId} data-value={call == null ? '' : call}>
      <b>{yesNo(call == null ? null : call === 1)}</b>
      <small> p {fmtP(p)}{threshold != null ? ` (≥ ${threshold})` : ''}</small>
    </span>
  );
}
function Contact({ c, available }) {
  if (!c) {
    return (
      <span className="lk-contact lk-dim" title={available ? 'not in contact_timing.csv' : 'contact_timing.csv is not there (yet)'}>
        pose contact —
      </span>
    );
  }
  return (
    <span className="lk-contact" title="pose contact (≥ 2 frames) in the 2 s before, during, the 2 s after the event">
      {['before', 'during', 'after'].map((w) => (
        <span key={w} className={c[w]?.yes ? 'yes' : ''} data-contact={w} data-value={c[w] == null ? '' : c[w].yes ? 'yes' : 'no'}
              title={c[w] == null ? 'not computed' : `${c[w].frames} frames with contact`}>
          {w} <b>{c[w] == null ? '—' : c[w].yes ? 'yes' : 'no'}</b>
        </span>
      ))}
    </span>
  );
}
const SIDE = { left: 'left', right: 'right', both: 'both' };
export function EventFacts({ e, info }) {
  const p = e.prediction || {};
  const r = e.review;
  const contactsAvailable = info?.contacts?.available;
  return (
    <div className="lk-facts" data-leg-facts={e.key}>
      <div className="lk-facts-head">
        <b>#{e.event ?? '—'}</b> · ZT {formatClock(Math.floor(e.start))}<small>.{String(Math.round((e.start % 1) * 1000)).padStart(3, '0')}</small>
        {' '}· {(e.end - e.start).toFixed(2)} s
        {e.detector_version && <span data-leg-detector-version={e.detector_version}> · detector {e.detector_version}</span>}
        {e.leg ? ` · leg ${e.leg}` : ''}{e.strokes != null ? ` · ${e.strokes} strokes` : ''}
        {!e.scored && <span className="lk-dim"> · not scored by the classifier</span>}
      </div>
      <table>
        <tbody>
          <tr data-row="side">
            <th>Middle leg used</th>
            <td colSpan={2}><b data-leg-call="side">{SIDE[p.side_call] || '—'}</b></td>
          </tr>
          <tr data-row="rejection">
            <th>Rejection</th>
            <td colSpan={2}><Call call={p.rejection_call} p={p.p_middle} threshold={p.middle_threshold} testId="rejection" /></td>
          </tr>
          <tr data-row="touch">
            <th>Focal leg touches partner</th>
            <td><Call call={p.touch_call} p={p.p_touch} threshold={p.touch_threshold} testId="touch" /></td>
            <td><Contact c={e.contact?.leg} available={contactsAvailable} /></td>
          </tr>
          <tr data-row="partner">
            <th>Partner touches focal</th>
            <td><Call call={p.partner_touch_call} p={p.p_partner_touch} threshold={p.p_partner_touch != null ? p.partner_touch_threshold : null} testId="partner" /></td>
            <td><Contact c={e.contact?.partner} available={contactsAvailable} /></td>
          </tr>
          <tr data-row="review">
            <th>Owner's label</th>
            <td colSpan={2} data-leg-review={r?.verdict || ''}>
              {r?.verdict ? (
                <>
                  <b>{r.verdict}</b>
                  {r.which_leg && <> · leg {r.which_leg}</>}
                  {r.touches && <> · touches {r.touches}</>}
                  {r.touched_by_partner && <> · touched by partner {r.touched_by_partner}</>}
                  {r.body_movement && <> · body {r.body_movement.replace('_', ' ')}</>}
                  {r.notes && <> · <i>{r.notes}</i></>}
                  <small className="lk-dim"> · {r.reviewer}{r.reviewed_at ? `, ${r.reviewed_at.slice(0, 10)}` : ''}</small>
                </>
              ) : <span className="lk-dim">not reviewed</span>}
            </td>
          </tr>
        </tbody>
      </table>
      {(info?.predictions && !info.predictions.available) && (
        <div className="lk-dim">model: {info.predictions.error || 'no predictions file'}</div>
      )}
    </div>
  );
}

// ── the open event: its clip (looped, or once in a supercut) and its facts ──
export function LegEventPanel({ legs, active, framerate, onCursor, onClose, playerRef }) {
  const { open: event, shown, speed, setSpeed, pad, setPad, loop, setLoop, autoplay, setAutoplay, setOpenKey, data } = legs;
  // the clips asked for: the open event and the next AHEAD shown (encoded ahead, for the supercut)
  const upcoming = useMemo(() => {
    if (!event) return [];
    const i = shown.findIndex((e) => e.key === event.key);
    return [event, ...(i >= 0 ? shown.slice(i + 1, i + 1 + AHEAD) : [])];
  }, [event, shown]);
  const statuses = useClipStatus(active, upcoming, pad);
  const status = event ? statuses[clipKey(event)] : null;
  const next = useMemo(() => {
    if (!event) return null;
    let i = shown.findIndex((e) => e.key === event.key);
    if (i < 0) i = shown.findIndex((e) => e.start > event.start) - 1;
    for (let k = i + 1; k < shown.length; k++) if (!isNoVideo(statuses, shown[k])) return shown[k];
    return null;
  }, [event, shown, statuses]);

  // ── supercut: at the end of the event, sweep to the next one, then open it ──
  const [ff, setFf] = useState(null);    // {from, to, began, ms}: zt seconds swept
  const winRef = useRef(null);
  const advance = useCallback(() => {
    if (!next) { setAutoplay(false); return; }
    const w = winRef.current;
    const from = event.end + pad, to = next.start - pad;
    if (!w || to <= from) { setOpenKey(next.key); return; }
    const ms = 1000 * Math.min(FF_MAX_S, Math.max(FF_MIN_S, (to - from) / FF_RATE));
    setFf({ from, to, began: performance.now(), ms, next: next.key });
  }, [next, event, pad, setAutoplay, setOpenKey]);
  const loopNow = autoplay ? false : loop;
  const { videoRef, win, windowRef, playT, mediaError, startLoop, seekTo } = useEventLoop({
    active: active && Boolean(event), event, pad, speed, loop: loopNow, ready: status?.state === 'ready',
    version: status?.version ?? null, onEnd: autoplay ? advance : null,
  });
  winRef.current = windowRef.current;
  useEffect(() => {      // the viewer's Space plays / pauses it
    if (!playerRef) return undefined;
    playerRef.current = videoRef.current;
    return () => { playerRef.current = null; };
  });
  useEffect(() => { setFf(null); }, [event?.key, autoplay]);
  // an event without video in a supercut: on to the next
  useEffect(() => {
    if (autoplay && status?.state === 'no_video') {
      if (next) setOpenKey(next.key); else setAutoplay(false);
    }
  }, [autoplay, status?.state]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ff) return undefined;
    let raf, lastSeek = 0;
    const tick = (now) => {
      const k = Math.min(1, (now - ff.began) / ff.ms);
      const zt = ff.from + (ff.to - ff.from) * k;
      onCursor?.(zt);
      const video = videoRef.current, w = windowRef.current;
      if (video && w && now - lastSeek > 250) { lastSeek = now; video.currentTime = Math.max(0, w.m0 + (zt - w.start)); }
      if (k >= 1) { setFf(null); setOpenKey(ff.next); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ff]);   // eslint-disable-line react-hooks/exhaustive-deps

  // the ethogram's cursor follows the clip (~15 times a second)
  const lastCursor = useRef(0);
  useEffect(() => {
    if (playT == null || ff) return;
    const now = performance.now();
    if (now - lastCursor.current < 66) return;
    lastCursor.current = now;
    onCursor?.(playT);
  }, [playT, ff, onCursor]);

  if (!event) return null;
  const note = clipMessage(status);
  const ffLeft = ff ? ff.to - ff.from : 0;
  return (
    <div className="card lk-panel" data-leg-panel={event.key} data-leg-autoplay={autoplay ? 1 : 0}>
      <div className="card-header lk-panel-head">
        Leg event
        <span className="spacer" />
        <label title="Playback speed">
          speed
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </label>
        <label title="Seconds of movie before and after the event">
          ± <input type="number" min={0} max={10} step={0.5} value={pad} style={{ width: 52 }}
                   onChange={(e) => setPad(Math.max(0, Math.min(10, Number(e.target.value) || 0)))} /> s
        </label>
        <label title="Play the event again and again (off during a supercut)">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> loop
        </label>
        <button onClick={startLoop} title="Play the event again">↻ replay</button>
        <button onClick={onClose} title="Close: back to the fly's movie" aria-label="Close" data-action="leg-close">✕</button>
      </div>
      <div className="card-body lk-panel-body">
        <div className="lk-clip">
          <div className="lk-video-wrap">
            <video ref={videoRef} muted playsInline controls data-leg-video />
            {(note || mediaError) && (
              <div className="leg-video-error" data-clip-state={status?.state || 'checking'}>{note || mediaError}</div>
            )}
            {ff && (
              <div className="lk-ff" data-leg-ff>
                ▶▶ ×{FF_RATE} · next event in {formatClock(ffLeft)}
              </div>
            )}
          </div>
          <ClipBar win={note || mediaError ? null : win} playT={ff ? null : playT} onSeek={seekTo} fps={framerate} prefix="leg" />
        </div>
        <EventFacts e={event} info={data} />
      </div>
    </div>
  );
}
