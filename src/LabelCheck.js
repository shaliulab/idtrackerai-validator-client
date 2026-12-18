// "Check labels" of the Annotate tab (server: label_check.py): places in the SAVED frames where two flies trade labels, or
// where one fly of the tracking has two, worst first. Opened with the button and by Integrate, which goes on by itself when
// nothing is found and otherwise asks. It only reads. Opening a place closes the dialog and leaves a bar above the frame
// with the next / previous one and the way back, and makes its frames a temporary scene of the tab (tempScene.js); the list is checked again then (only what was saved since).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import api from './api';
import { useConsole } from './MessageConsole';
import { tempSceneOf } from './tempScene';
import './LabelCheck.css';

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const errorOf = (err) => err?.response?.data?.error || err?.message || String(err);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const MAX_ROUNDS = 5;      // the labels may be saved again while they are checked
const EFFECTS = {
  later: ['into later chunks', 'The names stay on the wrong flies after this chunk too'],
  chunk: ['this chunk', 'More than 10 s, but not beyond this chunk'],
  few: ['a few frames', 'Up to 10 s'],
};
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
const ztOf = (clock, zt0) => (clock == null ? null : `ZT ${(clock / 3600 - zt0).toFixed(2)}`);

// the server's answer for the boxes saved now, following the job when they have to be checked first
async function runCheck({ experiment, zt, force, onProgress, alive }) {
  let body = { experiment, start_zt: zt.start, end_zt: zt.end, force };
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const answer = unwrap((await api.post('/api/annotate/label_check', body)).data);
    if (answer.result) return answer.result;
    let { job } = answer;
    while (job.status === 'running') {
      onProgress(job.items?.[0]?.progress || 0);
      await sleep(400);
      if (!alive()) return null;
      job = unwrap((await api.get(`/api/jobs/${job.id}`)).data);
    }
    if (job.status !== 'done') throw new Error(job.error || 'the check failed');
    body = { ...body, force: false };
  }
  throw new Error('labels kept being saved while they were checked: try again');
}

function Entry({ e, zt0, labelColor, current, onOpen, onFine, placeOf }) {
  const [label, tip] = EFFECTS[e.effect];
  const place = placeOf ? placeOf(e) : tempSceneOf(e);
  const last = place.start + place.length - 1;
  return (
    <li className={`lc-entry lc-${e.effect}${e.doubtful ? ' lc-doubtful' : ''}${e.fine ? ' lc-fine' : ''}${current ? ' lc-on' : ''}`}
        data-lc-entry={e.frame} data-lc-sig={e.sig} data-lc-kind={e.kind} data-lc-scene={`${place.start}-${last}`}>
      <button type="button" className="lc-open" onClick={() => onOpen(e)} title="Open this frame">
        <span className="lc-line">
          <b className="lc-frame">{e.frame.toLocaleString()}</b>
          {e.flies.map((f) => <span key={f} className="lc-fly" title={`Local identity ${f}`}><span className="qc-swatch" style={{ background: labelColor(String(f)) }} />{f}</span>)}
          <span className="lc-effect" title={tip}>{label}</span>
          <span className="qc-muted" title="The saved frames of this place: opened as a scene of these frames only (F / D stay in it)">{place.length === 1 ? 'frame' : `frames ${place.start.toLocaleString()}–${last.toLocaleString()}`}{place.cut ? ' (first 5,000)' : ''}</span>
          {e.doubtful && <span className="lc-doubt" title={e.doubtful}>doubtful</span>}
          <span className="qc-muted">chunk {e.chunk}{e.clock != null ? ` · ${ztOf(e.clock, zt0)}` : ''}</span>
        </span>
        <span className="lc-what">{e.what}</span>
        <span className="lc-reach"><b>Effect:</b> {e.reach}</span>
        {e.doubtful && <span className="lc-reach"><b>Doubtful:</b> {e.doubtful}</span>}
        {e.fine && <span className="lc-reach">Marked as fine by {e.fine.by}, {new Date(e.fine.at * 1000).toLocaleString()}</span>}
      </button>
      <button type="button" className="lc-mark" data-action={e.fine ? 'label-check-unfine' : 'label-check-fine'} onClick={() => onFine(e, !e.fine)}
              title={e.fine ? 'List it again' : 'It is right as it is: not listed again until the boxes of these flies change there'}>
        {e.fine ? 'Not fine' : 'Fine'}
      </button>
    </li>
  );
}

