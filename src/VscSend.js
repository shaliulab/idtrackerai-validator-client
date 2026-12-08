// "Send to VSC" of the Data collector's Fetch card (/api/collector/vsc*, vsc_send.py): experiment
// folders of this computer pushed with rsync into the VSC's $FLYHOSTEL_VIDEOS (same
// FlyHostelN/NX/<date>/ layout; files already there skipped; a cut transfer goes on where it stopped).
// The VSC only accepts this computer after its owner signed in at the VSC firewall: every send checks
// the connection first; when it fails the panel says so and shows the rsync command that pulls the
// same experiments from the VSC instead (Copy).
//   useVsc(active)            state + actions, shared by the panel and the table's VSC column
//   <VscPanel vsc experiments date />   settings, connection, Send all of the date, the error box
//   <VscCell vsc experiment local fetching />   per row: last send + "→ VSC"
import React, { useCallback, useEffect, useState } from 'react';
import api from './api';
import { useConsole } from './MessageConsole';
import { copyText } from './utils';
import './VscSend.css';

const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
const errorOf = (err) => err.response?.data?.error ?? err.message;
const when = (t) => (t ? new Date(t * 1000).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

export function useVsc(active) {
  const { log, trackJob } = useConsole();
  const [state, setState] = useState(null);       // GET /api/collector/vsc
  const [problem, setProblem] = useState(null);   // {error, kind, command, firewall_url}
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);        // a send started here runs

  const refresh = useCallback(async () => {
    try { setState(unwrap((await api.get('/api/collector/vsc')).data)); } catch (err) { log('error', `VSC: ${errorOf(err)}`); }
  }, [log]);
  useEffect(() => { if (active && !state) refresh(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = async () => {
    setChecking(true);
    try {
      const data = unwrap((await api.post('/api/collector/vsc/check')).data);
      setState(data);
      setProblem(data.check?.ok ? null : { error: data.check?.error, kind: data.check?.kind, firewall_url: data.firewall_url });
    } catch (err) {
      log('error', `VSC check: ${errorOf(err)}`);
    } finally {
      setChecking(false);
    }
  };

  const showCommand = async (experiments) => {
    try {
      const { command } = unwrap((await api.post('/api/collector/vsc/command', { experiments })).data);
      setProblem((p) => ({ ...(p || {}), command, experiments }));
    } catch (err) {
      log('error', `VSC command: ${errorOf(err)}`);
    }
  };

  const send = async (experiments) => {
    if (!experiments.length) return;
    const where = state ? `${state.destination}:${state.check?.videos || state.settings.videos || '$FLYHOSTEL_VIDEOS'}` : 'the VSC';
    if (!window.confirm(`Send ${experiments.length} experiment folder(s) to ${where}?\n\n${experiments.join('\n')}\n\n`
                        + 'Files already there are skipped; nothing else is changed on the VSC.')) return;
    setBusy(true);
    setProblem(null);
    try {
      const job = unwrap((await api.post('/api/collector/vsc/send', { experiments })).data);
      refresh();
      const done = await trackJob(job);
      if (done?.status === 'done') log('success', `Sent ${experiments.length} experiment(s) to the VSC`);
      else if (done?.result?.command) {
        setProblem({ error: done.items.find((i) => i.error)?.error || done.error, kind: 'failed',
                     command: done.result.command, experiments: done.result.failed, firewall_url: state?.firewall_url });
      }
    } catch (err) {
      const body = err.response?.data || {};
      log('error', `Send to VSC: ${errorOf(err)}`);
      setProblem({ error: errorOf(err), kind: body.kind, command: body.command, experiments, firewall_url: body.firewall_url });
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const save = async (values) => {
    try {
      const data = unwrap((await api.post('/api/collector/vsc/settings', values)).data);
      setState(data);
      log('success', `VSC settings saved (${data.destination})`);
      return true;
    } catch (err) {
      log('error', `VSC settings: ${errorOf(err)}`);
      return false;
    }
  };

  return { state, problem, setProblem, checking, busy, refresh, check, send, showCommand, save };
}

function CopyCommand({ command }) {
  const { log } = useConsole();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await copyText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      log('warning', `Could not copy: ${err.message}; select the command instead`);
    }
  };
  return (
    <div className="mon-command">
      <pre className="mono" data-vsc-command>{command}</pre>
      <button onClick={copy} title="Copy to the clipboard" data-action="vsc-copy">{copied ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

function Settings({ vsc, onClose }) {
  const s = vsc.state.settings;
  const [values, setValues] = useState(s);
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const resolved = vsc.state.check?.videos_env;
  return (
    <div className="vsc-settings" data-vsc-settings>
      <label className="field" title="ssh host or alias of ~/.ssh/config on this computer (login = login.hpc.kuleuven.be)">
        VSC host<input type="text" value={values.host} onChange={set('host')} data-vsc-field="host" />
      </label>
      <label className="field" title="Empty: the user ~/.ssh/config gives for that host">
        User<input type="text" value={values.user} placeholder="from ~/.ssh/config" onChange={set('user')} data-vsc-field="user" />
      </label>
      <label className="field vsc-wide" title="Where the experiment folders go on the VSC. Empty: the VSC's $FLYHOSTEL_VIDEOS, read over ssh at each check">
        VSC folder<input type="text" className="mono" value={values.videos}
                         placeholder={resolved ? `$FLYHOSTEL_VIDEOS = ${resolved}` : '$FLYHOSTEL_VIDEOS of the VSC'}
                         onChange={set('videos')} data-vsc-field="videos" />
      </label>
      <label className="field" title="How the VSC reaches this computer: used in the pull command shown when the push is blocked">
        This computer on the VSC<input type="text" value={values.pull_host} onChange={set('pull_host')} data-vsc-field="pull_host" />
      </label>
      <button className="btn-primary" disabled={!vsc.state.can_edit}
              title={vsc.state.can_edit ? '' : vsc.state.permission}
              onClick={async () => { if (await vsc.save(values)) onClose(); }} data-action="vsc-save">Save</button>
      <button onClick={onClose}>Cancel</button>
      {!vsc.state.can_edit && <span className="sc-muted">{vsc.state.permission}</span>}
    </div>
  );
}

function Connection({ check }) {
  if (!check) return <span className="dm-status dm-none" data-vsc-connection="unknown">not checked</span>;
  if (check.ok) {
    return (
      <span className="dm-status dm-ok" data-vsc-connection="ok"
            title={`${check.vsc_host || ''} · ${check.rsync || ''}`}>connected {when(check.at)}</span>
    );
  }
  return (
    <span className={`dm-status ${check.kind === 'firewall' ? 'dm-warn' : 'dm-bad'}`} data-vsc-connection={check.kind}
          title={check.error}>{check.kind === 'firewall' ? 'firewall closed' : 'cannot send'} {when(check.at)}</span>
  );
}

export function VscPanel({ vsc, experiments, date }) {
  const [editing, setEditing] = useState(false);
  const { state, problem } = vsc;
  if (!state) return null;
  const here = experiments.filter((e) => e.local).map((e) => e.experiment);
  const videos = state.check?.videos || state.settings.videos;
  return (
    <div className="vsc-panel" data-vsc-panel>
      <div className="toolbar">
        <span className="vsc-title"><i className="fa fa-server" style={{ marginRight: 6 }} />VSC</span>
        <span className="mono vsc-dest" title="Where Send to VSC writes">{state.destination}:{videos || '$FLYHOSTEL_VIDEOS'}</span>
        <Connection check={state.check} />
        <button onClick={vsc.check} disabled={vsc.checking} data-action="vsc-check"
                title="ssh to the VSC without a password prompt (a few seconds)">
          <i className={`fa fa-plug ${vsc.checking ? 'fa-spin' : ''}`} style={{ marginRight: 6 }} />Check connection
        </button>
        <button onClick={() => setEditing((v) => !v)} data-action="vsc-settings" title="VSC host, user, folder">⚙ Settings</button>
        <span className="spacer" style={{ flex: 1 }} />
        <button className="btn-primary" disabled={!here.length || vsc.busy} onClick={() => vsc.send(here)} data-action="vsc-send-date"
                title={`rsync every experiment of ${date} that is here to the VSC (only missing or changed files)`}>
          <i className="fa fa-upload" style={{ marginRight: 6 }} />Send {here.length} of {date || 'this date'} to VSC
        </button>
        <button disabled={!here.length} onClick={() => vsc.showCommand(here)} data-action="vsc-pull-command"
                title="The command that pulls these experiments, to run on the VSC">Command for the VSC</button>
      </div>
      {editing && <Settings vsc={vsc} onClose={() => setEditing(false)} />}
      {problem && (
        <div className={`vsc-problem ${problem.error ? 'vsc-error' : ''}`} data-vsc-problem={problem.kind || 'command'}>
          {problem.error && (
            <div data-vsc-error>
              {problem.kind === 'firewall' ? (
                <>
                  cv3 is not unlocked at the VSC firewall: open{' '}
                  <a href={problem.firewall_url || state.firewall_url} target="_blank" rel="noreferrer">{problem.firewall_url || state.firewall_url}</a>,
                  sign in with your KU Leuven authenticator, then press Send again.
                </>
              ) : problem.error}
            </div>
          )}
          {problem.command && (
            <>
              <div className="sc-muted">
                {problem.error ? 'Or pull them from the VSC instead: run this on the VSC' : 'Run this on the VSC to pull them from here'}
                {problem.experiments ? ` (${problem.experiments.length} experiment(s))` : ''}:
              </div>
              <CopyCommand command={problem.command} />
            </>
          )}
          <button className="vsc-close" onClick={() => vsc.setProblem(null)} title="Close">✕</button>
        </div>
      )}
    </div>
  );
}

export function VscCell({ vsc, experiment, local, fetching }) {
  const sent = vsc.state?.sent?.[experiment];
  const sending = vsc.state?.sending?.includes(experiment);
  return (
    <span className="vsc-cell" data-vsc-row={experiment}>
      {sending ? <span className="dm-status dm-warn">sending</span>
        : sent && (
          <span className={`dm-status ${sent.status === 'done' ? 'dm-ok' : 'dm-bad'}`} data-vsc-sent={sent.status}
                title={sent.status === 'done' ? `Sent to ${sent.to} in ${sent.seconds} s` : `${sent.to}: ${sent.error}`}>
            {sent.status === 'done' ? '✓' : '✗'} {when(sent.at)}
          </span>
        )}
      <button disabled={!local || fetching || vsc.busy} onClick={() => vsc.send([experiment])} data-action="vsc-send"
              title={!local ? 'Not here: fetch it first' : fetching ? 'Being fetched from cv2' : 'Send this experiment folder to the VSC'}>
        → VSC
      </button>
    </span>
  );
}
