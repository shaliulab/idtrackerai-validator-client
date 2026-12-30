// Boxes left behind by their flies (server: stale_boxes.py): after "Copy region forward" a fly walked off and its box
// stayed, empty, in every frame copied to, while the tracker has the fly elsewhere without a name.
//
// `useStaleBoxes`: the stretches of the loaded experiment, read once when its scenes are there and again, chunk by
// chunk, after saves. `StaleBoxesLine` (above the scene list) says how many there are. `StaleBoxes` (dialog) repairs one
// stretch at a time: the person checks who is who in the frame before and in the frame after it (two ticks; a frame
// without complete boxes gets its names followed from the other one, or guessed, and they can be changed here), looks at
// the preview of every frame that would change, and accepts it. Nothing is written before "Accept"; the whole stretch is
// one batch, undone in one step. The two frames giving different names: nothing is repaired from them.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api, { apiUrl } from './api';
import { useConsole } from './MessageConsole';
import { chunksChanged, endsDiffer, mergeFound, notReady, rectOf, regionOf } from './staleRepair';
import './StaleBoxes.css';

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const errorOf = (err) => err?.response?.data?.error || err?.message || String(err);
const n = (x) => x.toLocaleString();
const s = (k, word) => `${n(k)} ${word}${k === 1 ? '' : 's'}`;
const EMPTY = { stretches: [], batches: [], scanning: false };
const PLAY_MS = 60;
const KIND = {
  saved: 'as saved',
  followed: 'boxes left behind here: names followed from the other frame',
  guess: 'boxes left behind here: names guessed from the nearest box, correct them if needed',
};

export function useStaleBoxes({ active, experiment, info, pending }) {
  const { log } = useConsole();
  const [state, setState] = useState(EMPTY);
  const seen = useRef(null);
  const run = useRef(0);
  useEffect(() => { seen.current = null; run.current += 1; setState(EMPTY); }, [experiment]);
  const annotated = info && info.n_animals > 1 && info.forExperiment === experiment ? info.annotated : null;
  const chunksize = info?.chunksize;
  useEffect(() => {
    if (!active || !annotated || !chunksize || pending) return undefined;
    const timer = setTimeout(async () => {
      const now = chunksChanged(annotated, chunksize, seen.current);
      seen.current = now.seen;
      if (!now.chunks.length) return;
      const me = run.current;
      let todo = now.chunks;
      setState((old) => ({ ...old, scanning: true }));
      try {
        while (todo.length) {
          const r = unwrap((await api.get('/api/annotate/stale_boxes', { params: { experiment, chunks: todo.join(',') } })).data);   // eslint-disable-line no-await-in-loop
          if (me !== run.current) return;
          const next = r.next == null ? [] : todo.slice(todo.indexOf(r.next));
          const asked = todo.filter((c) => !next.includes(c));
          setState((old) => ({ stretches: mergeFound(old.stretches, asked, r.stretches), batches: r.batches, scanning: next.length > 0 }));
          todo = next;
        }
      } catch (err) {
        if (me !== run.current) return;
        seen.current = null;            // asked again with the next save
        setState((old) => ({ ...old, scanning: false }));
        if (err?.response?.status !== 409) log('warn', `Boxes left behind: ${errorOf(err)}`);
      }
    }, seen.current ? 800 : 0);
    return () => clearTimeout(timer);
  }, [active, annotated, chunksize, pending, experiment, log]);
  return state;
}

const undoable = (batches) => batches.find((b) => !b.undone && b.kept > 0) || null;

