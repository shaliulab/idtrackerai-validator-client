// Clips of the Leg movements and Flight tabs: is the event in the fly's movie? (server: clip_movies.py, POST /api/clips/status)
//
// Many flies have only a partial movie (movie/PARTIAL): a chunk never encoded plays a grey segment. The tab asks the server about
// the event shown and the next AHEAD ones of the sequence; the server encodes their missing chunks in the background (one job per
// chunk) and answers per event: ready / queued / encoding / missing / no_video (with the reason). The tab plays only a ready clip,
// says "encoding this clip…" meanwhile, and steps over the events without video (they stay unreviewed, counted in the queue line).
//
// useEventLoop plays one event of a fly's HLS movie in a loop (the Leg movements tab's player, also the Ethograms tab's leg events):
// the window [start - pad, end + pad] of movie time, at a speed, the seconds before the event played, fast or skipped.
// ClipBar draws that window with the event shaded and the playhead (Flight tab, Ethograms tab's leg events).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js/light';
import api, { apiUrl } from './api';
import { useElementSize } from './layout';

export const AHEAD = 5;
export const clipKey = (e) => `${e.fly}|${e.start}|${e.end}`;
const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const waiting = (s) => s === 'queued' || s === 'encoding' || s === 'missing';

// an event with its own frames (the deepethogram bouts' frame_start / frame_end): placed with them, not by mapping its ZT start
export const hasFrames = (e) => e?.frame_start != null && e?.frame_end != null;
const withFrames = (e) => (hasFrames(e) ? { frame_start: e.frame_start, frame_end: e.frame_end } : {});

export const isNoVideo = (statuses, e) => Boolean(e) && statuses[clipKey(e)]?.state === 'no_video';

// statuses {clipKey: {state, reason, version, ...}} of every event asked about, kept across selections
export function useClipStatus(active, upcoming, pad) {
  const [statuses, setStatuses] = useState({});
  const sig = upcoming.map(clipKey).join('\n');
  useEffect(() => {
    if (!active || !upcoming.length) return undefined;
    let cancelled = false;
    let timer = null;
    const list = upcoming.map((e) => ({ fly: e.fly, start: e.start, end: e.end, ...withFrames(e) }));
    const ask = async () => {
      try {
        const { data } = await api.post('/api/clips/status', { events: list, pad: Math.max(0, Number(pad) || 0), encode: true });
        if (cancelled) return;
        const rows = unwrap(data).events || [];
        setStatuses((prev) => {
          const next = { ...prev };
          rows.forEach((r, i) => { next[clipKey(list[i])] = r; });
          return next;
        });
        if (rows.some((r) => waiting(r.state))) timer = setTimeout(ask, 1500);
      } catch (err) {
        if (cancelled) return;
        if (err.response?.status === 404) {
          // a server without /api/clips: play every clip as before
          setStatuses((prev) => {
            const next = { ...prev };
            list.forEach((e) => { next[clipKey(e)] = { state: 'ready', version: null, fallback: true }; });
            return next;
          });
        } else {
          timer = setTimeout(ask, 3000);
        }
      }
    };
    ask();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active, sig, pad]);   // eslint-disable-line react-hooks/exhaustive-deps
  return statuses;
}

// the event shown and the next n of the order that are not known to have no video
export function upcomingOf(order, events, statuses, pos, n = AHEAD) {
  const out = [];
  if (pos < 0) return out;
  for (let q = pos; q < order.length && out.length <= n; q++) {
    const e = events[order[q]];
    if (!e) continue;
    if (q === pos || !isNoVideo(statuses, e)) out.push(e);
  }
  return out;
}

// first place from p going dir (1 / -1) whose event is not known to have no video and passes pred; null when none
export function stepPlace(order, events, statuses, p, dir, pred = null) {
  if (!dir) return p >= 0 && p < order.length ? p : null;
  for (let q = p; q >= 0 && q < order.length; q += dir) {
    const e = events[order[q]];
    if (!e || isNoVideo(statuses, e)) continue;
    if (!pred || pred(e)) return q;
  }
  return null;
}

// what to show over the video while the clip is not playable (null: play it)
export function clipMessage(status) {
  if (!status) return 'checking the video of this event…';
  switch (status.state) {
    case 'ready': return null;
    case 'encoding': return 'encoding this clip…';
    case 'queued':
    case 'missing': return 'encoding this clip… (waiting for an encoder)';
    case 'no_video': return `no video for this event${status.reason ? `: ${status.reason}` : ''}`;
    default: return status.state;
  }
}

