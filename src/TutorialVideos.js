// TutorialVideos.js  —  "Video tutorials" section of the How to use tab.
//
// GET /api/tutorials lists the videos (tutorials.py on the server): each with its chapters and whether the
// server has the file. The file is a GitHub release asset the server downloads once by itself; until it is
// there this shows why (downloading with progress, failed with the reason and Try again) instead of a player.
// A chapter click moves the video to its time and plays it; the chapter being played is highlighted.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import api, { apiUrl } from './api';

const POLL_MS = 1500;

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const mb = (b) => `${(b / 1e6).toFixed(b >= 1e7 ? 0 : 1)} MB`;

function Missing({ tutorial, folder, retry }) {
  const d = tutorial.download;
  const file = tutorial.source.split('/').pop();
  if (d && d.state === 'downloading') {
    const pct = d.total ? Math.round((100 * d.done) / d.total) : 0;
    return (
      <div className="tut-missing" data-tutorial-state="downloading">
        <div>The server is downloading this video ({mb(d.done)} of {mb(d.total)}).</div>
        <div className="tut-bar"><div style={{ width: `${pct}%` }} /></div>
      </div>
    );
  }
  return (
    <div className="tut-missing" data-tutorial-state={d ? d.state : 'missing'}>
      <div><b>This video is not on this server.</b> The chapters below say what it covers.</div>
      {d && d.error && <div className="tut-error">The download from <code>{tutorial.source}</code> failed: {d.error}</div>}
      <div className="tut-hint">
        The server fetches it by itself ({mb(tutorial.bytes)}) when it can reach GitHub. Without internet, copy{' '}
        <code>{file}</code> into <code>{folder}</code> on the server.
      </div>
      <button onClick={retry} data-action="tutorial-download">Try again</button>
    </div>
  );
}

function Tutorial({ tutorial, folder, retry }) {
  const video = useRef(null);
  const [now, setNow] = useState(0);
  const chapters = tutorial.chapters;
  const current = chapters.reduce((k, c, i) => (now >= c.t ? i : k), 0);

  const go = (t) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = t;
    setNow(t);
    v.play().catch(() => {});    // autoplay refused: the time is set, the person presses play
  };

  return (
    <div className="tut" data-tutorial={tutorial.id}>
      <h3>{tutorial.title} <span className="tut-len">{clock(tutorial.seconds)}</span></h3>
      <p>{tutorial.description}</p>
      <div className="tut-body">
        <div className="tut-player">
          {tutorial.available
            ? <video ref={video} src={apiUrl(tutorial.url)} controls preload="metadata" playsInline
                     onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} data-tutorial-video />
            : <Missing tutorial={tutorial} folder={folder} retry={retry} />}
        </div>
        <ol className="tut-chapters">
          {chapters.map((c, i) => (
            <li key={c.t}>
              <button className={tutorial.available && i === current ? 'tut-on' : undefined}
                      disabled={!tutorial.available} onClick={() => go(c.t)} data-chapter={c.t}
                      title={tutorial.available ? `Play from ${clock(c.t)}` : 'The video is not on this server'}>
                <span className="tut-t">{clock(c.t)}</span><span>{c.title}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export default function TutorialVideos() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => api.get('/api/tutorials')
    .then((r) => { setData(r.data); setError(null); })
    .catch((e) => setError(e.response?.status === 404
      ? 'This server does not list tutorial videos (it is older than this page).'
      : `The list of videos could not be read: ${e.message}`)), []);

  useEffect(() => { load(); }, [load]);

  // poll while a download runs
  const downloading = (data?.tutorials || []).some((t) => t.download?.state === 'downloading');
  useEffect(() => {
    if (!downloading) return undefined;
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [downloading, load]);

  const retry = (id) => api.post(`/api/tutorials/${id}/download`).then(load).catch(load);

  if (error) return <p className="help-note" data-tutorial-state="unlisted">{error}</p>;
  if (!data) return <p className="tut-hint">Reading the list of videos…</p>;
  return data.tutorials.map((t) => <Tutorial key={t.id} tutorial={t} folder={data.folder} retry={() => retry(t.id)} />);
}
