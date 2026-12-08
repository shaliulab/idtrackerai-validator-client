// Clips of the Leg movements and Flight tabs: is the event in the fly's movie? (server: clip_movies.py, POST /api/clips/status)
//
// Many flies have only a partial movie (movie/PARTIAL): a chunk never encoded plays a grey segment. The tab asks the server about
// the event shown and the next AHEAD ones of the sequence; the server encodes their missing chunks in the background (one job per
// chunk) and answers per event: ready / queued / encoding / missing / no_video (with the reason). The tab plays only a ready clip,
// says "encoding this clip…" meanwhile, and steps over the events without video (they stay unreviewed, counted in the queue line).
import { useEffect, useState } from 'react';
import api from './api';

export const AHEAD = 5;
export const clipKey = (e) => `${e.fly}|${e.start}|${e.end}`;
const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const waiting = (s) => s === 'queued' || s === 'encoding' || s === 'missing';

export const isNoVideo = (statuses, e) => Boolean(e) && statuses[clipKey(e)]?.state === 'no_video';

// statuses {clipKey: {state, reason, version, ...}} of every event asked about, kept across selections
export function useClipStatus(active, upcoming, pad) {
  const [statuses, setStatuses] = useState({});
  const sig = upcoming.map(clipKey).join('\n');
  useEffect(() => {
    if (!active || !upcoming.length) return undefined;
    let cancelled = false;
    let timer = null;
    const list = upcoming.map((e) => ({ fly: e.fly, start: e.start, end: e.end }));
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