export function StaleBoxesLine({ stale, onOpen }) {
  const { stretches, batches } = stale;
  const frames = stretches.reduce((k, x) => k + x.frames, 0);
  const last = undoable(batches);
  if (!stretches.length && !last) return null;
  return (
    <div className={`sb-line${stretches.length ? ' sb-warn' : ''}`} data-stale-line={stretches.length} data-stale-frames={frames}>
      {stretches.length
        ? <span title="Saved boxes that stayed where they were, empty, while their fly moved on (copied frames)">⚠ Boxes left behind by their flies in {s(frames, 'saved frame')} ({s(stretches.length, 'stretch').replace('stretchs', 'stretches')})</span>
        : <span className="qc-muted">Boxes put back in {s(last.frames, 'frame')} (batch {last.id})</span>}
      <button onClick={onOpen} data-action="stale-open" title="Check the frame before and after each stretch, preview the repair, accept it or not">
        {stretches.length ? 'Repair…' : 'Show / undo…'}
      </button>
    </div>
  );
}

// images of the last frames shown, so that playing back does not ask for them again
const images = new Map();
function useImage(fn) {
  const src = apiUrl(`/api/frame/${fn}`);
  const [, setLoaded] = useState(0);
  useEffect(() => {
    let live = true;
    if (!images.has(src)) {
      const im = new Image();
      im.src = src;
      images.set(src, im);
      while (images.size > 40) images.delete(images.keys().next().value);
    }
    const im = images.get(src);
    const done = () => { if (live) setLoaded((k) => k + 1); };
    if (!im.complete) { im.addEventListener('load', done); im.addEventListener('error', done); }
    return () => { live = false; im.removeEventListener('load', done); im.removeEventListener('error', done); };
  }, [src]);
  const im = images.get(src);
  return im?.complete && im.naturalWidth ? im : null;
}

// part of a frame: `boxes` thin, `bold` [{rect, label}] in the fly's colour, `left` rectangles (dashed: where the box was),
// joined to `bold` when they have the same label
function FrameView({ frame, region, boxes, bold, left, labelColor, size = 420, onReady }) {
  const img = useImage(frame);
  const canvas = useRef(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const R = typeof region === 'function' ? region([img.naturalWidth, img.naturalHeight]) : region;
    const k = (size * dpr) / Math.max(R.w, R.h);
    c.width = Math.round(R.w * k);
    c.height = Math.round(R.h * k);
    const g = c.getContext('2d');
    g.drawImage(img, R.x, R.y, R.w, R.h, 0, 0, c.width, c.height);
    const X = (x) => (x - R.x) * k;
    const Y = (y) => (y - R.y) * k;
    const font = Math.round(Math.max(11, size / 30) * dpr);
    const draw = (r, colour, width, dash = []) => {
      g.setLineDash(dash.map((d) => d * dpr));
      g.strokeStyle = colour;
      g.lineWidth = width * dpr;
      g.strokeRect(X(r[0]), Y(r[1]), (r[2] - r[0]) * k, (r[3] - r[1]) * k);
      g.setLineDash([]);
    };
    const name = (r, text, colour, big) => {
      g.font = `${big ? 'bold ' : ''}${big ? font : Math.round(font * 0.8)}px sans-serif`;
      const w = g.measureText(text).width + 6 * dpr;
      const h = (big ? font : Math.round(font * 0.8)) + 4 * dpr;
      const y = Math.max(h, Y(r[1]) - 2 * dpr);
      g.fillStyle = 'rgba(0, 0, 0, 0.7)';
      g.fillRect(X(r[0]), y - h, w, h);
      g.fillStyle = colour;
      g.fillText(text, X(r[0]) + 3 * dpr, y - 4 * dpr);
    };
    for (const b of boxes) {
      draw(rectOf(b), labelColor(b.label), 1);
      if (b.label) name(rectOf(b), b.label, labelColor(b.label));
    }
    for (const x of left) {
      draw(x.rect, 'rgba(0, 0, 0, 0.75)', 3.5);       // white dashes on black: seen on the light floor and on the dark flies
      draw(x.rect, '#ffffff', 2, [6, 5]);
      const to = bold.find((b) => b.label === x.label);
      if (to) {
        for (const [colour, width] of [['rgba(0, 0, 0, 0.6)', 3], ['#ffffff', 1.2]]) {
          g.beginPath();
          g.strokeStyle = colour;
          g.lineWidth = width * dpr;
          g.moveTo(X((x.rect[0] + x.rect[2]) / 2), Y((x.rect[1] + x.rect[3]) / 2));
          g.lineTo(X((to.rect[0] + to.rect[2]) / 2), Y((to.rect[1] + to.rect[3]) / 2));
          g.stroke();
        }
      }
    }
    for (const b of bold) {
      draw(b.rect, labelColor(b.label), 3);
      name(b.rect, b.label || '?', labelColor(b.label), true);
    }
    onReady?.();
  }, [img, region, boxes, bold, left, labelColor, size, onReady]);
  return (
    <div className="sb-view" data-stale-view={frame} data-ready={img ? '1' : '0'}>
      <canvas ref={canvas} />
      {!img && <span className="qc-muted sb-loading">Loading frame {n(frame)}…</span>}
    </div>
  );
}

