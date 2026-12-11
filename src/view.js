// view.js  —  this browser tab's "view" of the server (idtrackerai_validator_server/views.py)
//
// The server keeps one loaded experiment per view, so two tabs (or two devices) browse different experiments at once.
// The view id is made here, kept in sessionStorage (a reload keeps it and its experiment; another tab makes its own)
// and sent with every request: header X-Validator-View through the axios instance (api.js), `?view=` in the URLs put in
// element attributes (apiUrl). The experiment this tab loaded last goes along (X-Validator-View-Experiment): the
// server starts an id it does not know with it, so a tab keeps its experiment across a server restart.
// A duplicated tab copies sessionStorage, id included: it asks the other tabs (BroadcastChannel) whether one of them
// has its id, and takes a new one if so (still showing the same experiment, then on its own).

const ID_KEY = 'fh-view-id';
const EXPERIMENT_KEY = 'fh-view-experiment';
export const VIEW_HEADER = 'X-Validator-View';
export const EXPERIMENT_HEADER = 'X-Validator-View-Experiment';

const storage = () => {
  try { return window.sessionStorage; } catch { return null; }
};
const read = (key) => {
  try { return storage()?.getItem(key) || null; } catch { return null; }
};
const write = (key, value) => {
  try { if (value == null) storage()?.removeItem(key); else storage()?.setItem(key, value); } catch { /* private mode */ }
};

const fresh = () => {
  const c = globalThis.crypto;
  const raw = c?.randomUUID ? c.randomUUID() : `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  return raw.replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
};

let id = read(ID_KEY);
if (!id || !/^[A-Za-z0-9_-]{4,64}$/.test(id)) {
  id = fresh();
  write(ID_KEY, id);
}

export const viewId = () => id;
export const viewExperiment = () => read(EXPERIMENT_KEY);
// after a load: what this tab shows (relpath or flat name, as the server answered)
export const rememberExperiment = (experiment) => write(EXPERIMENT_KEY, experiment || null);

// the Group viewer's frame of this tab, back after a reload
const FRAME_KEY = 'fh-view-frame';
export const viewFrame = () => {
  const n = Number(read(FRAME_KEY));
  return Number.isFinite(n) && n >= 0 && read(FRAME_KEY) !== null ? n : null;
};
export const rememberFrame = (n) => { if (Number.isFinite(n)) write(FRAME_KEY, String(n)); };

// duplicated tab: same id as a live tab -> a new one
try {
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('fh-view');
    const nonce = fresh();
    channel.onmessage = ({ data }) => {
      if (!data) return;
      if (data.type === 'claim' && data.id === id && data.nonce !== nonce) {
        channel.postMessage({ type: 'taken', id, nonce: data.nonce });
      } else if (data.type === 'taken' && data.nonce === nonce && data.id === id) {
        id = fresh();
        write(ID_KEY, id);
      }
    };
    channel.postMessage({ type: 'claim', id, nonce });
  }
} catch { /* no BroadcastChannel: a duplicated tab shares its original's view */ }

// a URL of the API with this tab's view, for element attributes (<img src>, <video src>, links)
export const withView = (path) => {
  if (typeof path !== 'string' || !path.startsWith('/api/')) return path;
  return `${path}${path.includes('?') ? '&' : '?'}view=${encodeURIComponent(id)}`;
};
