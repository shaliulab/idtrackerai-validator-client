// ReviewTab.js  —  "Review clips" tab: go through a review set one item at a time, watch its clip, press OK or Not OK.
//
// A review set (server review_sets.py, imported once from a scan's results) is a list of items, each with a description (`facts`),
// a group (e.g. "New predictions needed" before "Hardly matters") and a clip the server draws on demand with the set's renderer:
// the proposed identity corrections of the swap scan (left the tables now, right after the correction: correction_clip.py) or the
// redone 12X single-fly crops (old crop | new crop | arena: crop_clip.py). A verdict (OK / Not OK, optional note) is saved per
// experiment with time and user (verdicts/<experiment>.jsonl and verdicts.csv of the set: what the next step reads); nothing else
// is written. Not tied to the loaded experiment.
//
// Keys (while the tab is shown, not while typing the note): O = OK, X = Not OK, ← / → or K / J = previous / next item shown,
// N = next not reviewed, Space = play / pause, R = from the start. Choices kept per browser (fh-review-*), filters per set.
// Link: ?tab=review&set=<id>&item=<id>.

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import api, { apiUrl } from './api';
import { useConsole } from './MessageConsole';
import './ReviewTab.css';

const POLL_MS = 1500;
const STACKED = '(max-width: 1100px)';   // as ReviewTab.css: the list goes below the clip
const STATUS = [
  { id: 'all', label: 'All' },
  { id: 'none', label: 'To review' },
  { id: 'ok', label: 'OK' },
  { id: 'not_ok', label: 'Not OK' },
];
const VERDICT_LABEL = { ok: 'OK', not_ok: 'Not OK' };

const stored = (key, fallback) => {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : JSON.parse(v);
  } catch (e) {
    return fallback;
  }
};
const store = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (e) { /* private window */ }
};
const short = (flat) => {
  const m = /^FlyHostel(\d+)_(\d+X)_(\d{4}-\d{2}-\d{2})_(\d{2})/.exec(flat || '');
  return m ? `FH${m[1]} ${m[2]} ${m[3]}${flat.match(/_arena\d+$/)?.[0]?.replace('_', ' ') ?? ''}` : flat;
};
const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
};
const statusOf = (item) => item.verdict?.verdict || 'none';
const enc = encodeURIComponent;

function Badge({ verdict }) {
  const v = verdict || 'none';
  return <span className={`rv-badge rv-${v}`}>{VERDICT_LABEL[v] || 'to review'}</span>;
}

function Progress({ counts, total, label }) {
  const done = counts.ok + counts.not_ok;
  return (
    <div className="rv-progress" data-rv-progress={`${done}/${total}`}>
      <div className="rv-progress-text"><b>{done} of {total}</b> {label || 'reviewed'}
        <span className="rv-sub"> · <span className="rv-ok-text">{counts.ok} OK</span> · <span className="rv-not_ok-text">{counts.not_ok} Not OK</span></span>
      </div>
      <div className="rv-bar" aria-hidden="true">
        <span className="rv-bar-ok" style={{ width: `${total ? (100 * counts.ok) / total : 0}%` }} />
        <span className="rv-bar-bad" style={{ width: `${total ? (100 * counts.not_ok) / total : 0}%` }} />
      </div>
    </div>
  );
}

function Clip({ setId, item, onMake, videoRef }) {
  const clip = item.clip;
  const job = item.making;
  const mine = job?.items?.find((it) => it.name === `item ${item.id}`);
  const progress = mine?.progress ?? 0;
  const waiting = mine?.status === 'pending';
  if (clip && !clip.outdated) {
    return (
      <div className="rv-video">
        <video
          key={clip.id || clip.made}
          ref={videoRef}
          src={apiUrl(`/api/review_sets/${enc(setId)}/clip/${enc(item.id)}.mp4?v=${clip.key}`)}
          controls
          playsInline
          muted
          autoPlay
          preload="auto"
          data-rv-video={item.id}
        />
      </div>
    );
  }
  return (
    <div className="rv-video rv-video-empty">
      {job ? (
        <div className="rv-making" data-rv-making={item.id}>
          <div>{waiting ? 'Waiting for the clip before it…' : `Drawing the clip… ${Math.round(progress * 100)} %`}</div>
          <progress max="1" value={waiting ? undefined : progress} />
          <div className="rv-sub">10–40 s a clip, on the server</div>
        </div>
      ) : (
        <div className="rv-making">
          <div>{clip?.outdated ? 'The item changed since its clip was made.' : 'No clip of this item yet.'}</div>
          <button type="button" className="primary" onClick={() => onMake([item.id], Boolean(clip?.outdated))}
            data-action="rv-make-clip">Make the clip</button>
        </div>
      )}
    </div>
  );
}

