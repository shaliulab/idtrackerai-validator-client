// EthogramMovie.js  —  the Ethograms tab's movies made on demand (server: ethogram_movie.py)
//
// MovieBar: "Make movie" of the stretch shown (or of the selection, Shift+drag), at a speed (auto = at most 5 min of
// video), as a server job (progress here and in the console); the fly's movies still kept on the server (they are
// deleted a few days after they were made) as buttons. MoviePanel: the movie, played next to the ethogram, with the
// behaviour of the second at the cursor. Video time v shows movie time start + v × speed, which EthogramViewer uses
// to keep the ethogram's cursor on the video and to seek the video from the ethogram.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import api, { apiUrl } from './api';
import { useConsole } from './MessageConsole';
import { BEHAVIOR_STYLE, formatClock, formatDuration } from './EthogramTrack';

const API = '/api/ethogram';
const POLL_MS = 1000;

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const errorOf = (err) => err.response?.data?.error || err.message;

// movie time (s) -> what the ethogram shows: "ZT hh:mm:ss" when ZT0 is known, else the movie clock
const clockOf = (track, t) => (track?.zt0 != null ? `ZT ${formatClock(track.zt0 + t)}` : formatClock(t));

const leftFor = (expires) => {
  const s = expires - Date.now() / 1000;
  if (s <= 0) return 'expired';
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 2 * 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
};

// the stretch a new movie covers: the selection if there is one, else the window shown (within the ethogram)
export const movieRange = (track, view, selection) => {
  if (!track) return null;
  const [a, b] = selection && selection[1] - selection[0] >= 1
    ? [Math.min(...selection), Math.max(...selection)] : view;
  const start = Math.max(0, Math.floor(a));
  const end = Math.min(track.n, Math.ceil(b));
  return end > start ? { start, end, fromSelection: Boolean(selection && selection[1] - selection[0] >= 1) } : null;
};

const autoSpeed = (settings, seconds) => {
  const speeds = settings?.speeds || [1, 2, 4, 8, 16, 32, 64, 128];
  const target = settings?.target_video_s || 300;
  return speeds.find((s) => seconds / s <= target) || speeds[speeds.length - 1];
};

export function MovieBar({ fly, track, view, selection, active, movie, onMovie }) {
  const { log, trackJob } = useConsole();
  const [movies, setMovies] = useState([]);
  const [settings, setSettings] = useState(null);
  const [speed, setSpeed] = useState(() => { try { return localStorage.getItem('fh-ethogram-movie-speed') || 'auto'; } catch { return 'auto'; } });
  const [making, setMaking] = useState(null);       // { job, progress } while a movie is made
  const [error, setError] = useState(null);
  const flyRef = useRef(fly);
  flyRef.current = fly;

  useEffect(() => { try { localStorage.setItem('fh-ethogram-movie-speed', speed); } catch { /* ignore */ } }, [speed]);

  const refresh = useCallback(async () => {
    if (!fly) return;
    try {
      const { data } = await api.get(`${API}/${fly}/movies`);
      const d = unwrap(data);
      if (flyRef.current !== fly) return;
      setMovies(d.movies);
      setSettings(d.settings);
    } catch (err) {
      if (flyRef.current === fly) setMovies([]);
    }
  }, [fly]);

  useEffect(() => { setMaking(null); setError(null); setMovies([]); }, [fly]);
  useEffect(() => { if (active) refresh(); }, [active, refresh]);

  const range = movieRange(track, view, selection);
  const seconds = range ? range.end - range.start : 0;
  const maxRange = settings?.max_range_s ?? 6 * 3600;
  const minRange = settings?.min_range_s ?? 2;
  const effSpeed = speed === 'auto' ? autoSpeed(settings, seconds) : Number(speed);
  const tooLong = seconds > maxRange;
  const tooShort = seconds < minRange;

  const make = useCallback(async () => {
    if (!range || !fly) return;
    setError(null);
    const forFly = fly;
    try {
      const { data, status } = await api.post(`${API}/${fly}/movies`, { start: range.start, end: range.end, speed });
      const d = unwrap(data);
      if (status === 200) {
        log('info', `${fly}: movie of ${clockOf(track, d.movie.start)}–${clockOf(track, d.movie.end)} already made, reused`);
        onMovie(d.movie);
        refresh();
        return;
      }
      let job = d;
      setMaking({ job, progress: 0 });
      const console_ = trackJob(job);      // console entry and its progress bar
      while (job.status === 'running') {
        await new Promise((r) => setTimeout(r, POLL_MS));
        job = unwrap((await api.get(`/api/jobs/${job.id}`)).data);
        if (flyRef.current === forFly) setMaking({ job, progress: job.items[0]?.progress ?? 0 });
      }
      await console_;
      if (flyRef.current !== forFly) return;
      setMaking(null);
      if (job.status === 'failed') {
        setError(job.error);
        return;
      }
      onMovie(job.result.movie);
      refresh();
    } catch (err) {
      setMaking(null);
      setError(errorOf(err));
      log('error', `${forFly}: could not make the movie (${errorOf(err)})`);
    }
  }, [range, fly, speed, track, log, trackJob, onMovie, refresh]);

  if (!track) return null;
  return (
    <div className="eth-movie-bar" data-ethogram-movie-bar>
      <button
        className="btn-primary"
        onClick={make}
        disabled={!range || tooLong || tooShort || Boolean(making)}
        data-action="ethogram-make-movie"
        title={`Make a movie of this fly's single-fly crop over ${range?.fromSelection ? 'the selection' : 'the window shown'}, with the fly's number, the speed and the behaviour of each second written on it. Kept on the server ${settings ? `${Math.round(settings.max_age_h / 24 * 10) / 10} days` : 'a few days'}.`}
      >
        {making ? 'Making movie…' : '🎬 Make movie'}
      </button>
      <span className="eth-dim">
        of {range?.fromSelection ? 'the selection' : 'the window'}
        {range && <> {clockOf(track, range.start)}–{clockOf(track, range.end).replace(/^ZT /, "")} ({formatDuration(seconds)})</>}
      </span>
      <label className="field">
        speed
        <select value={speed} onChange={(e) => setSpeed(e.target.value)} data-ethogram-movie-speed>
          <option value="auto">auto ({autoSpeed(settings, seconds)}x)</option>
          {(settings?.speeds || [1, 2, 4, 8, 16, 32, 64, 128]).map((s) => <option key={s} value={String(s)}>{s}x</option>)}
        </select>
      </label>
      {range && !tooLong && !tooShort && <span className="eth-dim">≈ {formatDuration(seconds / effSpeed)} of video</span>}
      {tooLong && <span className="eth-warn">at most {formatDuration(maxRange)} at once: zoom in or select a stretch (Shift+drag)</span>}
      {tooShort && <span className="eth-warn">select at least {minRange} s</span>}
      {making && (
        <span className="eth-movie-progress" data-ethogram-movie-progress={Math.round((making.progress || 0) * 100)}>
          <span className="bar"><span style={{ width: `${Math.round((making.progress || 0) * 100)}%` }} /></span>
          {Math.round((making.progress || 0) * 100)} %
        </span>
      )}
      {error && <span className="eth-warn" data-ethogram-movie-error>{error}</span>}
      {movies.length > 0 && (
        <span className="eth-movie-list" data-ethogram-movie-list>
          {movies.map((m) => (
            <button
              key={m.key}
              className={movie?.key === m.key ? 'active' : ''}
              onClick={() => onMovie(movie?.key === m.key ? null : m)}
              data-movie-key={m.key}
              title={`Made ${new Date(m.made * 1000).toLocaleString()}, deleted from the server in ${leftFor(m.expires)}`}
            >
              {clockOf(track, m.start)}–{clockOf(track, m.end).replace(/^ZT /, '')} · {m.speed}x
            </button>
          ))}
        </span>
      )}
    </div>
  );
}

