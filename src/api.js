// api.js
import axios from 'axios';
import { EXPERIMENT_HEADER, VIEW_HEADER, viewExperiment, viewId, withView } from './view';

// Empty string = same origin, which is the packaged/production case.
// Set REACT_APP_API_BASE at build time (e.g. http://localhost:5000) to point a
// dev frontend at a backend on another origin.
export const API_BASE = import.meta.env.REACT_APP_API_BASE || '';

// For URLs that end up in element attributes — <img src>, <video src>, <a href>
// — rather than going through axios. Those bypass the instance's baseURL
// entirely, so they need the prefix applied explicitly, and this tab's view (view.js) as `?view=`.
export const apiUrl = (path) => `${API_BASE}${withView(path)}`;

const api = axios.create({
  baseURL: API_BASE,
});

// every request says which tab (view) it comes from: the server answers with that tab's experiment
api.interceptors.request.use((config) => {
  config.headers = config.headers || {};
  config.headers[VIEW_HEADER] = viewId();
  const experiment = viewExperiment();
  if (experiment) config.headers[EXPERIMENT_HEADER] = experiment;
  return config;
});

// The session ended (expired, signed out in another tab, server secret changed):
// back to the login page, then to where we were.
// A GET that got no response at all (connection dropped: "Network Error") is sent again,
// up to NETWORK_RETRIES times; cancelled requests and HTTP errors are not.
const NETWORK_RETRIES = 2;
api.interceptors.response.use(undefined, async (error) => {
  const config = error.config;
  if (config && !error.response && error.code === 'ERR_NETWORK'
      && (config.method || 'get').toLowerCase() === 'get'
      && (config.__retries || 0) < NETWORK_RETRIES && !config.signal?.aborted) {
    config.__retries = (config.__retries || 0) + 1;
    await new Promise((resolve) => setTimeout(resolve, 400 * config.__retries));
    return api(config);
  }
  if (error.response?.status === 401 && error.response.data?.login) {
    const next = window.location.pathname + window.location.search;
    window.location.assign(`${API_BASE}/login?next=${encodeURIComponent(next)}`);
  }
  return Promise.reject(error);
});

export default api;