// The Annotate tab's fragment solver and Decisions queue (server: fragment_solver.py, box_annotations.solve_chunks).
//
// `SolverBar` (under the scene list's header, only with "Fragment solver" ticked: fh-annotate-solver, off by default):
// Run solver = POST /api/annotate/solve (a job; the chunks of the scenes, in the tab's ZT range): every idtrackerai
// fragment of those chunks followed by motion; the fragments it is sure of and where idtrackerai has no say (or agrees)
// get a fragment label (⚙ on their boxes, with the margin), as ONE batch that the fragment labels line can undo.
// It never overrules idtrackerai and never touches a box a person saved: where idtrackerai disagrees it asks.
//
// `DecisionsQueue` (dialog): the asks, one at a time: the fragment where it starts and each candidate fly where it was
// last seen, cropped from the frames; a click (or 1–3) gives the fragment that fly (POST /api/annotate/decisions: a
// `decision`, above the solver and swap completion, below saved boxes), the chunk is solved again, the next ask opens.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api, { apiUrl } from './api';
import { useConsole } from './MessageConsole';

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const errorOf = (err) => err?.response?.data?.error || err?.message || String(err);
const CROP = 480;        // px of the frame shown around a point (a fly is ~80 px at 2100 px a side: its neighbours in view)
const KIND = { ask: 'idtrackerai disagrees with the motion', nolink: 'no fly close enough to be sure' };

export const SOLVER_TIP = 'Fragment solver: follows every idtrackerai fragment of the scenes\' chunks by motion. Fragments it is sure of, '
  + 'where idtrackerai has no say or agrees, get a label (⚙ on their boxes, with the margin in px: how much worse the next '
  + 'best assignment is). One batch, undone with ↶ in the "Fragment labels" line. It never overrules idtrackerai and '
  + 'never changes a box you saved: where idtrackerai disagrees it asks (Decisions).';

