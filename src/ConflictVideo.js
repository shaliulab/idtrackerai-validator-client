// "Video of doubtful scenes" of the Annotate tab (server: conflict_video.py): a video of the places the app's own checks doubt
// most, worst first, made on demand, and its player with the scenes beside it. Opening a scene's frame closes the dialog; opened
// again it is where it was.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import api, { apiUrl } from './api';
import { useConsole } from './MessageConsole';
import './ConflictVideo.css';

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const errorOf = (err) => err?.response?.data?.error || err?.message || String(err);
const POLL_MS = 1000;
const KINDS = {
  tables: ['tables', 'A name jumps in the tables (swap check of the QC tab)'],
  labels: ['saved labels', 'Check labels found it in the saved boxes'],
  merged: ['merged flies', 'Two flies were one blob and came apart: which is which?'],
  uncertain: ['uncertain', 'The proposal of these frames is uncertain'],
};
const at = {};             // experiment -> {id, t}: where the player was when it was closed
const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const minutes = (s) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);
const mb = (b) => (b < 1e9 ? `${Math.max(1, Math.round(b / 1e6))} MB` : `${(b / 1e9).toFixed(1)} GB`);
const ztText = (zt) => (zt == null ? null : `ZT ${zt.toFixed(2)}`);
const rangeText = (v) => (v.zt_start == null && v.zt_end == null ? (v.part ? 'validated part' : 'whole recording') : `ZT ${v.zt_start ?? 'start'}–${v.zt_end ?? 'end'}`);

function SceneRow({ s, current, experiment, onPlay, onOpen, onFine }) {
  return (
    <li className={`cv-scene${current ? ' cv-on' : ''}${s.fine ? ' cv-fine' : ''}`} data-cv-scene={s.n} data-cv-frame={s.frame}>
      <button type="button" className="cv-play" onClick={() => onPlay(s)} title="Play this scene" aria-current={current ? 'true' : undefined}>
        <span className="cv-line">
          <b className="cv-n">{s.n}</b>
          {s.flies.map((f, i) => <span key={f} className="cv-fly" title={s.labels[i] && s.labels[i] !== f ? `Fly ${f}: label ${s.labels[i]} in the Annotate tab, in this chunk` : undefined}><span className="qc-swatch" style={{ background: s.colours[i] }} />{f}</span>)}
          {s.flies.some((f, i) => s.labels[i] && s.labels[i] !== f) && <span className="qc-muted">({s.labels.map((l) => l || '?').join(', ')} in Annotate)</span>}
          {s.kinds.map((k) => <span key={k} className="cv-kind" title={KINDS[k]?.[1]}>{KINDS[k]?.[0] || k}</span>)}
          <span className="qc-muted">{clockOf(s.start)}</span>
        </span>
        <span className="cv-what">{s.what}</span>
        <span className="cv-sub">{s.likely} · {s.long}</span>
        {s.changed && <span className="cv-changed">Boxes were saved here since: the video shows them as they were.</span>}
      </button>
      <span className="cv-actions">
        <a href={`/?tab=annotate&experiment=${encodeURIComponent(experiment)}&frame=${s.frame}`} data-action="conflict-open"
           onClick={(e) => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); onOpen(s); } }}
           title="Open this frame in the Annotate tab (Ctrl+click: in a new tab)">
          Frame {s.frame.toLocaleString()}{s.zt != null ? ` · ${ztText(s.zt)}` : ''}
        </a>
        <label title="It is right as it is: not in the next videos (nor in Check labels) until the boxes there change">
          <input type="checkbox" checked={Boolean(s.fine)} data-action="conflict-fine" onChange={(e) => onFine(s, e.target.checked)} /> fine
        </label>
      </span>
    </li>
  );
}