// ── one event of a fly's movie, looped ──
// event {fly, start, end} (s since ZT0); ready: the clip is in the movie (useClipStatus), version: its movie.m3u8's (a new one
// reloads the stream); lead: 'play' | 'fast' (leadRate) | 'skip' the seconds before the event; onEnd: called when the window
// ends and loop is off (the video pauses there). Returns the <video> ref, the window {fly, m0, start, end, from, to} (movie s:
// m0 = the event's start; win is the same as state, for drawing), playT (s since ZT0 at the playhead), mediaError, startLoop
// (from the start of the window) and seekTo(zt).
export function useEventLoop({ active, event, pad, speed, loop, lead = 'play', leadRate = 2, ready, version = null, onEnd = null }) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const hlsFlyRef = useRef(null);
  const hlsVersionRef = useRef(null);
  const windowRef = useRef(null);
  const [win, setWin] = useState(null);
  const [playT, setPlayT] = useState(null);
  const [mediaError, setMediaError] = useState(null);
  const leadRef = useRef(lead);
  leadRef.current = lead;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const versionRef = useRef(version);
  versionRef.current = version;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const loopStart = useCallback((w) => (leadRef.current === 'skip' ? w.m0 : w.from), []);
  const rateAt = useCallback((w, t) => (leadRef.current === 'fast' && t < w.m0 ? Math.max(leadRate, speedRef.current) : speedRef.current),
    [leadRate]);
  const startLoop = useCallback(() => {
    const video = videoRef.current, w = windowRef.current;
    if (!video || !w) return;
    video.currentTime = Math.max(0, loopStart(w));
    video.playbackRate = rateAt(w, video.currentTime);
    video.play().catch(() => { /* autoplay refused: the user presses play */ });
  }, [loopStart, rateAt]);

  useEffect(() => {
    const video = videoRef.current;
    setMediaError(null);
    if (!active || !event || !video) return undefined;
    if (!ready) {   // encoding, or no video: clipMessage says which
      windowRef.current = null; setWin(null);
      video.pause();
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const params = hasFrames(event) ? { frame_number: event.frame_start } : { zt: event.start };
        const { data } = await api.get(`/api/ethogram/${event.fly}/locate`, { params });
        if (cancelled) return;
        const m0 = unwrap(data).movie_time;
        if (m0 == null) { setMediaError('cannot place the event in the movie'); return; }
        const w = { fly: event.fly, m0, start: event.start, end: event.end, from: m0 - pad, to: m0 + (event.end - event.start) + pad };
        windowRef.current = w; setWin(w);
        // the same movie as loaded (a chunk encoded since changes its version: load it again)
        const v = versionRef.current ?? null;
        if (hlsFlyRef.current === event.fly && hlsVersionRef.current === v && (hlsRef.current || video.src)) { startLoop(); return; }
        if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
        const src = apiUrl(`/api/ethogram/${event.fly}/movie/movie.m3u8${v ? `?v=${v}` : ''}`);
        hlsFlyRef.current = event.fly;
        hlsVersionRef.current = v;
        if (Hls.isSupported()) {
          const hls = new Hls({ startPosition: Math.max(0, leadRef.current === 'skip' ? m0 : m0 - pad) });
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
  }, [active, event?.fly, event?.start, event?.frame_start, pad, ready]);   // eslint-disable-line react-hooks/exhaustive-deps

  // the <video> may be unmounted (the panel closed): forget the stream then, so the next mount loads it again
  useEffect(() => () => {
    if (hlsRef.current) hlsRef.current.destroy();
    hlsRef.current = null; hlsFlyRef.current = null;
  }, []);
  useEffect(() => {
    const video = videoRef.current, w = windowRef.current;
    if (video) video.playbackRate = w ? rateAt(w, video.currentTime) : speed;
  }, [speed, lead, rateAt]);
  useEffect(() => { if (!active) videoRef.current?.pause(); }, [active]);

  // playhead and loop, every animation frame while shown
  useEffect(() => {
    if (!active) return undefined;
    let raf;
    const tick = () => {
      const video = videoRef.current, w = windowRef.current;
      if (video && w && w.fly === event?.fly) {
        const t = video.currentTime;
        if (!video.paused && t > w.to) {
          if (loop) video.currentTime = Math.max(0, loopStart(w));
          else { video.pause(); onEndRef.current?.(); }
        }
        // fast through the seconds before the event, then the chosen speed
        const rate = rateAt(w, video.currentTime);
        if (video.playbackRate !== rate) video.playbackRate = rate;
        setPlayT(w.start + (t - w.m0));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, loop, event?.fly, loopStart, rateAt]);

  const seekTo = useCallback((t) => {
    const video = videoRef.current, w = windowRef.current;
    if (video && w) video.currentTime = Math.max(0, w.m0 + (t - w.start));
  }, []);

  return { videoRef, windowRef, win, playT, mediaError, setMediaError, startLoop, seekTo };
}

// ── the loop of an event: the event shaded, the playhead; click or drag seeks (t in s since ZT0) ──
// prefix: of the data attributes (data-<prefix>-clipbar, -shade, -frame) the browser tests read
export function ClipBar({ win, playT, onSeek, fps, prefix = 'flight' }) {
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
  const frame = playT == null || !fps ? null : Math.round((playT - win.start) * fps);
  return (
    <div ref={setEl} className="fl-clipbar" {...{ [`data-${prefix}-clipbar`]: '' }}>
      <svg width={W} height={H} onPointerDown={seek} onPointerMove={seek} style={{ display: 'block', cursor: 'pointer', touchAction: 'none' }}>
        <rect x={0} y={6} width={W} height={H - 12} fill="var(--btn-bg)" stroke="var(--border)" />
        <rect x={x(win.start)} y={2} width={Math.max(3, x(win.end) - x(win.start))} height={H - 4}
              fill="var(--accent-soft)" stroke="var(--accent)" {...{ [`data-${prefix}-shade`]: '' }} />
        {playT != null && playT >= t0 && playT <= t1 && (
          <line x1={x(playT)} x2={x(playT)} y1={0} y2={H} stroke="var(--text)" strokeWidth={2} />
        )}
      </svg>
      <span className="fl-clip-readout" {...{ [`data-${prefix}-frame`]: frame ?? '' }}>
        {playT == null ? '' : `${playT - win.start >= 0 ? '+' : ''}${(playT - win.start).toFixed(3)} s${frame == null ? '' : ` · frame ${frame >= 0 ? '+' : ''}${frame}`}`}
      </span>
    </div>
  );
}