export default function LabelCheck({ experiment, request, zt, zt0, labelColor, unsaved, settle, onOpenFrame, onOpenPlace, placeOf, onLeavePlace, onIntegrate, onClose, onOpenChange }) {
  const { log } = useConsole();
  const { mode } = request;
  const [state, setState] = useState({ phase: 'running', progress: 0 });     // running | failed | done
  const [result, setResult] = useState(null);
  const [at, setAt] = useState(null);          // sig of the entry opened: the bar instead of the dialog
  const [last, setLast] = useState(null);
  const [showFine, setShowFine] = useState(false);
  const [showOutside, setShowOutside] = useState(false);
  const run = useRef(0);
  const fns = useRef({});
  fns.current = { settle, onIntegrate, onClose, log, onOpenChange, zt };

  const check = useCallback(async (force, goOn) => {
    run.current += 1;
    const mine = run.current;
    const alive = () => run.current === mine;
    setState({ phase: 'running', progress: 0 });
    try {
      await fns.current.settle();        // saves in flight
      if (!alive()) return;
      const r = await runCheck({ experiment, zt: fns.current.zt, force, alive, onProgress: (p) => { if (alive()) setState({ phase: 'running', progress: p }); } });
      if (!alive() || !r) return;
      setResult(r);
      setState({ phase: 'done' });
      const open = r.entries.filter((e) => !e.fine);
      const inside = open.filter((e) => e.inside);
      if (goOn && !inside.length && !r.range_error && !r.untracked.length) {
        const rest = open.length ? ` (${plural(open.length, 'place')} outside the ZT range: Check labels lists them)` : '';
        fns.current.log('success', `Labels checked, ${plural(r.saved_frames, 'saved frame')}: nothing found, which is no proof that they are right${rest}`);
        fns.current.onIntegrate();
      }
    } catch (err) {
      if (!alive()) return;
      setState({ phase: 'failed', error: errorOf(err) });
      fns.current.log('error', `Check labels: ${errorOf(err)}`);
    }
  }, [experiment]);

  // every press of Check labels / Integrate; closing it or another experiment ends it: nothing is integrated afterwards
  useEffect(() => { setAt(null); check(false, request.mode === 'integrate'); }, [request, check]);
  useEffect(() => () => { run.current += 1; }, []);
  const dialog = at == null;
  useEffect(() => { fns.current.onOpenChange(dialog); return () => fns.current.onOpenChange(false); }, [dialog]);
  const box = useRef(null);
  useEffect(() => {
    if (!dialog) return undefined;
    box.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fns.current.onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dialog]);

  const entries = result?.entries || [];
  const inside = entries.filter((e) => e.inside && !e.fine);
  const outside = entries.filter((e) => !e.inside && !e.fine);
  const fine = entries.filter((e) => e.fine);
  const order = [...inside, ...outside];

  // a place opens as a temporary scene of its frames when the tab offers it (onOpenPlace), else only its frame
  const open = (e) => { if (onOpenPlace ? onOpenPlace(e) : onOpenFrame(e.frame)) { setAt(e.sig); setLast(e.sig); } };
  const mark = (e, value) => {
    api.post('/api/annotate/label_check/fine', { experiment, sig: e.sig, fine: value })
      .then((r) => { const d = unwrap(r.data); setResult((x) => x && ({ ...x, entries: x.entries.map((q) => (q.sig === e.sig ? { ...q, fine: d.fine } : q)) })); })
      .catch((err) => log('error', `Mark as fine: ${errorOf(err)}`));
  };

  if (!dialog) {
    const e = entries.find((x) => x.sig === at);
    const k = order.findIndex((x) => x.sig === at);
    const step = (d) => { const next = order[k + d]; if (next) open(next); };
    return (
      <div className="lc-bar" role="status" data-label-check-bar={e?.frame}>
        <div className="lc-bar-head">
          <b>Check labels{k >= 0 ? ` ${k + 1}/${order.length}` : ''}</b>
          <button type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => step(-1)} disabled={k <= 0} title="Previous place" aria-label="Previous place">◀</button>
          <button type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => step(1)} disabled={k < 0 || k >= order.length - 1} title="Next place" aria-label="Next place" data-action="label-check-next">▶</button>
          {e && e.until !== e.frame && <button type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => onOpenFrame(e.until)} title="Last frame of this place">End {e.until.toLocaleString()}</button>}
          {e && e.before !== e.frame && <button type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => onOpenFrame(e.before)} title="Last frame before it">Before {e.before.toLocaleString()}</button>}
          {e && !e.fine && <button type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => mark(e, true)} title="It is right as it is: not listed again until the boxes of these flies change there">Fine</button>}
          <button type="button" onMouseDown={(ev) => ev.preventDefault()} data-action="label-check-back" onClick={() => { setAt(null); onLeavePlace?.(); check(false, false); }}
                  title="The list, checked again with what was saved since">Back to the list</button>
          <button type="button" className="lc-bar-close" onMouseDown={(ev) => ev.preventDefault()} onClick={onClose} title="Close" aria-label="Close">✕</button>
        </div>
        {e && <div className="lc-bar-what">{e.fine ? 'Marked as fine. ' : ''}{e.what}</div>}
      </div>
    );
  }

  const running = state.phase === 'running';
  const failed = state.phase === 'failed';
  const list = (items) => <ul className="lc-list">{items.map((e) => <Entry key={e.sig} e={e} zt0={zt0} labelColor={labelColor} current={e.sig === last} onOpen={open} onFine={mark} placeOf={placeOf} />)}</ul>;
  const ranged = result?.range;
  return (
    <div className="ae-overlay lc-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="card lc-dialog" role="dialog" aria-modal="true" aria-label="Check labels" tabIndex={-1} ref={box} data-label-check={state.phase} data-lc-mode={mode}>
        <header className="card-header">
          <span>Check labels</span>
          <span className="ov-count">{result && !running ? `${plural(result.saved_frames, 'saved frame')} in ${plural(result.chunks, 'chunk')}` : ''}</span>
          <span className="spacer" />
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">✕</button>
        </header>
        <div className="lc-body">
          {running && (
            <div className="lc-running">
              <progress max={1} value={state.progress} />
              <span>Looking for labels on the wrong fly in the saved frames… {Math.round(100 * state.progress)}%</span>
            </div>
          )}
          {failed && (
            <div className="lc-failed" role="alert">
              <b>The check did not work, so it is not known whether the labels are right.</b>
              <div>{state.error}</div>
            </div>
          )}
          {state.phase === 'done' && (
            <>
              <p className="lc-summary" data-lc-count={inside.length}>
                {inside.length
                  ? <><b>{plural(inside.length, 'place')} to look at</b>{ranged ? ` in the chunks integrated (${ranged[0]}–${ranged[1]})` : ''}, worst first. Integrate would write these labels as they are. Click one to open its frame.</>
                  : <><b>Nothing found</b>{ranged ? ` in the chunks integrated (${ranged[0]}–${ranged[1]})` : ''}. This is no proof that the labels are right.</>}
              </p>
              {!inside.length && (
                <p className="lc-note" data-lc-limits="">
                  The check does not see swaps in which the flies jump further than they are apart, mistakes where no frame was saved,
                  or a label that is wrong in every saved frame.
                </p>
              )}
              {unsaved && <p className="lc-note">Changes not saved yet are not checked.</p>}
              {result.range_error && <p className="lc-note">The chunks of the ZT range could not be found ({result.range_error}): everything is listed.</p>}
              {result.untracked.length > 0 && <p className="lc-note">Saved frames in {plural(result.untracked.length, 'chunk')} without tracking ({result.untracked.slice(0, 6).join(', ')}{result.untracked.length > 6 ? '…' : ''}) could not be checked.</p>}
              {list(inside)}
              {outside.length > 0 && (
                <>
                  <button type="button" className="lc-fold" aria-expanded={showOutside} data-action="label-check-outside" onClick={() => setShowOutside((v) => !v)}>
                    {showOutside ? '▾' : '▸'} {plural(outside.length, 'place')} outside the ZT range (not integrated now)
                  </button>
                  {showOutside && list(outside)}
                </>
              )}
              {fine.length > 0 && (
                <>
                  <button type="button" className="lc-fold" aria-expanded={showFine} data-action="label-check-show-fine" onClick={() => setShowFine((v) => !v)}>
                    {showFine ? '▾' : '▸'} {plural(fine.length, 'place')} marked as fine
                  </button>
                  {showFine && list(fine)}
                </>
              )}
            </>
          )}
        </div>
        <footer className="lc-foot">
          {!running && <button type="button" onClick={() => check(true, false)} title="Read everything again">Check again</button>}
          <span className="spacer" />
          {mode === 'integrate' ? (
            <>
              <button type="button" className={inside.length && !running ? 'btn-primary' : undefined} onClick={onClose} data-action="label-check-cancel">
                {inside.length && !running ? 'Do not integrate yet' : 'Cancel'}
              </button>
              <button type="button" data-action="label-check-integrate" onClick={onIntegrate}
                      title={running ? 'Start Integrate now, without knowing whether the labels are right' : 'Start Integrate with the labels as they are'}>
                {running ? 'Integrate without the check' : inside.length || failed ? 'Integrate anyway' : 'Integrate'}
              </button>
            </>
          ) : <button type="button" onClick={onClose}>Close</button>}
        </footer>
      </section>
    </div>
  );
}
