// "Prepare scenes" card of the Annotate tab, under the annotate GUI: every experiment of more than one animal without
// flyhostel/validation/scene_qc.csv nor validated tables (GET /api/annotate/unprepared), one button each. A button starts the same job as
// the toolbar's Prepare scenes (POST /api/annotate/prepare), of that experiment, without loading it. Each experiment has
// its own job: only its own button is grayed. The list is read on its own (the tab does not wait for it), again every
// POLL_MS while something prepares, so an experiment leaves it when its scenes are there.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from './api';
import { useConsole } from './MessageConsole';
import { filterItems, isPreparing, jobOf, jobProgress, jobText, sizesOf } from './prepareList';

const POLL_MS = 4000;
const flat = (name) => (name || '').replace(/\//g, '_').replace(/_arenas_(\d+)$/, '_arena$1');

// jobs: {experiment: job} followed by the tab; prepared: bumped when one of them ends;
// onPrepare(experiment) → promise, resolved once the server answered
export default function PrepareScenes({ active, currentExperiment, jobs, prepared, onPrepare, onOpenExperiment }) {
  const { log } = useConsole();
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('fh-annotate-prepare-open') !== '0'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem('fh-annotate-prepare-open', open ? '1' : '0'); } catch { /* ignore */ } }, [open]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [size, setSize] = useState('');
  const [starting, setStarting] = useState(() => new Set());   // pressed, the server has not answered yet
  const [opening, setOpening] = useState(null);

  const asked = useRef(0);      // the answers can come in another order: only the latest request's is shown
  const fetchList = useCallback(async () => {
    asked.current += 1;
    const mine = asked.current;
    setLoading(true);
    try {
      const { data: d } = await api.get('/api/annotate/unprepared');
      if (mine === asked.current) { setData(d); setError(null); }
    } catch (err) {
      if (mine === asked.current) setError(err.response?.data?.error ?? err.message);
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  }, []);
  useEffect(() => { if (active) fetchList(); }, [active, prepared, fetchList]);

  const items = useMemo(() => data?.items || [], [data]);
  const preparing = items.filter((it) => isPreparing(it, jobs, starting));
  const polling = active && preparing.length > 0;
  useEffect(() => {
    if (!polling) return undefined;
    const timer = setTimeout(fetchList, POLL_MS);
    return () => clearTimeout(timer);
  }, [polling, data, error, fetchList]);

  const sizes = useMemo(() => sizesOf(items), [items]);
  // the size picked can leave the list with its last experiment
  const sizeShown = sizes.some(([n]) => String(n) === size) ? size : '';
  const shown = useMemo(() => filterItems(items, { text, size: sizeShown }), [items, text, sizeShown]);
  const loaded = flat(currentExperiment);

  const prepare = async (experiment) => {
    setStarting((old) => new Set(old).add(experiment));
    try { await onPrepare(experiment); } finally {
      setStarting((old) => { const next = new Set(old); next.delete(experiment); return next; });
      fetchList();
    }
  };
  const openOne = async (experiment) => {
    setOpening(experiment);
    try { await onOpenExperiment(experiment); } catch (err) { log('error', `Open ${experiment}: ${err.message}`); } finally { setOpening(null); }
  };

  return (
    <section className="card ps" data-prepare-list={data ? items.length : ''}>
      <header className="card-header vq-header" onClick={() => setOpen((o) => !o)}>
        <span>{open ? '▾' : '▸'} Prepare scenes</span>
        <span className="ov-count">
          {data ? `${items.length} of ${data.groups} group experiments to prepare` : error ? '' : 'Looking for experiments without scenes…'}
          {preparing.length ? ` · ${preparing.length} preparing` : ''}
        </span>
        <span className="spacer" />
        <span onClick={(e) => e.stopPropagation()} className="vq-actions">
          <button onClick={fetchList} disabled={loading} title="Look again for experiments without scenes">↻</button>
        </span>
      </header>
      {open && (
        <div className="vq-body">
          {error && <div className="sl-error">The list could not be read: {error}</div>}
          <div className="toolbar vq-filters">
            <label className="field">Find
              <input type="text" value={text} placeholder="FlyHostel1 2026-11" onChange={(e) => setText(e.target.value)} />
            </label>
            <label className="field">Animals
              <select value={sizeShown} onChange={(e) => setSize(e.target.value)}>
                <option value="">all</option>
                {sizes.map(([n, k]) => <option key={n} value={n}>{n}X ({k})</option>)}
              </select>
            </label>
            <span className="qc-muted">
              Experiments of more than one animal, not validated yet, whose scenes to check were never made. Several can prepare at once
              {data ? ` (${data.max_running} at a time, the others wait their turn)` : ''}.
            </span>
          </div>
          {preparing.length > 0 && (
            <div className="ps-running" role="status">
              {preparing.map((it) => <span key={it.experiment}><b className="mono">{it.experiment}</b> {jobText(jobOf(it, jobs)) || 'starting…'}</span>)}
            </div>
          )}
          <div className="ov-scroll ps-scroll">
            <table className="pe-table ov-table stack-narrow">
              <thead><tr><th>Experiment</th><th>Animals</th><th>Scenes</th><th /></tr></thead>
              <tbody>
                {shown.map((it) => {
                  const job = jobOf(it, jobs);
                  const busy = isPreparing(it, jobs, starting);
                  return (
                    <tr key={it.experiment} data-prepare-row={it.experiment} data-preparing={busy ? '1' : '0'}
                        className={it.experiment === loaded ? 'ov-loaded' : ''}>
                      <td className="mono">
                        {it.experiment}
                        {it.experiment === loaded && <span className="ov-badge ov-badge-loaded">loaded</span>}
                      </td>
                      <td className="qc-num">{it.n_animals}</td>
                      <td>
                        {busy ? (
                          <span className="ps-job">
                            <progress max={1} value={jobProgress(job)} />
                            {jobText(job?.status === 'running' ? job : null) || 'starting…'}
                          </span>
                        ) : job?.status === 'failed'
                          ? <span className="sl-error" title="The console has the end of its output">{jobText(job)}</span>
                          : <span className="qc-muted">not prepared</span>}
                      </td>
                      <td className="vq-row-actions">
                        <button className="btn-primary" data-action="prepare-one" disabled={busy} onClick={() => prepare(it.experiment)}
                                title={`Run make-identogram and auto-annotate-qc on ${it.experiment} in the background, as the Prepare scenes button does once it is loaded. Can take a long time on many flies`}>
                          {busy ? 'Preparing scenes…' : 'Prepare scenes'}
                        </button>
                        {it.experiment !== loaded && (
                          <button onClick={() => openOne(it.experiment)} disabled={!!opening} title="Load it in this tab">
                            {opening === it.experiment ? 'Loading…' : 'Open'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {data && !shown.length && (
                  <tr><td colSpan={4} className="qc-muted">{items.length ? 'Nothing here with these filters.' : 'Every group experiment has its scenes or is validated.'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
