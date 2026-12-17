// LegEventsTab.js  —  "Leg events" tab: the leg-kick events of one fly, listed and browsed one by one, as the PE tab does for PE
// bursts. Built from the Ethograms tab's parts (LegEvents.js): useLegEvents (the fly's events of /api/legs/keypoints, the
// population and filters, kept in the same localStorage keys), LegEventBar (◀ ▶ , . and Supercut), LegIndicators (the three calls
// of the event at the clip's playhead as lights), LegEventPanel (the event's clip from the fly's movie, encoded on demand, with
// EventFacts: side, rejection, leg touch, partner touch, pose contact, the owner's label). Under it the table of the events shown
// (a click opens one). Not tied to the loaded experiment: any fly with leg events (/api/legs/flies); the fly of the loaded
// experiment with the most events first. "Open in Ethograms" loads the fly's experiment unless loaded and opens the Ethograms tab
// at the event.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import api from './api';
import { formatClock } from './EthogramTrack';
import { CALLS, LegEventBar, LegEventPanel, LegIndicators, useLegEvents } from './LegEvents';
import { useIsNarrow } from './layout';
import './LegEvents.css';

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const flatName = (name) => (name || '').replace(/\//g, '_').replace(/_arenas_(\d+)$/, '_arena$1');
const experimentOf = (fly) => fly.split('__')[0];
// rows of the table (the fly with the most events had 2,237 with the v2 detector of 2026-12-17); rows are memoized (EventRow), so
// stepping and the clip's playhead (onCursor, ~15 Hz while playing) do not render them all again
const MAX_ROWS = 5000;

function CallCell({ e, c }) {
  const p = e.prediction;
  if (!p) return <td className="lk-dim">—</td>;
  const v = p[c.call];
  const prob = p[c.p];
  return (
    <td data-call={c.id} data-value={v == null ? '' : v}>
      <i className="lt-dot" style={v === 1 ? { background: c.color } : undefined} />
      {v == null ? '—' : v === 1 ? 'yes' : 'no'}
      {prob != null && <span className="lt-p"> {prob.toFixed(2)}</span>}
    </td>
  );
}

const EventRow = React.memo(function EventRow({ e, current, onOpen }) {
  return (
    <tr data-legs-row={e.key} data-legs-key={e.key} className={current ? 'current' : ''} onClick={() => onOpen(e.key)}>
      <td>{e.event ?? '—'}</td>
      <td>{formatClock(Math.floor(e.start))}</td>
      <td>{(e.end - e.start).toFixed(2)}</td>
      <td>{e.detector_version || '—'}</td>
      <td>{e.prediction?.side_call || '—'}</td>
      {CALLS.map((c) => <CallCell key={c.id} e={e} c={c} />)}
      <td>
        {e.contact?.leg?.during ? (e.contact.leg.during.yes ? 'yes' : 'no') : '—'}
        {' / '}
        {e.contact?.partner?.during ? (e.contact.partner.during.yes ? 'yes' : 'no') : '—'}
      </td>
      <td>{e.review?.verdict || <span className="lk-dim">—</span>}</td>
    </tr>
  );
});

export default function LegEventsTab({ active, experiment, onOpenFly }) {
  const narrow = useIsNarrow();
  const [flies, setFlies] = useState(null);
  const [error, setError] = useState(null);
  const [fly, setFly] = useState(() => { try { return localStorage.getItem('fh-legevents-fly'); } catch { return null; } });
  const [properties, setProperties] = useState(null);
  const [playZt, setPlayZt] = useState(null);       // the clip's playhead (ZT s)
  const loadedFlat = flatName(experiment);

  useEffect(() => {
    if (!active || flies) return;
    api.get('/api/legs/flies')
      .then(({ data }) => setFlies(unwrap(data).flies.filter((f) => f.events > 0)))
      .catch((err) => setError(err.response?.data?.error || err.message));
  }, [active, flies]);

  // the fly: the one chosen before when still listed, else the loaded experiment's with the most events, else the first
  useEffect(() => {
    if (!flies?.length) return;
    if (fly && flies.some((f) => f.fly === fly)) return;
    const mine = flies.filter((f) => experimentOf(f.fly) === loadedFlat).sort((a, b) => b.events - a.events);
    setFly((mine[0] || flies[0]).fly);
  }, [flies, fly, loadedFlat]);
  useEffect(() => { if (fly) try { localStorage.setItem('fh-legevents-fly', fly); } catch { /* ignore */ } }, [fly]);

  useEffect(() => {
    setProperties(null); setPlayZt(null);
    if (!fly) return;
    api.get(`/api/ethogram/${fly}/properties`).then(({ data }) => setProperties(unwrap(data))).catch(() => {});
  }, [fly]);

  const legs = useLegEvents({ fly, active, clock: null, panelAlways: true });
  const { shown, open, setOpenKey, data } = legs;
  useEffect(() => { setPlayZt(null); }, [open?.key]);

  // grouped by experiment: the loaded one first
  const groups = useMemo(() => {
    const by = new Map();
    for (const f of flies || []) {
      const x = experimentOf(f.fly);
      if (!by.has(x)) by.set(x, []);
      by.get(x).push(f);
    }
    return [...by.entries()].sort(([a], [b]) => (a === loadedFlat ? -1 : b === loadedFlat ? 1 : a.localeCompare(b)));
  }, [flies, loadedFlat]);

  // the open row stays in view
  const tableRef = useRef(null);
  useEffect(() => {
    if (!open || !tableRef.current) return;
    const row = tableRef.current.querySelector(`tr[data-legs-key="${CSS.escape(open.key)}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [open?.key]);   // eslint-disable-line react-hooks/exhaustive-deps

  const openInEthograms = async () => {
    if (!open || !onOpenFly) return;
    try {
      const { data: at } = await api.get(`/api/ethogram/${fly}/locate`, { params: { zt: open.start } });
      onOpenFly(experimentOf(fly), fly, 'ethogram', unwrap(at).frame_number);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    }
  };

  const current = playZt != null ? legs.eventAt(playZt) : null;
  const rows = useMemo(() => (shown.length > MAX_ROWS ? shown.slice(0, MAX_ROWS) : shown), [shown]);
  return (
    <div className="lt-tab" data-legs-tab={fly || ''}>
      <div className="card" style={{ marginBottom: 8 }}>
        <div className="card-body lt-controls">
          <label title="Flies with leg events (the middle-leg detector's output), any experiment">
            Fly
            <select value={fly || ''} onChange={(e) => { setOpenKey(null); setFly(e.target.value); }} data-legs-fly
                    style={narrow ? { width: '100%' } : undefined}>
              {!flies && <option value="">loading…</option>}
              {groups.map(([x, list]) => (
                <optgroup key={x} label={x === loadedFlat ? `${x} (loaded)` : x}>
                  {list.map((f) => (
                    <option key={f.fly} value={f.fly}>
                      {narrow ? `…${f.fly.slice(-14)}` : f.fly} · {f.events} events{f.has_movie ? '' : ' · no movie'}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {data && !data.has_movie && <span className="lk-dim">this fly has no movie: no clips</span>}
          {open && onOpenFly && (
            <button onClick={openInEthograms} title="Open the fly in the Ethograms tab at this event (loads its experiment unless loaded)"
                    data-action="legs-open-ethogram">
              Open in Ethograms ↗
            </button>
          )}
          {error && <span className="eth-warn">{error}</span>}
        </div>
      </div>

      {fly && <LegEventBar legs={legs} cursorT={null} onOpen={(e) => setOpenKey(e.key)} active={active} inTab />}

      {open && (
        <>
          <LegIndicators event={current} note={playZt == null ? 'press play' : undefined} />
          <LegEventPanel legs={legs} active={active} framerate={properties?.framerate} onCursor={setPlayZt}
                         onClose={() => { legs.setAutoplay(false); setOpenKey(null); }} />
        </>
      )}
      {!open && shown.length > 0 && <div className="lk-dim" style={{ padding: '4px 0 8px' }}>Click an event (or ▶) to play it.</div>}

      {shown.length > 0 && (
        <div className="card">
          <div className="card-header">
            Events <span className="lk-dim" style={{ fontWeight: 400 }}>· {shown.length}{shown.length > MAX_ROWS ? ` (first ${MAX_ROWS})` : ''}</span>
          </div>
          <div className="lt-table-wrap" ref={tableRef}>
            <table className="lt-table stack-narrow">
              <thead>
                <tr>
                  <th>#</th><th>ZT</th><th>s</th><th title="the middle-leg detector: v1, or the looser v2 of 2026-12-17">det</th><th>side</th>
                  {CALLS.map((c) => <th key={c.id}>{c.short}</th>)}
                  <th>contact (leg / partner)</th><th>owner's label</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => <EventRow key={e.key} e={e} current={open?.key === e.key} onOpen={setOpenKey} />)}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
