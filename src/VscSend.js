// "Send to VSC" of the Data collector's Fetch card (/api/collector/vsc*, vsc_send.py): experiment
// folders of this computer pushed with rsync into the VSC's $FLYHOSTEL_VIDEOS (same
// FlyHostelN/NX/<date>/ layout; files already there skipped; a cut transfer goes on where it stopped).
// The VSC only accepts this computer after its owner signed in at the VSC firewall, and each login
// asks for a two-factor approval: "Connect to VSC" (vsc_connect.py) makes one login on the server,
// shows the approval link ssh prints (and a prompt, if ssh waits for an answer), and keeps that
// connection for hours: every check and send goes through it. Every send checks the connection
// first; when it fails the panel says so and shows the rsync command that pulls the same
// experiments from the VSC instead (Copy).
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
const hhmm = (t) => (t ? new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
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
  // while a login is being made: its link / prompt / end every second; connected: every 30 s
  const connState = state?.connection?.state;
  useEffect(() => {
    if (!active || !connState) return undefined;
    const every = connState === 'connecting' ? 1000 : connState === 'connected' ? 30000 : 0;
    if (!every) return undefined;
    const timer = setInterval(refresh, every);
    return () => clearInterval(timer);
  }, [active, connState, refresh]);
  // a send runs (here or in another browser): its experiments and Stop every 5 s
  const sendingNow = Boolean(state?.sending?.length);
  useEffect(() => {
    if (!active || !sendingNow) return undefined;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [active, sendingNow, refresh]);

  const post = async (path, body, what) => {
    try {
      const data = unwrap((await api.post(path, body)).data);
      setState(data);
      return data;
    } catch (err) {
      log('error', `${what}: ${errorOf(err)}`);
      refresh();
      return null;
    }
  };
  const connect = async () => {
    setProblem(null);
    const data = await post('/api/collector/vsc/connect', {}, 'Connect to VSC');
    if (data?.connection?.state === 'connecting') log('info', 'Connecting to the VSC: open the approval link shown in the VSC bar');
  };
  const respond = (text) => post('/api/collector/vsc/connect/respond', { text }, 'Answer to ssh');
  const cancelConnect = () => post('/api/collector/vsc/connect/cancel', {}, 'Cancel');
  const disconnect = async () => {
    if (!window.confirm('Disconnect from the VSC? Sending again will need a new two-factor approval.')) return;
    const data = await post('/api/collector/vsc/disconnect', {}, 'Disconnect');
    if (data) log('info', 'Disconnected from the VSC');
  };
  const prevConn = React.useRef(connState);
  useEffect(() => {
    if (prevConn.current === 'connecting' && connState === 'connected') log('success', `Connected to the VSC until ${hhmm(state.connection.until)}`);
    if (prevConn.current === 'connecting' && connState === 'failed') log('error', `Connect to VSC: ${state.connection.error}`);
    prevConn.current = connState;
  }, [connState]); // eslint-disable-line react-hooks/exhaustive-deps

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
      const stopped = done?.result?.stopped || [];
      if (done?.status === 'done' && stopped.length) {
        log('warning', `Send to VSC stopped: ${experiments.length - stopped.length} of ${experiments.length} sent; `
                       + 'sending again goes on where it stopped');
      } else if (done?.status === 'done') log('success', `Sent ${experiments.length} experiment(s) to the VSC`);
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

  const stopSend = async () => {
    if (!window.confirm('Stop the send to the VSC?\n\nThe experiment being sent stops now (what was copied is kept on the VSC, '
                        + 'sending again goes on from there) and the ones after it are not started.')) return;
    const data = await post('/api/collector/vsc/send/stop', {}, 'Stop send');
    if (data) log('info', 'Stopping the send to the VSC…');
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

  return { state, problem, setProblem, checking, busy, refresh, check, send, stopSend, showCommand, save,
           connect, respond, cancelConnect, disconnect };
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
      <label className="field" title="How long one Connect to VSC (one two-factor approval) stays open, 1 to 24 hours">
        Hours connected<input type="number" min="1" max="24" value={values.persist_hours ?? ''} onChange={set('persist_hours')}
                              style={{ width: 70 }} data-vsc-field="persist_hours" />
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

function Login({ vsc }) {
  const c = vsc.state.connection;
  const [answer, setAnswer] = useState('');
  const [showOutput, setShowOutput] = useState(false);
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!c || c.state !== 'connecting') return null;
  const left = c.deadline ? Math.max(0, Math.round(c.deadline - now)) : null;
  const links = c.links || [];
  const send = async (text) => { await vsc.respond(text); setAnswer(''); };
  return (
    <div className="vsc-login" data-vsc-login>
      <div className="vsc-login-head">
        <i className="fa fa-spinner fa-spin" />
        <b>{links.length ? 'Approve the login to the VSC' : 'Connecting to the VSC…'}</b>
        {left != null && <span className="sc-muted">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left</span>}
        <span style={{ flex: 1 }} />
        <button onClick={vsc.cancelConnect} data-action="vsc-connect-cancel">Cancel</button>
      </div>
      {links.length > 0 ? (
        <>
          <div>Open this link and approve it in the KU Leuven authenticator app; the connection is made as soon as it is approved.</div>
          {links.map((link) => (
            <a key={link} className="vsc-link" href={link} target="_blank" rel="noreferrer noopener" data-vsc-link>
              <i className="fa fa-external-link" style={{ marginRight: 6 }} />{link}
            </a>
          ))}
        </>
      ) : (
        !c.prompt && <div className="sc-muted">Waiting for the VSC (no link yet: if this lasts, the VSC firewall may be closed).</div>
      )}
      {c.prompt && (
        <form className="vsc-prompt" data-vsc-prompt onSubmit={(e) => { e.preventDefault(); send(answer); }}>
          <span className="mono" data-vsc-prompt-text>{c.prompt}</span>
          <input type={c.prompt_secret ? 'password' : 'text'} value={answer} autoComplete="off"
                 onChange={(e) => setAnswer(e.target.value)} placeholder={c.prompt_secret ? 'answer (not kept)' : 'answer (or empty)'}
                 data-vsc-answer />
          <button type="submit" className="btn-primary" data-action="vsc-answer">{answer ? 'Send' : 'Press Enter'}</button>
        </form>
      )}
      {c.output && (
        <div>
          <button className="vsc-linkbtn" onClick={() => setShowOutput((v) => !v)}>{showOutput ? '▾' : '▸'} What ssh printed</button>
          {showOutput && <pre className="mono vsc-output" data-vsc-output>{c.output}</pre>}
        </div>
      )}
    </div>
  );
}

function ConnectState({ vsc }) {
  const c = vsc.state.connection;
  if (!c) return null;
  if (c.state === 'connected') {
    return (
      <span className="vsc-conn">
        <span className="dm-status dm-ok" data-vsc-connected title={`One two-factor approval; checks and sends reuse this connection (${c.dest})`}>
          connected{c.until ? ` until ${hhmm(c.until)}` : ''}
        </span>
        <button onClick={vsc.disconnect} disabled={!vsc.state.can_edit} data-action="vsc-disconnect"
                title="End the connection (ssh -O exit)">Disconnect</button>
      </span>
    );
  }
  if (c.state === 'connecting') return <span className="dm-status dm-warn" data-vsc-connecting>connecting…</span>;
  return (
    <button className={vsc.state.check?.ok ? '' : 'btn-primary'} onClick={vsc.connect} disabled={!vsc.state.can_edit}
            data-action="vsc-connect"
            title={vsc.state.can_edit ? `Log in to the VSC once (two-factor approval: a link to approve in the KU Leuven app); checks and sends then use that connection for ${c.hours} h`
              : vsc.state.permission}>
      <i className="fa fa-key" style={{ marginRight: 6 }} />Connect to VSC
    </button>
  );
}

function ConnectFailed({ vsc }) {
  const c = vsc.state.connection;
  if (!c || c.state !== 'failed') return null;
  const url = vsc.state.firewall_url;
  return (
    <div className="vsc-problem vsc-error" data-vsc-connect-failed={c.kind}>
      <div data-vsc-error>
        {c.kind === 'firewall' ? (
          <>
            cv3 is not unlocked at the VSC firewall: open{' '}
            <a href={url} target="_blank" rel="noreferrer">{url}</a>, sign in with your KU Leuven authenticator, then press Connect to VSC again.
          </>
        ) : c.error}
      </div>
      {c.output && <pre className="mono vsc-output">{c.output}</pre>}
    </div>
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
        <ConnectState vsc={vsc} />
        <Connection check={state.check} />
        <button onClick={vsc.check} disabled={vsc.checking} data-action="vsc-check"
                title="ssh to the VSC without a password prompt (a few seconds)">
          <i className={`fa fa-plug ${vsc.checking ? 'fa-spin' : ''}`} style={{ marginRight: 6 }} />Check connection
        </button>
        <button onClick={() => setEditing((v) => !v)} data-action="vsc-settings" title="VSC host, user, folder">⚙ Settings</button>
        <span className="spacer" style={{ flex: 1 }} />
        {state.sending?.length > 0 && (
          <span className="vsc-sending" data-vsc-sending={state.sending.length}>
            <i className="fa fa-spinner fa-spin" style={{ marginRight: 6 }} />
            {state.stopping ? 'stopping' : 'sending'} {state.sending.length}
            <button className="btn-danger" onClick={vsc.stopSend} disabled={state.stopping} data-action="vsc-send-stop"
                    title="Stop the send: the experiment being sent stops (its partial file is kept on the VSC, a later send goes on from it), the next ones are not started; the Connect to VSC connection stays">
              ■ Stop
            </button>
          </span>
        )}
        <button className="btn-primary" disabled={!here.length || vsc.busy || state.sending?.length > 0} onClick={() => vsc.send(here)} data-action="vsc-send-date"
                title={`rsync every experiment of ${date} that is here to the VSC (only missing or changed files)`}>
          <i className="fa fa-upload" style={{ marginRight: 6 }} />Send {here.length} of {date || 'this date'} to VSC
        </button>
        <button disabled={!here.length} onClick={() => vsc.showCommand(here)} data-action="vsc-pull-command"
                title="The command that pulls these experiments, to run on the VSC">Command for the VSC</button>
      </div>
      {editing && <Settings vsc={vsc} onClose={() => setEditing(false)} />}
      <Login vsc={vsc} />
      {!problem && <ConnectFailed vsc={vsc} />}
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
              {problem.kind === 'auth' && state.connection?.state !== 'connected' && (
                <div style={{ marginTop: 6 }}>
                  <button className="btn-primary" onClick={vsc.connect} disabled={!state.can_edit || state.connection?.state === 'connecting'}
                          data-action="vsc-connect-problem"><i className="fa fa-key" style={{ marginRight: 6 }} />Connect to VSC</button>
                </div>
              )}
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
          <span className={`dm-status ${sent.status === 'done' ? 'dm-ok' : sent.status === 'stopped' ? 'dm-warn' : 'dm-bad'}`}
                data-vsc-sent={sent.status}
                title={sent.status === 'done' ? `Sent to ${sent.to} in ${sent.seconds} s`
                  : sent.status === 'stopped' ? `Stopped (${sent.to}): ${sent.error}` : `${sent.to}: ${sent.error}`}>
            {sent.status === 'done' ? '✓' : sent.status === 'stopped' ? '■' : '✗'} {when(sent.at)}
          </span>
        )}
      <button disabled={!local || fetching || vsc.busy} onClick={() => vsc.send([experiment])} data-action="vsc-send"
              title={!local ? 'Not here: fetch it first' : fetching ? 'Being fetched from cv2' : 'Send this experiment folder to the VSC'}>
        → VSC
      </button>
    </span>
  );
}