// a square of the frame around (x, y), the point marked
export function Crop({ frame, x, y, size = 200, label, colour = '#E69F00', zoom = 1 }) {
  const [nat, setNat] = useState(null);
  const src = apiUrl(`/api/frame/${frame}`);
  const region = CROP / zoom;
  const scale = size / region;
  return (
    <div className="ds-crop" style={{ width: size, height: size }} data-ds-crop={frame}>
      <img src={src} alt="" onLoad={(e) => setNat([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
           style={nat ? { width: nat[0] * scale, height: nat[1] * scale, left: size / 2 - x * scale, top: size / 2 - y * scale }
             : { visibility: 'hidden' }} />
      <div className="ds-mark" style={{ borderColor: colour }} />
      {label && <span className="ds-crop-label" style={{ background: colour }}>{label}</span>}
      <span className="ds-crop-frame">{frame}</span>
    </div>
  );
}

export function SolverBar({ info, experiment, zt, onOpen, onChanged }) {
  const { log, trackJob } = useConsole();
  const [solver, setSolver] = useState(null);
  const [nAsks, setNAsks] = useState(null);
  const [running, setRunning] = useState(false);
  const read = useCallback(() => {
    if (!experiment) return Promise.resolve();
    return Promise.all([
      api.get('/api/annotate/solve').then((r) => setSolver(unwrap(r.data))),
      api.get('/api/annotate/decisions').then((r) => setNAsks(unwrap(r.data).asks.length)),
    ]).catch((err) => log('warn', `Fragment solver: ${errorOf(err)}`));
  }, [experiment, log]);
  useEffect(() => { setSolver(null); setNAsks(null); read(); }, [read, info?.fragment_batches?.[0]?.id]);
  // a job started elsewhere (another tab) followed again
  useEffect(() => {
    if (!solver?.job || running) return;
    setRunning(true);
    trackJob(solver.job).then(() => { onChanged?.(); return read(); }).finally(() => setRunning(false));
  }, [solver?.job?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = () => {
    const range = {};
    if (zt?.start !== '' && zt?.start != null) range.start_zt = Number(zt.start);
    if (zt?.end !== '' && zt?.end != null) range.end_zt = Number(zt.end);
    const where = range.start_zt != null || range.end_zt != null ? `ZT ${range.start_zt ?? '…'}–${range.end_zt ?? '…'}` : 'every chunk with scenes';
    if (!window.confirm(`Run the fragment solver on ${where}?\n\nFragments it is sure of get a label, as one batch you can undo. `
      + 'It never changes a box you saved and never overrules idtrackerai; where idtrackerai disagrees it asks (Decisions).')) return;
    setRunning(true);
    api.post('/api/annotate/solve', { experiment, ...range })
      .then((r) => trackJob(unwrap(r.data).job))
      .then((job) => {
        const res = job?.result;
        if (res) log('info', `Fragment solver: ${res.labels} fragment label(s) in ${res.chunks} chunks (batch ${res.batch ?? 'none: nothing new'}), ${res.asks} to decide`);
        onChanged?.();
        return read();
      })
      .catch((err) => log('error', `Fragment solver: ${errorOf(err)}`))
      .finally(() => setRunning(false));
  };
  if (solver && !solver.available) return null;
  const last = solver?.last;
  return (
    <div className="ds-bar" data-solver-bar={last ? 'ran' : 'never'}>
      <button onClick={run} disabled={running || !solver} data-action="solver-run" title={SOLVER_TIP}>
        {running ? 'Solving…' : '⚙ Run solver'}
      </button>
      <button onClick={onOpen} disabled={!nAsks} data-action="decisions-open" data-decisions={nAsks ?? ''}
              className={nAsks ? 'btn-primary' : undefined}
              title="The fragments the solver could not decide: one question each, answered with a click">
        Decisions{nAsks != null ? ` (${nAsks})` : ''}
      </button>
      <span className="qc-muted" title={last ? `setting ${solver.setting?.name}` : ''}>
        {last ? `last run ${new Date(last.t * 1000).toLocaleString()} · ${last.chunks} chunks · ${last.counts?.auto || 0} sure`
          : solver ? 'not run yet' : ''}
      </span>
    </div>
  );
}

export function DecisionsQueue({ experiment, onClose, onOpenFrame, onChanged }) {
  const { log } = useConsole();
  const [data, setData] = useState(null);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [answered, setAnswered] = useState(0);
  const changed = useRef(false);
  const read = useCallback(() => api.get('/api/annotate/decisions').then((r) => setData(unwrap(r.data)))
    .catch((err) => log('error', `Decisions: ${errorOf(err)}`)), [log]);
  useEffect(() => { read(); }, [read]);
  const asks = data?.asks || [];
  const ask = asks[Math.min(i, asks.length - 1)];
  const close = () => { if (changed.current) onChanged?.(); onClose(); };
  const answer = useCallback(async (body) => {
    if (!ask || busy) return;
    setBusy(true);
    try {
      unwrap((await api.post('/api/annotate/decisions', { experiment, chunk: ask.chunk, fragment: ask.fragment, ...body })).data);
      changed.current = true;
      if (!body.skip) setAnswered((n) => n + 1);
      await read();      // the chunk was solved again: its other asks may be gone
    } catch (err) {
      log('error', `Decision: ${errorOf(err)}`);
    } finally {
      setBusy(false);
    }
  }, [ask, busy, experiment, read, log]);
  const keys = useRef({});
  keys.current = { ask, answer, close, n: asks.length };
  useEffect(() => {
    const onKey = (e) => {
      const k = keys.current;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.key === 'Escape') { e.preventDefault(); k.close(); return; }
      if (!k.ask) return;
      if (/^[1-3]$/.test(e.key) && k.ask.candidates[Number(e.key) - 1]) {
        e.preventDefault(); k.answer({ label: String(k.ask.candidates[Number(e.key) - 1].label) });
      } else if (e.key === 's' || e.key === 'S') { e.preventDefault(); k.answer({ skip: true }); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setI((v) => Math.min(v + 1, k.n - 1)); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setI((v) => Math.max(v - 1, 0)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const others = useMemo(() => {
    if (!ask || !data) return [];
    const shown = new Set(ask.candidates.map((c) => String(c.label)));
    return data.labels.filter((l) => !shown.has(l));
  }, [ask, data]);
  return (
    <div className="ae-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="card ds-dialog" data-decisions-dialog={asks.length}>
        <header className="card-header">
          <span>Decisions</span>
          <span className="ov-count">{data ? `${asks.length} left${answered ? ` · ${answered} answered` : ''}${data.skipped ? ` · ${data.skipped} skipped` : ''}` : 'loading…'}</span>
          <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={close} title="Close (Esc)">✕</button>
        </header>
        {data && !asks.length && <div className="ds-empty">Nothing left to decide. Run the solver again after new saves to look for more.</div>}
        {ask && (
          <div className="ds-body" data-ds-ask={`${ask.chunk}:${ask.fragment}`}>
            <div className="ds-question">
              Which fly is fragment <b>{ask.fragment}</b> of chunk {ask.chunk} (frames {ask.first}–{ask.last}, {ask.n} frames)?
              <div className="qc-muted">
                {KIND[ask.kind] || ask.kind}
                {ask.guess != null && <> · idtrackerai says <b>{ask.guess}</b></>}
                {ask.proposed != null && <> · motion says <b>{ask.proposed}</b>{ask.margin != null && ` (margin ${Math.round(ask.margin)} px)`}</>}
              </div>
            </div>
            <div className="ds-crops">
              <div className="ds-target">
                <Crop frame={ask.first} x={ask.x} y={ask.y} size={240} label={`f${ask.fragment} starts`} colour="#0072B2" />
              </div>
              {ask.candidates.map((c, k) => (
                <button key={c.label} className="ds-cand" onClick={() => answer({ label: String(c.label) })} disabled={busy}
                        data-action="decision-answer" data-label={c.label}
                        title={`Fly ${c.label}, last seen at frame ${c.frame}, ${c.px} px away (key ${k + 1})`}>
                  <Crop frame={c.frame} x={c.x} y={c.y} size={160} label={`fly ${c.label}`} />
                  <span>{k + 1} · fly <b>{c.label}</b>{String(c.label) === String(ask.guess) ? ' (idtrackerai)' : ''}{String(c.label) === String(ask.proposed) ? ' (motion)' : ''}</span>
                  <span className="qc-muted">{c.px} px · {ask.first - c.frame} frames before</span>
                </button>
              ))}
            </div>
            <div className="ds-actions">
              <select value="" onChange={(e) => e.target.value && answer({ label: e.target.value })} disabled={busy} data-action="decision-other">
                <option value="">another fly…</option>
                {others.map((l) => <option key={l} value={l}>fly {l}</option>)}
              </select>
              <button onClick={() => answer({ skip: true })} disabled={busy} data-action="decision-skip" title="Leave it to the integration (idtrackerai's label) or to a box you save (S)">Skip</button>
              <button onClick={() => { close(); onOpenFrame?.(ask.first); }} data-action="decision-open" title="Open its first frame in the editor">Open frame</button>
              <span className="ds-nav">
                <button onClick={() => setI((v) => Math.max(v - 1, 0))} disabled={i === 0}>◀</button>
                {Math.min(i, asks.length - 1) + 1} / {asks.length}
                <button onClick={() => setI((v) => Math.min(v + 1, asks.length - 1))} disabled={i >= asks.length - 1}>▶</button>
              </span>
            </div>
            <div className="qc-muted ds-keys">1–3 pick a fly · S skip · ←/→ another question · Esc close. An answer labels the whole fragment
              (below any box you save) and solves its chunk again.</div>
          </div>
        )}
      </div>
    </div>
  );
}