export default function ConflictVideo({ experiment, zt0, unsaved, settle, onOpenFrame, onClose }) {
  const { log } = useConsole();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [job, setJob] = useState(null);
  const [stopping, setStopping] = useState(false);
  const [count, setCount] = useState(() => localStorage.getItem('fh-conflict-scenes') || '20');
  const [range, setRange] = useState(['', '']);
  const [chosen, setChosen] = useState(at[experiment]?.id || null);
  const [playing, setPlaying] = useState(null);     // n of the scene shown
  const [playError, setPlayError] = useState(null);
  const player = useRef(null);
  const box = useRef(null);
  const list = useRef(null);
  const fns = useRef({});
  fns.current = { onClose, log, settle };
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(() => api.get('/api/annotate/conflict_video', { params: { experiment } })
    .then((r) => { if (!alive.current) return null; const d = unwrap(r.data); setInfo(d); setJob(d.job); setError(null); return d; })
    .catch((err) => { if (alive.current) setError(errorOf(err)); return null; }), [experiment]);
  useEffect(() => { load(); }, [load]);

  // the video being made, also one started before the dialog was opened (or by somebody else)
  const jobId = job?.status === 'running' ? job.id : null;
  useEffect(() => {
    if (!jobId) return undefined;
    const timer = setInterval(() => {
      api.get(`/api/jobs/${jobId}`).then(async (r) => {
        const j = unwrap(r.data);
        if (!alive.current) return;
        if (j.status === 'running') { setJob(j); return; }
        clearInterval(timer);
        setStopping(false);
        const d = await load();
        if (j.status === 'done') {
          setChosen(j.result?.video || null);
          fns.current.log('success', `Video of ${j.result?.scenes} doubtful scenes made (${minutes(j.result?.seconds || 0)}, ${mb(j.result?.bytes || 0)})`);
        } else if (d) {
          setError(j.result?.stopped ? null : j.error);
          fns.current.log(j.result?.stopped ? 'info' : 'error', j.result?.stopped ? 'Video of doubtful scenes: stopped' : `Video of doubtful scenes: ${j.error}`);
        }
      }).catch((err) => { if (alive.current && err?.response?.status === 404) { clearInterval(timer); load(); } });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [jobId, load]);

  useEffect(() => {
    box.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape' && !document.fullscreenElement) { e.stopPropagation(); fns.current.onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const videos = info?.videos || [];
  const video = videos.find((v) => v.id === chosen) || videos[0] || null;
  const src = video && apiUrl(`/api/annotate/conflict_video/${encodeURIComponent(info.experiment)}/${video.id}.mp4`);
  const n = Math.min(Math.max(parseInt(count, 10) || 0, 0), info?.max_scenes || 100);
  const est = info?.estimate;
  const badRange = range.some((v) => v !== '' && Number.isNaN(Number(v))) || (range[0] !== '' && range[1] !== '' && Number(range[1]) <= Number(range[0]));

  const make = async () => {
    setError(null);
    try {
      localStorage.setItem('fh-conflict-scenes', String(n));
      await fns.current.settle();       // saves in flight: the boxes drawn are those saved when it starts
      const r = await api.post('/api/annotate/conflict_video', { experiment, scenes: n, zt_start: range[0], zt_end: range[1], zt0 });
      setJob(unwrap(r.data).job);
    } catch (err) {
      if (err?.response?.status === 409 && err.response.data?.job) setJob(err.response.data.job);
      else setError(errorOf(err));
    }
  };
  const stop = () => {
    setStopping(true);
    api.post('/api/annotate/conflict_video/stop', { experiment }).catch((err) => { setStopping(false); setError(errorOf(err)); });
  };
  const remove = () => {
    if (!window.confirm('Delete this video from the server?')) return;
    api.delete(`/api/annotate/conflict_video/${encodeURIComponent(info.experiment)}/${video.id}`)
      .then(() => { setChosen(null); load(); }).catch((err) => setError(errorOf(err)));
  };
  const play = (s) => {
    const v = player.current;
    if (!v) return;
    v.currentTime = s.start + 0.05;
    setPlaying(s.n);
    v.play()?.catch(() => {});
  };
  const open = (s) => { if (onOpenFrame(s.frame)) onClose(); };
  const fine = (s, value) => {
    const mark = (f) => setInfo((d) => d && ({ ...d, videos: d.videos.map((v) => (v.id !== video.id ? v
      : { ...v, scenes: v.scenes.map((q) => (q.n === s.n ? { ...q, fine: f } : q)) })) }));
    mark(value);
    api.post('/api/annotate/label_check/fine', { experiment, sigs: s.sigs, fine: value })
      .catch((err) => { mark(!value); log('error', `Mark as fine: ${errorOf(err)}`); });
  };
  const onTime = () => {
    const v = player.current;
    if (!v || !video) return;
    at[experiment] = { id: video.id, t: v.currentTime };
    const s = video.scenes.find((q) => v.currentTime < q.end) || video.scenes[video.scenes.length - 1];
    if (s && s.n !== playing) setPlaying(s.n);
  };
  const onLoaded = () => {
    const kept = at[experiment];
    if (kept && kept.id === video.id && kept.t > 0) player.current.currentTime = kept.t;
    else setPlaying(video.scenes[0]?.n || null);
  };
  useEffect(() => { setPlayError(null); setPlaying(null); }, [video?.id]);
  // keep the scene shown in view in its list (never scrolls the page or the dialog)
  useEffect(() => {
    const row = list.current?.querySelector('.cv-on');
    const room = list.current;
    if (!row || !room || room.scrollHeight <= room.clientHeight) return;
    const top = row.offsetTop - room.offsetTop;
    if (top < room.scrollTop || top + row.offsetHeight > room.scrollTop + room.clientHeight) room.scrollTop = top - 40;
  }, [playing]);
  const index = video ? video.scenes.findIndex((s) => s.n === playing) : -1;

  const running = job?.status === 'running';
  return (
    <div className="ae-overlay cv-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="card cv-dialog" role="dialog" aria-modal="true" aria-label="Video of doubtful scenes" tabIndex={-1} ref={box}
               data-conflict-video={running ? 'running' : info ? 'ready' : 'loading'}>
        <header className="card-header">
          <span>Video of doubtful scenes</span>
          <span className="ov-count">{info?.experiment}</span>
          <span className="spacer" />
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc). A video being made goes on" aria-label="Close">✕</button>
        </header>
        <div className="cv-body">
          {info?.cannot && <p className="cv-note">No video can be made here: {info.cannot}.</p>}
          {info && !info.cannot && !running && (
            <div className="cv-make">
              <label className="field">Scenes
                <input type="number" min={1} max={info.max_scenes} value={count} data-conflict="scenes" onChange={(e) => setCount(e.target.value)} />
              </label>
              <label className="field" title={`Only places in this ZT range (hours, ZT0 at ${zt0} as in the Annotate tab). Empty: the whole recording, or, once there are validated tables, the part they and the saved frames cover`}>ZT
                <input type="number" step={0.5} placeholder="start" value={range[0]} data-conflict="zt-start" onChange={(e) => setRange([e.target.value, range[1]])} />
                –
                <input type="number" step={0.5} placeholder="end" value={range[1]} data-conflict="zt-end" onChange={(e) => setRange([range[0], e.target.value])} />
              </label>
              <button type="button" className="btn-primary" disabled={!n || badRange} onClick={make} data-action="conflict-make">Make video</button>
              <span className="cv-expect" data-conflict="expected">
                {n ? `About ${minutes(n * est.scene_s)} of video, ${mb(n * est.scene_bytes)}; ready in about ${minutes(est.look_s + n * est.draw_s)}${est.from_before ? ' (as the last one here)' : ' or more'}.` : 'How many scenes?'}
              </span>
              {unsaved && <span className="cv-expect">Changes not saved yet are not in it.</span>}
            </div>
          )}
          {running && (
            <div className="cv-making" role="status">
              {job.items.map((item) => (
                <div key={item.name} className="cv-item">
                  <span>{item.name}</span>
                  <progress max={1} value={item.progress} />
                  <span className="qc-muted">{Math.round(100 * item.progress)}%</span>
                </div>
              ))}
              <button type="button" className="btn-danger" onClick={stop} disabled={stopping} data-action="conflict-stop">{stopping ? 'Stopping…' : '■ Stop'}</button>
              <span className="qc-muted">It goes on when this is closed, at low priority.</span>
            </div>
          )}
          {error && <div className="lc-failed" role="alert" data-conflict="error">{error}</div>}
          {!info && !error && <p className="cv-note">Loading…</p>}
          {info && !video && !running && !info.cannot && (
            <p className="cv-note">
              The video shows the places where a mistake is most likely and would last longest, worst first: possible swaps in the tables,
              what Check labels finds, flies that were one blob, uncertain proposals. It shows the boxes as they are now. Nothing is changed.
            </p>
          )}
          {video && (
            <>
              <div className="cv-head">
                {videos.length > 1 ? (
                  <select value={video.id} onChange={(e) => setChosen(e.target.value)} aria-label="Video">
                    {videos.map((v) => <option key={v.id} value={v.id}>{new Date(v.made * 1000).toLocaleString()} · {v.scenes.length} scenes · {rangeText(v)}{v.outdated ? ' · outdated' : ''}</option>)}
                  </select>
                ) : <span>Made {new Date(video.made * 1000).toLocaleString()} · {video.scenes.length} scenes · {rangeText(video)}</span>}
                <span className="qc-muted">{clockOf(video.seconds)} · {mb(video.bytes)}</span>
                <span className="spacer" />
                <a className="cv-button" href={`${src}?download=1`} download data-action="conflict-download">Download</a>
                <button type="button" onClick={remove} title="Delete this video from the server">Delete</button>
              </div>
              {video.outdated && <div className="cv-outdated" data-conflict="outdated"><b>Outdated:</b> {video.outdated}. The video shows how it was when it was made.</div>}
              <div className="cv-watch">
                <div className="cv-screen">
                  <video key={video.id} ref={player} src={src} controls playsInline preload="metadata" onTimeUpdate={onTime} onSeeked={onTime}
                         onLoadedMetadata={onLoaded} onError={() => setPlayError('The video cannot be played here: download it.')} />
                  <div className="cv-steps">
                    <button type="button" disabled={index <= 0} onClick={() => play(video.scenes[index - 1])} data-action="conflict-previous">◀ Previous scene</button>
                    <button type="button" disabled={index < 0} onClick={() => play(video.scenes[index])}>↻ Again</button>
                    <button type="button" disabled={index < 0 || index >= video.scenes.length - 1} onClick={() => play(video.scenes[index + 1])} data-action="conflict-next">Next scene ▶</button>
                  </div>
                  {playError && <div className="lc-failed" role="alert">{playError}</div>}
                </div>
                <ol className="cv-list" ref={list}>
                  {video.scenes.map((s) => (
                    <SceneRow key={s.n} s={s} current={s.n === playing} experiment={info.experiment}
                              onPlay={play} onOpen={open} onFine={fine} />
                  ))}
                </ol>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