export default function ReviewTab({ active, request }) {
  const { log, trackJob } = useConsole();
  const [sets, setSets] = useState(null);
  const [setId, setSetId] = useState(() => stored('fh-review-set', null));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState(() => stored('fh-review-filters', {}));   // set -> {experiment, status, group}
  const [advance, setAdvance] = useState(() => stored('fh-review-advance', true));
  const [current, setCurrent] = useState(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState(null);
  const videoRef = useRef(null);
  const asked = useRef(new Set());
  const listRef = useRef(null);
  const wanted = useRef(null);     // the item a link asks for

  const f = filters[setId] || {};
  const experiment = f.experiment || 'all';
  const status = f.status || 'all';
  const group = f.group || 'all';
  const setFilter = (k, v) => setFilters((old) => ({ ...old, [setId]: { ...(old[setId] || {}), [k]: v } }));

  useEffect(() => store('fh-review-filters', filters), [filters]);
  useEffect(() => store('fh-review-advance', advance), [advance]);
  useEffect(() => { if (setId) store('fh-review-set', setId); }, [setId]);

  useEffect(() => {
    if (!request) return;
    if (request.set) { setSetId(request.set); setSets(null); }   // a set made since the list was read (lasting swaps): list again
    if (request.item) wanted.current = request.item;
  }, [request]);

  const loadSets = useCallback(async () => {
    try {
      const { data: d } = await api.get('/api/review_sets');
      setSets(d);
      setSetId((s) => (s && d.sets.some((x) => x.id === s) ? s : d.sets[0]?.id ?? null));
    } catch (err) {
      setError(err.response?.data?.error ?? err.message);
    }
  }, []);
  useEffect(() => { if (active && sets === null) loadSets(); }, [active, sets, loadSets]);

  const setRef = useRef(setId);
  setRef.current = setId;
  const load = useCallback(async () => {
    if (!setId) return null;
    try {
      const { data: d } = await api.get(`/api/review_sets/${enc(setId)}`);
      if (setRef.current !== setId) return null;     // another set was chosen meanwhile: its answer must not be replaced
      setData(d);
      setError(null);
      return d;
    } catch (err) {
      if (setRef.current === setId) setError(err.response?.data?.error ?? err.message);
      return null;
    }
  }, [setId]);
  useEffect(() => { if (active) load(); }, [active, load]);
  useEffect(() => { setCurrent(null); setHistory(null); }, [setId]);

  const making = data?.items?.some((s) => s.making);
  useEffect(() => {
    if (!active || !making) return undefined;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [active, making, load]);

  const ready = data && data.id === setId;
  const items = useMemo(() => (ready ? data.items : []), [ready, data]);
  const groups = useMemo(() => (ready ? data.groups || [] : []), [ready, data]);
  const groupTitle = useMemo(() => Object.fromEntries(groups.map((g) => [g.id, g.title])), [groups]);
  const experiments = useMemo(() => {
    const out = new Map();
    items.forEach((s) => {
      const e = out.get(s.experiment) || { n: 0, todo: 0 };
      e.n += 1;
      if (!s.verdict?.verdict) e.todo += 1;
      out.set(s.experiment, e);
    });
    return out;
  }, [items]);
  const scope = useMemo(() => items.filter((s) => (experiment === 'all' || s.experiment === experiment)
    && (group === 'all' || s.group === group)), [items, experiment, group]);
  const shown = useMemo(() => scope.filter((s) => status === 'all' || statusOf(s) === status), [scope, status]);
  const countsOf = (list) => {
    const c = { ok: 0, not_ok: 0, none: 0 };
    list.forEach((s) => { c[statusOf(s)] += 1; });
    return c;
  };
  const counts = useMemo(() => countsOf(scope), [scope]);
  const allCounts = useMemo(() => countsOf(items), [items]);
  const item = useMemo(() => items.find((s) => s.id === current) || null, [items, current]);

  // the item a link asks for, else the first not reviewed shown
  useEffect(() => {
    if (!ready) return;
    if (wanted.current && items.some((s) => s.id === wanted.current)) {
      setFilters((old) => ({ ...old, [setId]: {} }));
      setCurrent(wanted.current);
      wanted.current = null;
      return;
    }
    if (current && items.some((s) => s.id === current)) return;
    const first = shown.find((s) => !s.verdict?.verdict) || shown[0];
    if (first) setCurrent(first.id);
  }, [ready, items, current, shown, setId]);

  useEffect(() => {
    setNote(item?.verdict?.note || '');
    setHistory(null);
  }, [item?.id, item?.verdict?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  // back up to the clip when the page was scrolled past it (the note box); wide: the list beside it scrolls to the item
  const reviewRef = useRef(null);
  useEffect(() => {
    if (!current) return;
    const card = reviewRef.current;
    if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
    if (window.matchMedia(STACKED).matches) return;
    const row = listRef.current?.querySelector(`[data-rv-item="${CSS.escape(current)}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const makeClips = useCallback(async (ids, force = false) => {
    if (!setId || !ids.length) return;
    try {
      const res = await api.post(`/api/review_sets/${enc(setId)}/clips`, { items: ids, force });
      if (res.status === 202 && res.data.job) {
        await load();
        if (ids.length > 2) trackJob(res.data.job);
      }
    } catch (err) {
      log('error', `Clips: ${err.response?.data?.error ?? err.message}`);
    }
  }, [setId, load, log, trackJob]);

  // on demand: the clip of the item opened, and of the next one shown, when missing
  useEffect(() => {
    if (!active || !item || !ready) return;
    const i = shown.findIndex((s) => s.id === item.id);
    const want = [item, shown[i + 1]].filter((s) => s && !s.making && (!s.clip || s.clip.outdated)
      && !asked.current.has(`${setId}|${s.id}|${s.clip?.key ?? ''}`));
    if (!want.length) return;
    want.forEach((s) => asked.current.add(`${setId}|${s.id}|${s.clip?.key ?? ''}`));
    makeClips(want.map((s) => s.id), want.some((s) => s.clip?.outdated));
  }, [active, item, shown, ready, setId, makeClips]);

  const go = useCallback((delta) => {
    if (!shown.length) return;
    const i = shown.findIndex((s) => s.id === current);
    const j = i < 0 ? 0 : Math.min(shown.length - 1, Math.max(0, i + delta));
    setCurrent(shown[j].id);
  }, [shown, current]);
  const nextTodo = useCallback((list = scope, from = current) => {
    const i = list.findIndex((s) => s.id === from);
    const after = [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))].find((s) => !s.verdict?.verdict);
    if (after) setCurrent(after.id);
    return after;
  }, [scope, current]);

  const save = useCallback(async (verdict) => {
    if (!item || saving) return;
    setSaving(true);
    try {
      const { data: d } = await api.post(`/api/review_sets/${enc(setId)}/verdict`, {
        item: item.id, verdict, note: verdict ? note : '', clip: item.clip?.id ?? null,      // clearing drops the note too
      });
      const next = data.items.map((s) => (s.id === item.id ? d.item : s));
      setData((old) => (old && old.id === setId      // a poll may have answered meanwhile: change only this item
        ? { ...old, items: old.items.map((s) => (s.id === item.id ? d.item : s)), counts: d.counts } : old));
      if (!verdict) setNote('');
      log('success', `${data.title}: ${item.title || item.id} ${verdict ? VERDICT_LABEL[verdict] : 'verdict cleared'}${verdict && note ? ' (with a note)' : ''}`);
      if (verdict && advance) {
        const list = next.filter((s) => (experiment === 'all' || s.experiment === experiment) && (group === 'all' || s.group === group));
        const k = list.findIndex((s) => s.id === item.id);
        const after = [...list.slice(k + 1), ...list.slice(0, Math.max(0, k))].find((s) => !s.verdict?.verdict);
        if (after) setCurrent(after.id);
      }
    } catch (err) {
      log('error', `Verdict not saved: ${err.response?.data?.error ?? err.message}`);
    } finally {
      setSaving(false);
    }
  }, [item, saving, setId, note, log, advance, experiment, group, data]);

  const showHistory = useCallback(async () => {
    if (history) { setHistory(null); return; }
    try {
      const { data: d } = await api.get(`/api/review_sets/${enc(setId)}/history`, { params: { item: item.id } });
      setHistory(d.lines);
    } catch (err) {
      log('error', err.response?.data?.error ?? err.message);
    }
  }, [history, setId, item, log]);

  const keys = useRef({});
  keys.current = { save, go, nextTodo, active };
  useEffect(() => {
    const onKey = (e) => {
      const k = keys.current;
      if (!k.active || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'checkbox') || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const v = videoRef.current;
      const key = e.key;
      if (key === 'o' || key === 'O') k.save('ok');
      else if (key === 'x' || key === 'X') k.save('not_ok');
      else if (key === 'ArrowRight' || key === 'j') k.go(1);
      else if (key === 'ArrowLeft' || key === 'k') k.go(-1);
      else if (key === 'n') k.nextTodo();
      else if (key === ' ' && v && t?.tagName !== 'VIDEO' && t?.tagName !== 'BUTTON') { if (v.paused) v.play(); else v.pause(); }
      else if ((key === 'r' || key === 'R') && v) { v.currentTime = 0; v.play(); }
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!active && !data) return null;
  if (sets && !sets.sets.length) {
    return (
      <div className="rv-tab">
        <div className="card rv-empty">
          <h3>No review set imported yet</h3>
          <p>Import one on the server, e.g.:</p>
          <pre>python -m idtrackerai_validator_server.review_sets import-swaps18{'\n'}python -m idtrackerai_validator_server.review_sets import-crops12x</pre>
          <p className="rv-sub">Sets are kept in {sets.folder}.</p>
        </div>
      </div>
    );
  }
  const base = setId ? `/api/review_sets/${enc(setId)}` : '';
  const i = shown.findIndex((s) => s.id === current);
  const filtered = experiment !== 'all' || group !== 'all';
  const missing = shown.filter((s) => !s.making && (!s.clip || s.clip.outdated));

  // the list, with a header before each group
  const rows = [];
  let lastGroup = null;
  shown.forEach((s) => {
    if (groups.length && s.group !== lastGroup) {
      lastGroup = s.group;
      const g = groups.find((x) => x.id === s.group);
      const inGroup = scope.filter((x) => x.group === s.group);
      const c = countsOf(inGroup);
      rows.push(
        <li key={`g-${s.group}`} className="rv-group" data-rv-group={s.group}>
          <b>{g?.title || s.group}</b> <span className="rv-sub">{c.ok + c.not_ok} of {inGroup.length} reviewed</span>
          {g?.description && <div className="rv-sub">{g.description}</div>}
        </li>,
      );
    }
    rows.push(
      <li key={s.id}>
        <button type="button" className={`rv-row${s.id === current ? ' rv-on' : ''}`} onClick={() => setCurrent(s.id)}
          data-rv-item={s.id} data-rv-status-of={statusOf(s)}>
          <span className="rv-row-top">
            <b className={s.alarm ? 'rv-alarm-title' : ''}>{s.title || s.id}</b>
            <span className="rv-sub">{short(s.experiment)}</span>
            <span className="rv-grow" />
            <span className={`rv-dot${s.clip && !s.clip.outdated ? ' rv-dot-ready' : s.making ? ' rv-dot-making' : ''}`}
              title={s.clip && !s.clip.outdated ? 'clip ready' : s.making ? 'clip being made' : 'no clip yet'} />
            <Badge verdict={s.verdict?.verdict} />
          </span>
          <span className="rv-row-what">{s.summary}</span>
          {s.verdict?.note && <span className="rv-row-note">“{s.verdict.note}”</span>}
        </button>
      </li>,
    );
  });

  return (
    <div className="rv-tab" data-review={setId || ''}>
      <div className="card rv-toolbar">
        <div className="rv-tools">
          <label className="field">Review set
            <select value={setId || ''} onChange={(e) => setSetId(e.target.value)} data-rv-set>
              {(sets?.sets || []).map((s) => (
                <option key={s.id} value={s.id}>{s.title} — {s.counts.ok + s.counts.not_ok} of {s.items} reviewed</option>
              ))}
            </select>
          </label>
          {groups.length > 1 && (
            <label className="field">Group
              <select value={group} onChange={(e) => setFilter('group', e.target.value)} data-rv-group-filter>
                <option value="all">All groups</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
              </select>
            </label>
          )}
          <label className="field">Experiment
            <select value={experiment} onChange={(e) => setFilter('experiment', e.target.value)} data-rv-experiment>
              <option value="all">All {experiments.size} experiments</option>
              {[...experiments.entries()].map(([e, c]) => (
                <option key={e} value={e}>{short(e)} — {c.n} item{c.n === 1 ? '' : 's'}{c.todo ? `, ${c.todo} to review` : ', done'}</option>
              ))}
            </select>
          </label>
          <div className="rv-status" role="group" aria-label="Status">
            {STATUS.map((s) => (
              <button key={s.id} type="button" className={status === s.id ? 'primary' : ''} onClick={() => setFilter('status', s.id)}
                data-rv-status={s.id}>
                {s.label}{s.id !== 'all' ? ` ${counts[s.id]}` : ''}
              </button>
            ))}
          </div>
        </div>
        {ready && <Progress counts={allCounts} total={items.length} />}
        {ready && filtered && <div className="rv-sub" data-rv-progress-shown={`${counts.ok + counts.not_ok}/${scope.length}`}>
          {counts.ok + counts.not_ok} of {scope.length} reviewed in the {group !== 'all' ? `group “${groupTitle[group]}”` : ''}
          {group !== 'all' && experiment !== 'all' ? ' and ' : ''}{experiment !== 'all' ? short(experiment) : ''}</div>}
        <div className="rv-tools rv-tools-2">
          <button type="button" onClick={() => makeClips(missing.map((s) => s.id))} disabled={!missing.length}
            title="Draw every missing clip of the items shown now, one after another, so they are ready" data-action="rv-make-all">
            Make all clips shown ({missing.length})
          </button>
          {setId && <a className="rv-link" href={apiUrl(`${base}/verdicts.csv`)} download>verdicts.csv</a>}
          {(ready ? data.docs || [] : []).map((d) => (
            <a key={d} className="rv-link" href={apiUrl(`${base}/file/docs/${d.split('/').pop()}`)} target="_blank" rel="noreferrer">{d.split('/').pop()}</a>
          ))}
          <label className="rv-check" title="After OK / Not OK, open the next item not reviewed">
            <input type="checkbox" checked={advance} onChange={(e) => setAdvance(e.target.checked)} /> next after a verdict
          </label>
        </div>
        {ready && data.description && <p className="rv-sub rv-desc">{data.description}</p>}
        {error && <p className="rv-error">{error}</p>}
      </div>

      <div className="rv-main">
        <section className="card rv-review" ref={reviewRef} data-rv-current={item?.id || ''}>
          {!item ? <p className="rv-sub" style={{ padding: 12 }}>{ready ? 'Nothing matches the filters.' : 'Loading…'}</p> : (
            <>
              <div className="rv-head">
                <div className="rv-title">
                  <span className={`rv-number${item.alarm ? ' rv-alarm-title' : ''}`}>{item.title || item.id}</span>
                  <Badge verdict={item.verdict?.verdict} />
                  {item.group && groups.length > 1 && <span className="rv-sub">{groupTitle[item.group]}</span>}
                </div>
                <div className="rv-nav">
                  <button type="button" onClick={() => go(-1)} disabled={i <= 0} title="Previous item shown (← or K)" aria-label="Previous">◀</button>
                  <span className="rv-sub">{i + 1} / {shown.length}</span>
                  <button type="button" onClick={() => go(1)} disabled={i < 0 || i >= shown.length - 1} title="Next item shown (→ or J)" aria-label="Next">▶</button>
                  <button type="button" onClick={() => nextTodo()} disabled={!counts.none} title="Next item not reviewed (N)">Next to review</button>
                </div>
              </div>
              <div className="rv-where">
                <span title={item.experiment}>{item.experiment}</span>
                <span>frame <b>{item.frame}</b></span>
                <a className="rv-link" href={`/?tab=group_viewer&experiment=${enc(item.experiment)}&frame=${item.frame}`}
                  target="_blank" rel="noreferrer" title="Opens the Group viewer in a new window: this loads the experiment on the server">Group viewer ↗</a>
              </div>
              <Clip setId={setId} item={item} onMake={makeClips} videoRef={videoRef} />
              <dl className="rv-facts">
                {(item.facts || []).map(([k, v], n) => (
                  <React.Fragment key={k + n}>
                    <dt>{k}</dt>
                    <dd className={/NOT KNOWN|UNDECIDED/.test(v || '') ? 'rv-alarm' : ''}>{v}</dd>
                  </React.Fragment>
                ))}
              </dl>
              {item.images?.length > 0 && (
                <div className="rv-images">
                  {item.images.map((p) => {
                    const name = p.split('/').pop();
                    const url = apiUrl(`${base}/file/images/${name}`);
                    return <a key={p} href={url} target="_blank" rel="noreferrer" title={name}><img src={url} alt={name} loading="lazy" /></a>;
                  })}
                </div>
              )}
              <div className="rv-verdict">
                {data.question && <div className="rv-question">{data.question}</div>}
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={4000}
                  placeholder="Note (optional): what you saw, why Not OK…" data-rv-note />
                <div className="rv-buttons">
                  <button type="button" className={`rv-ok-btn${item.verdict?.verdict === 'ok' ? ' rv-chosen' : ''}`} onClick={() => save('ok')}
                    disabled={saving} title={`OK: ${data.ok_means || 'right'} (O)`} data-action="rv-ok">✓ OK</button>
                  <button type="button" className={`rv-notok-btn${item.verdict?.verdict === 'not_ok' ? ' rv-chosen' : ''}`}
                    onClick={() => save('not_ok')} disabled={saving} title={`Not OK: ${data.not_ok_means || 'wrong or doubtful'} (X)`}
                    data-action="rv-not-ok">✗ Not OK</button>
                  {item.verdict?.verdict && note !== (item.verdict?.note || '') && (
                    <button type="button" onClick={() => save(item.verdict.verdict)} disabled={saving} data-action="rv-save-note">Save note</button>
                  )}
                </div>
                <div className="rv-sub rv-saved" data-rv-saved={item.verdict?.verdict || ''}>
                  {item.verdict?.verdict
                    ? <>{VERDICT_LABEL[item.verdict.verdict]} by <b>{item.verdict.user}</b>, {when(item.verdict.at)}</>
                    : item.verdict ? <>verdict cleared by {item.verdict.user}, {when(item.verdict.at)}</> : 'not reviewed yet'}
                  {item.verdict && (
                    <>
                      {' · '}
                      <button type="button" className="rv-linkbtn" onClick={showHistory}>
                        {history ? 'hide history' : `history (${item.verdict.reviews})`}
                      </button>
                      {item.verdict.verdict && <>{' · '}<button type="button" className="rv-linkbtn" onClick={() => save(null)}>clear</button></>}
                    </>
                  )}
                </div>
                {history && (
                  <ol className="rv-history">
                    {history.slice().reverse().map((h) => (
                      <li key={h.t}><Badge verdict={h.verdict} /> {h.user}, {when(h.at)}{h.note ? ` — ${h.note}` : ''}</li>
                    ))}
                  </ol>
                )}
              </div>
              <p className="rv-sub rv-keys">Keys: O = OK · X = Not OK · ← → items · N next to review · Space play / pause · R replay</p>
            </>
          )}
        </section>

        <section className="card rv-list" ref={listRef}>
          <ul>{rows}</ul>
        </section>
      </div>
    </div>
  );
}