export function MoviePanel({ movie, videoRef, track, cursorT, onClose }) {
  const inside = cursorT != null && cursorT >= movie.start && cursorT <= movie.end;
  const second = cursorT != null ? Math.floor(cursorT) : null;
  const code = second != null && track && second >= 0 && second < track.n ? track.codes[second] : -1;
  const behavior = code >= 0 ? track.behaviors[code] : null;
  const style = behavior ? (BEHAVIOR_STYLE[behavior] || { label: behavior, color: '#888' }) : null;
  return (
    <div className="eth-movie card" data-ethogram-movie={movie.key}>
      <div className="eth-movie-head">
        <b>Movie</b>
        <span className="eth-dim">{clockOf(track, movie.start)}–{clockOf(track, movie.end).replace(/^ZT /, '')} · {movie.speed}x · single-fly crop</span>
        <span className="spacer" />
        <a href={apiUrl(`${movie.url}?download=1`)} title="Download the mp4" data-action="ethogram-movie-download">⤓</a>
        <button onClick={onClose} title="Close the movie (it stays on the server until it expires)" aria-label="Close">✕</button>
      </div>
      <video
        ref={videoRef}
        src={apiUrl(movie.url)}
        controls
        muted
        playsInline
        preload="auto"
        data-ethogram-movie-video
      />
      <div className="eth-movie-now" data-ethogram-movie-behavior={behavior || ''}>
        {style ? (
          <span className="eth-movie-chip" style={{ background: style.color }}>{style.label}</span>
        ) : (
          <span className="eth-movie-chip none">{cursorT == null ? '—' : 'no behaviour'}</span>
        )}
        {behavior && track.kind !== 'activity' && <span className="eth-dim">score {track.scores[second]} %</span>}
        <span className="spacer" />
        {cursorT != null && <span className="eth-movie-clock">{clockOf(track, cursorT)}</span>}
      </div>
      {!inside && cursorT != null && (
        <div className="eth-warn" data-ethogram-movie-outside>
          The cursor is outside this movie: click the ethogram between {clockOf(track, movie.start)} and {clockOf(track, movie.end)}, or make a movie here.
        </div>
      )}
      <div className="eth-dim eth-movie-foot">deleted from the server in {leftFor(movie.expires)}</div>
    </div>
  );
}