const sameRect = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.6);

function End({ which, end, names, checked, onName, onCheck, onOpen, region, nAnimals, labelColor }) {
  const bold = useMemo(() => end.flies.map((f) => ({ rect: f.box, label: names[f.fragment] || '' })), [end, names]);
  const [left, boxes] = useMemo(() => {
    const concerned = new Set(end.flies.map((f) => f.label));
    const isLeft = (b) => b.label && concerned.has(b.label) && !end.flies.some((f) => sameRect(rectOf(b), f.box));
    return [end.boxes.filter(isLeft).map((b) => ({ rect: rectOf(b), label: b.label })),
      end.boxes.filter((b) => !isLeft(b) && !end.flies.some((f) => sameRect(rectOf(b), f.box)))];
  }, [end]);
  return (
    <div className="sb-end" data-stale-end={which} data-frame={end.frame} data-kind={end.kind}>
      <div className="sb-end-head">
        <b>{which === 0 ? 'Before' : 'After'}: frame {n(end.frame)}</b>
        <span className="qc-muted">{KIND[end.kind]}</span>
      </div>
      <FrameView frame={end.frame} region={region} boxes={boxes} bold={bold} left={left} labelColor={labelColor} />
      <div className="sb-names">
        {end.flies.map((f, i) => (end.kind === 'saved'
          ? <span key={f.fragment} className="sb-name"><i style={{ background: labelColor(names[f.fragment]) }} />fly <b>{names[f.fragment]}</b></span>
          : (
            <label key={f.fragment} className="sb-name">
              <i style={{ background: labelColor(names[f.fragment]) }} />fly
              <select value={names[f.fragment] || ''} onChange={(e) => onName(f.fragment, e.target.value)} data-stale-name={`${which}-${i}`}>
                <option value="">?</option>
                {Array.from({ length: nAnimals }, (_, k) => String(k + 1)).map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
          )))}
        <span className="spacer" />
        <button onClick={() => onOpen(end.frame)} data-action={`stale-editor-${which}`} title="Close this and open the frame in the editor, to look around it or to correct it">Open in editor</button>
      </div>
      <label className={`sb-check${checked ? ' on' : ''}`}>
        <input type="checkbox" checked={checked} onChange={(e) => onCheck(e.target.checked)} data-action={`stale-check-${which}`} />
        I checked frame {n(end.frame)}: each name is on the right fly
      </label>
    </div>
  );
}

function Preview({ preview, busy, labelColor, onAccept, onCancel }) {
  const { frames, skipped } = preview;
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(0);
  const region = useCallback((size) => regionOf(frames.flatMap((f) => f.moved.flatMap((m) => [m.from, m.to])), size), [frames]);
  const views = useMemo(() => frames.map((f) => ({
    frame: f.frame_number,
    bold: f.moved.map((m) => ({ rect: m.to, label: m.label })),
    left: f.moved.filter((m) => m.from).map((m) => ({ rect: m.from, label: m.label })),
    boxes: f.boxes.filter((b) => !f.moved.some((m) => m.label === b.label)),
  })), [frames]);
  const onReady = useCallback(() => setReady((x) => x + 1), []);
  useEffect(() => {
    if (!playing) return undefined;
    if (k >= frames.length - 1) { setPlaying(false); return undefined; }
    const t = setTimeout(() => setK((x) => Math.min(frames.length - 1, x + 1)), PLAY_MS);
    return () => clearTimeout(t);
  }, [playing, k, ready, frames.length]);      // the next one once this one is drawn (`ready`)
  useEffect(() => {
    const onKey = (e) => {
      if (['SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        setPlaying(false);
        setK((x) => Math.max(0, Math.min(frames.length - 1, x + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1))));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [frames.length]);
  const kept = Object.entries(skipped);
  if (!frames.length) {
    return (
      <div className="sb-preview" data-stale-preview={0}>
        <p>Nothing to put back{kept.length ? `: ${s(kept.length, 'frame')} keep their boxes (${kept[0][1][0]})` : ''}.</p>
        <button onClick={onCancel}>Back</button>
      </div>
    );
  }
  const at = [0, Math.floor((frames.length - 1) / 2), frames.length - 1];
  const v = views[k];
  return (
    <div className="sb-preview" data-stale-preview={frames.length} data-stale-shown={v.frame}>
      <div className="sb-preview-head">
        <b>Preview: {s(frames.length, 'frame')} would change</b>
        <span className="qc-muted">dashed: where the box was left; thick: where it goes. Nothing is saved yet.</span>
      </div>
      <div className="sb-preview-body">
        <div className="sb-main">
          <FrameView frame={v.frame} region={region} boxes={v.boxes} bold={v.bold} left={v.left} labelColor={labelColor} size={520} onReady={onReady} />
          <div className="sb-slider">
            <button onClick={() => { setPlaying(false); setK((x) => Math.max(0, x - 1)); }} disabled={k === 0} title="Frame before (←)">◀</button>
            <button onClick={() => { if (k >= frames.length - 1) setK(0); setPlaying((p) => !p); }} data-action="stale-play">{playing ? '❚❚' : '▶ Play'}</button>
            <button onClick={() => { setPlaying(false); setK((x) => Math.min(frames.length - 1, x + 1)); }} disabled={k >= frames.length - 1} title="Next frame (→)">▶</button>
            <input type="range" min={0} max={frames.length - 1} value={k} onChange={(e) => { setPlaying(false); setK(Number(e.target.value)); }} aria-label="Frame of the preview" data-stale-slider />
            <span>frame {n(v.frame)} ({k + 1} / {frames.length})</span>
          </div>
        </div>
        <div className="sb-thumbs">
          {at.map((i, j) => (
            <button key={j} className={i === k ? 'on' : undefined} onClick={() => { setPlaying(false); setK(i); }} data-stale-thumb={views[i].frame}>
              <FrameView frame={views[i].frame} region={region} boxes={views[i].boxes} bold={views[i].bold} left={views[i].left} labelColor={labelColor} size={150} />
              {['first', 'middle', 'last'][j]}
            </button>
          ))}
        </div>
      </div>
      {kept.length > 0 && (
        <details className="sb-kept" data-stale-skipped={kept.length}>
          <summary>{s(kept.length, 'frame')} keep{kept.length === 1 ? 's' : ''} a box as it is</summary>
          {kept.slice(0, 50).map(([fn, why]) => <div key={fn}>frame {n(Number(fn))}: {why.join('; ')}</div>)}
          {kept.length > 50 && <div>… and {n(kept.length - 50)} more</div>}
        </details>
      )}
      <div className="sb-actions">
        <button className="btn-primary" onClick={onAccept} disabled={busy} data-action="stale-accept">
          {busy ? 'Saving…' : `Accept: put the boxes back in ${s(frames.length, 'frame')}`}
        </button>
        <button onClick={onCancel} disabled={busy} data-action="stale-cancel">Do not change anything</button>
        <span className="qc-muted">Saved as yours in one step; ↶ Undo takes the whole stretch back.</span>
      </div>
    </div>
  );
}

const idOf = (x) => `${x.start}-${x.end}-${x.fragments.join('.')}`;

function Stretch({ stretch, experiment, nAnimals, labelColor, checks, unsavedIn, settle, onOpenFrame, onChanged }) {
  const { log } = useConsole();
  const id = `${experiment}|${idOf(stretch)}|${JSON.stringify(stretch.ends.map((e) => e.names))}`;
  const [names, setNames] = useState(() => checks.current.get(id)?.names || stretch.ends.map((e) => ({ ...e.names })));
  const [checked, setChecked] = useState(() => checks.current.get(id)?.checked || [false, false]);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { checks.current.set(id, { names, checked }); }, [checks, id, names, checked]);     // kept while a frame is opened in the editor
  const region = useCallback((size) => regionOf(stretch.ends.flatMap((e) => [
    ...e.flies.map((f) => f.box), ...e.boxes.filter((b) => stretch.labels.includes(b.label)).map(rectOf)]), size), [stretch]);
  const setName = (i, fragment, label) => {
    // an end without names of its own follows the other one
    const both = stretch.ends[1 - i].kind !== 'saved';
    setNames((old) => old.map((x, j) => (j === i || both ? { ...x, [fragment]: label } : x)));
    setChecked((old) => old.map((x, j) => (j === i || both ? false : x)));
    setError(null);
  };
  const frames = [stretch.start, stretch.end];
  const why = notReady(names, checked, frames.map(n), unsavedIn(stretch.start, stretch.end));
  const body = () => ({ experiment, start: stretch.start, end: stretch.end, ends: names });
  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      await settle();
      setPreview(unwrap((await api.post('/api/annotate/stale_boxes/preview', body())).data));
    } catch (err) { setError(errorOf(err)); } finally { setBusy(false); }
  };
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await settle();
      const r = unwrap((await api.post('/api/annotate/stale_boxes/apply', { ...body(), sig: preview.sig })).data);
      log('success', `Boxes ${r.labels.join(', ')} put back on their flies in ${s(r.frames.length, 'frame')} (${r.frames[0]}–${r.frames[r.frames.length - 1]}, batch ${r.batch})`);
      await onChanged(r);
    } catch (err) {
      setPreview(null);
      setError(errorOf(err));
    } finally { setBusy(false); }
  };
  const differ = endsDiffer(names[0], names[1]).length > 0;
  return (
    <div className="sb-stretch" data-stale-stretch={stretch.first}>
      <p className="sb-what">
        {stretch.labels.length === 1 ? `Box ${stretch.labels[0]} stayed` : `Boxes ${stretch.labels.join(', ')} stayed`} where {stretch.labels.length === 1 ? 'it was' : 'they were'} in
        {' '}{s(stretch.frames, 'saved frame')} ({n(stretch.first)}–{n(stretch.last)}) while the {stretch.fragments.length === 1 ? 'fly' : 'flies'} moved on.
        {stretch.stops[0] && ` Not followed before frame ${n(stretch.start)} (frame ${n(stretch.stops[0].frame)}: ${stretch.stops[0].why}).`}
        {stretch.stops[1] && ` Not followed after frame ${n(stretch.end)} (frame ${n(stretch.stops[1].frame)}: ${stretch.stops[1].why}).`}
      </p>
      {preview ? <Preview preview={preview} busy={busy} labelColor={labelColor} onAccept={accept} onCancel={() => setPreview(null)} /> : (
        <>
          <div className="sb-ends">
            {stretch.ends.map((end, i) => (
              <End key={i} which={i} end={end} names={names[i]} checked={checked[i]} region={region} nAnimals={nAnimals} labelColor={labelColor}
                   onName={(f, x) => setName(i, f, x)} onOpen={onOpenFrame}
                   onCheck={(v) => { setError(null); setChecked((old) => old.map((x, j) => (j === i ? v : x))); }} />
            ))}
          </div>
          <div className="sb-actions">
            <button className={why ? undefined : 'btn-primary'} onClick={ask} disabled={!!why || busy} data-action="stale-preview">
              {busy ? 'Making the preview…' : 'Preview the repair'}
            </button>
            <span className={differ ? 'sb-differ' : 'qc-muted'} data-stale-why={why || ''}>{why || 'Nothing is saved before you accept the preview.'}</span>
          </div>
        </>
      )}
      {error && <div className="lc-failed" data-stale-error>{error}</div>}
    </div>
  );
}

export function StaleBoxes({ experiment, stale, zt0, nAnimals, labelColor, checks, unsavedIn, settle, onOpenFrame, onChanged, onClose }) {
  const { log } = useConsole();
  const { stretches, batches, scanning } = stale;
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const selected = stretches.find((x) => idOf(x) === picked) || stretches[0] || null;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const undo = async (b) => {
    setBusy(true);
    try {
      await settle();
      const r = unwrap((await api.post(`/api/annotate/stale_boxes/${b.id}/undo`, { experiment })).data);
      log('success', `Repair ${b.id} undone: ${s(r.restored, 'frame')} back to the boxes saved before${r.kept ? `, ${r.kept} saved again since kept` : ''}`);
      await onChanged(r);
    } catch (err) { log('error', `Undo the repair: ${errorOf(err)}`); } finally { setBusy(false); }
  };
  return (
    <div className="ae-overlay lc-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="card sb-dialog" data-stale-dialog={stretches.length} role="dialog" aria-label="Boxes left behind">
        <header className="card-header">
          <span>Boxes left behind by their flies</span>
          <span className="ov-count">{scanning ? 'looking…' : stretches.length ? `${stretches.length} to look at` : 'none left'}</span>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} title="Close (Esc)" data-action="stale-close">✕</button>
        </header>
        <div className="sb-body">
          {stretches.length > 1 && (
            <div className="sb-list">
              {stretches.map((x) => (
                <button key={idOf(x)} className={x === selected ? 'on' : undefined} onClick={() => setPicked(idOf(x))} data-stale-row={x.first}>
                  <b>{n(x.first)}–{n(x.last)}</b>
                  <span>{x.clock != null ? `ZT ${(x.clock / 3600 - zt0).toFixed(2)} · ` : ''}box {x.labels.join(', ')} · {s(x.frames, 'frame')}{x.agree ? '' : ' · names differ'}</span>
                </button>
              ))}
            </div>
          )}
          <div className="sb-detail">
            {selected
              ? <Stretch key={`${idOf(selected)}|${JSON.stringify(selected.ends.map((e) => [e.kind, e.names]))}|${selected.frames}`} stretch={selected} experiment={experiment} nAnimals={nAnimals}
                         labelColor={labelColor} checks={checks} unsavedIn={unsavedIn} settle={settle} onOpenFrame={onOpenFrame} onChanged={onChanged} />
              : <p className="qc-muted">{scanning ? 'Looking through the saved frames…' : 'No box is left behind by its fly in the saved frames.'}</p>}
            {batches.length > 0 && (
              <div className="sb-batches">
                <div className="ae-sub">Repairs</div>
                {batches.map((b) => (
                  <div key={b.id} data-stale-batch={b.id} data-undone={b.undone ? '1' : '0'}>
                    <span>#{b.id} · {new Date(b.t * 1000).toLocaleString()} · {b.author} · box {(b.labels || []).join(', ')} in {s(b.frames, 'frame')} ({n(b.first)}–{n(b.last)})</span>
                    {b.undone ? <span className="qc-muted"> undone</span> : (
                      <button onClick={() => undo(b)} disabled={busy || !b.kept} data-action="stale-undo"
                              title={`Every frame of it goes back to its boxes from before${b.kept < b.frames ? `; ${b.frames - b.kept} saved again since are kept` : ''}`}>↶ Undo</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
