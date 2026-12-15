// App.js  —  Frontend of the flyhostel viewer

import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, Suspense, lazy } from 'react';
import FrameWithSquare, { FrameDisplayOptions } from './FrameWithSquare';
import Buttons from './buttons';
import Slider from './slider';
import Tab from './Tab';
import InteractiveText from './interactiveText';
import FramePlayer from './framePlayer';
import { BlobsTable } from './blobs_table';
import FrameJump from './FrameJump';
import SelectComponent, { postLoad } from './selectComponent';
import { rememberExperiment, rememberFrame, viewFrame } from './view';
import CardResizer from './CardResizer';
import Splitter from './Splitter';
import { useIsNarrow, useMediaQuery } from './layout';

import { FIRST_FRAME, PLACEHOLDER_IMAGE, LABEL_FIELD } from './constants';
import PEValidator from './PEValidator';
import DeletePEAnnotations from './DeletePEAnnotations';
import HelpTab from './HelpTab';
import OverviewTab from './OverviewTab';
import DataManagementTab from './DataManagementTab';
import QcTab from './QcTab';
import EthoscopeTab from './EthoscopeTab';
import PoseTab from './PoseTab';
import SleapLabelsTab from './SleapLabelsTab';
import AnnotateTab from './AnnotateTab';
import MonitorTab from './MonitorTab';
import DriveExchangeTab from './DriveExchangeTab';
import ValidationCsvBuilder from './ValidationCsvBuilder';
import CvatLinks from './CvatLinks';
import RoiPanel from './RoiPanel';
import api, { apiUrl } from './api';
import MessageConsole, { useConsole, useConsoleState, consoleHeight } from './MessageConsole';

// tablets held upright stack the Group viewer as phones do (the same query in index.css)
const VIEWER_STACK_QUERY = '(max-width: 1100px) and (orientation: portrait)';

// Loaded (with hls.js) off the viewer's critical path.
const EthogramViewer = lazy(() => import('./EthogramViewer'));
const LegValidator = lazy(() => import('./LegValidator'));
const FlightValidator = lazy(() => import('./FlightValidator'));
const LegEventsTab = lazy(() => import('./LegEventsTab'));
const ReviewTab = lazy(() => import('./ReviewTab'));
const DataCollectorTab = lazy(() => import('./DataCollectorTab'));

// ── Theme tokens ──────────────────────────────────────────────────────────
// Most styling reads the CSS variables in index.css (switched by
// <html data-theme>); these mirror them for the components that still take a
// `theme` prop (PEValidator, EthogramViewer, MessageConsole, FlyRow).
const THEMES = {
  light: {
    bg: '#f4f6f9',
    text: '#1f2937',
    subtext: '#64748b',
    border: '#dbe1e8',
    panelBg: '#ffffff',
    buttonBg: '#ffffff',
  },
  dark: {
    bg: '#16181d',
    text: '#e2e8f0',
    subtext: '#94a3b8',
    border: '#323843',
    panelBg: '#1f232a',
    buttonBg: '#2a2f38',
  },
};

// Frames shown per second during playback (at most; the server may be slower).
const PLAYBACK_FPS = 10;

// By default the frame fills the height left between the tab bar and the
// console, but never more than this share of the window width (the side panel
// needs room). Dragging the splitter next to it sets its width instead.
const FRAME_MAX_WIDTH_SHARE = 0.5;
const FRAME_MIN_SIZE = 320;
const SIDE_MIN_WIDTH = 320;
const SPLITTER_WIDTH = 12;
const PAGE_BOTTOM_GAP = 12;

// Logos shown right of the lab name. Drop the image files in
// idtrackerai-validator-client/public/logos/ under these names; a missing file
// is simply not shown.
const LOGOS = [
  { src: `${import.meta.env.BASE_URL}logos/logo1.png`, alt: 'Logo 1' },
  { src: `${import.meta.env.BASE_URL}logos/logo2.png`, alt: 'Logo 2' },
];

// Commit of the root repository the server runs from (/api/version).
function VersionTag({ onOpen }) {
  const [version, setVersion] = useState(null);
  useEffect(() => {
    api.get('/api/version').then((r) => setVersion(r.data)).catch(() => {});
  }, []);
  if (!version?.commit && !version?.version) return null;
  return (
    <button
      type="button"
      className="app-version"
      onClick={onOpen}
      title={`idtrackerai-validator-server ${version.version || ''}, commit ${version.commit} (${version.date})`
        + (version.dirty ? ', with uncommitted changes' : '') + '. Click to check for updates'}
    >
      {version.version ? `${version.version} · ` : ''}{version.commit}{version.dirty ? '*' : ''}
    </button>
  );
}

// File the displayed blobs were read from and when idtrackerai last wrote it
function BlobsSourceTag({ info }) {
  if (!info) return null;
  if (info.error) {
    return <span className="chip" style={{ color: 'var(--danger)' }} title={info.error}>chunk {info.chunk}: no blobs</span>;
  }
  // idtrackerai/session_000063/tracking/blobs_collection.npy -> 000063/tracking
  const short = info.path.replace(/^idtrackerai\/session_/, '').replace(/\/blobs_collection(_\w+)?\.npy$/, (m, s) => (s || ''));
  const written = info.mtime ? new Date(info.mtime * 1000).toLocaleString() : '?';
  return <span className="chip" title={`${info.path}, written ${written}`}>{short}</span>;
}

// Signed-in user and a sign out button, when the server requires a login (/api/auth)
function SignOut() {
  const [auth, setAuth] = useState(null);
  useEffect(() => {
    api.get('/api/auth').then((r) => setAuth(r.data)).catch(() => {});
  }, []);
  if (!auth?.enabled) return null;
  return (
    <form method="post" action={apiUrl('/logout')} style={{ margin: 0 }}>
      <button type="submit" title={`Signed in as ${auth.user}. Sign out of this browser`}>
        <i className="fa fa-sign-out" style={{ marginRight: 6 }} />Sign out
      </button>
    </form>
  );
}

function Logos() {
  const [failed, setFailed] = useState({});
  const shown = LOGOS.filter((l) => !failed[l.src]);
  if (!shown.length) return null;
  return (
    <div className="app-logos">
      {shown.map((l) => (
        <img
          key={l.src}
          src={l.src}
          alt={l.alt}
          onError={() => setFailed((f) => ({ ...f, [l.src]: true }))}
        />
      ))}
    </div>
  );
}

function App() {
  const [frame, setFrame] = useState(PLACEHOLDER_IMAGE);
  // a reloaded tab goes back to the frame it showed (sessionStorage, per tab as its experiment: view.js)
  const [frameNumber, setFrameNumber] = useState(() => viewFrame() ?? FIRST_FRAME);
  useEffect(() => { rememberFrame(frameNumber); }, [frameNumber]);
  const [trackingData, setTrackingData] = useState([]);
  const [trackingPoseData, setTrackingPoseData] = useState({});
  const [contoursData, setContoursData] = useState([]);
  // Segmentation preview of the displayed frame ({contours, areas, error}) and the
  // ROIs drawn on it, both chosen in the "ROIs & segmentation" card
  const [segmentation, setSegmentation] = useState(null);
  const [roiOverlays, setRoiOverlays] = useState([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoFrameRate, setVideoFrameRate] = useState(1);
  const [recordingFramerate, setRecordingFramerate] = useState(null);
  const [flies, setFlies] = useState([]);
  const [selectedFly, setSelectedFly] = useState(null);
  // fly a ?tab=proboscis_extension link asks for: kept selected when the fly list (re)loads
  const peLinkFly = useRef(null);
  const [showPose, setShowPose] = useState(false);   // controls BOTH request + draw
  // Last left click on the frame, in native pixels (picks blobs / points in the Validation CSV card)
  const [frameClick, setFrameClick] = useState(null);

  // ── Theme state (persisted across sessions) ──
  const [themeName, setThemeName] = useState(() => {
    try { return localStorage.getItem('fh-theme') || 'light'; }
    catch { return 'light'; }
  });
  const theme = THEMES[themeName] || THEMES.light;

  useEffect(() => {
    try { localStorage.setItem('fh-theme', themeName); } catch { /* ignore */ }
  }, [themeName]);

  // ── Which tracking field is drawn on the frame (persisted like the theme) ──
  const [labelField, setLabelField] = useState(() => {
    try { return localStorage.getItem('fh-label-field') || LABEL_FIELD; }
    catch { return LABEL_FIELD; }
  });

  useEffect(() => {
    try { localStorage.setItem('fh-label-field', labelField); } catch { /* ignore */ }
  }, [labelField]);

  // Colour the animals by the displayed field instead of identity (opt-in).
  const [colorByLabel, setColorByLabel] = useState(() => {
    try { return localStorage.getItem('fh-label-color') === '1'; }
    catch { return false; }
  });

  useEffect(() => {
    try { localStorage.setItem('fh-label-color', colorByLabel ? '1' : '0'); } catch { /* ignore */ }
  }, [colorByLabel]);

  // The Group viewer's lens under the pointer (on unless turned off).
  const [magnifier, setMagnifier] = useState(() => {
    try { return localStorage.getItem('fh-viewer-magnifier') !== '0'; }
    catch { return true; }
  });

  useEffect(() => {
    try { localStorage.setItem('fh-viewer-magnifier', magnifier ? '1' : '0'); } catch { /* ignore */ }
  }, [magnifier]);

  // index.css switches its color variables on this attribute.
  useEffect(() => {
    document.documentElement.dataset.theme = themeName;
  }, [themeName]);

  const toggleTheme = useCallback(
    () => setThemeName((t) => (t === 'light' ? 'dark' : 'light')),
    [],
  );

  // Native frame dimensions, reported by FrameWithSquare from each drawn image.
  const [nativeSize, setNativeSize] = useState(null); // { width, height }

  const FrameWithSquareRef = useRef(null);
  const [number_of_animals, setNumberOfAnimals] = useState(6);
  const [activeTab, setActiveTab] = useState('group_viewer');
  // the Data collector tab is lazy-loaded and mounted once first shown
  const [visitedCollector, setVisitedCollector] = useState(false);
  useEffect(() => { if (activeTab === 'data_collector') setVisitedCollector(true); }, [activeTab]);
  // Loaded experiment (slash form), shown in the Overview table; bumped key remounts
  // the experiment picker after a load from elsewhere so it shows the new one.
  const [currentExperiment, setCurrentExperiment] = useState(null);
  // What the loaded experiment has. Without database (not analyzed yet) only its
  // recording and idtrackerai's blobs_collections can be shown.
  const [experimentInfo, setExperimentInfo] = useState({ has_database: true, has_blobs: false });
  const noDatabase = experimentInfo.has_database
    ? null : 'Not available: the loaded experiment has no database (not analyzed yet)';
  // a minimal bundle of the Drive exchange holds only the scene frames, for the Annotate tab
  const bundleOnly = experimentInfo.bundle ? 'Not available in a minimal bundle from the Drive exchange (only the scene frames)' : null;
  const [pickerKey, setPickerKey] = useState(0);
  // Server modules left out of this install (GET /api/features: flyhostel not installed, e.g. an annotator's
  // install): their tabs are grayed out
  const [missing, setMissing] = useState({});
  useEffect(() => {
    api.get('/api/features').then((r) => setMissing(r.data?.missing || {})).catch(() => {});
  }, []);
  const missingTab = (...modules) => {
    const gone = modules.filter((m) => missing[m]);
    return gone.length ? `Not available in this install (needs flyhostel): ${gone.join(', ')}` : null;
  };
  // Bumped after the Drive exchange tab merged annotations into the loaded experiment: the Annotate tab reloads
  const [annotateRefresh, setAnnotateRefresh] = useState(0);
  // Bumped after the PE annotations are wiped: remounts PEValidator so it reloads.
  const [peReloadKey, setPeReloadKey] = useState(0);
  const consoleState = useConsoleState();
  const consoleOpen = consoleState?.open ?? true;
  const consoleBodyHeight = consoleState?.height;
  const { log } = useConsole();

  // Display size of the frame. Auto (null share): as large as the window allows
  // without scrolling, keeping the native aspect ratio. Once the splitter is
  // dragged, its width is that share of the window width (persisted).
  const viewerRef = useRef(null);
  const phone = useIsNarrow();
  // phone, or tablet held upright: frame above the side panel, full width (VIEWER_STACK_QUERY in index.css too)
  const narrow = useMediaQuery(VIEWER_STACK_QUERY) || phone;
  // phone: the app bar's settings (tracking source, theme, sign out) fold behind a menu button
  const [menuOpen, setMenuOpen] = useState(false);
  // Group viewer: the tracking table folds away (kept per browser; folded at first on phones, open on desktop)
  const [trackingOpen, setTrackingOpen] = useState(() => {
    try {
      const v = localStorage.getItem('fh-viewer-tracking-open');
      if (v != null) return v !== 'false';
    } catch { /* ignore */ }
    return !window.matchMedia?.('(max-width: 760px)').matches;
  });
  const toggleTracking = () => setTrackingOpen((o) => {
    try { localStorage.setItem('fh-viewer-tracking-open', String(!o)); } catch { /* ignore */ }
    return !o;
  });
  const tabsRef = useRef(null);
  // the tab bar scrolls sideways on phones: keep the active tab in it (scrollLeft only, never the page)
  useEffect(() => {
    const nav = tabsRef.current;
    const t = nav?.querySelector('.tab.active');
    if (!nav || !t || nav.scrollWidth <= nav.clientWidth) return;
    const left = t.offsetLeft - nav.offsetLeft, right = left + t.offsetWidth;
    if (left < nav.scrollLeft) nav.scrollLeft = left - 24;
    else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth + 24;
  }, [activeTab]);
  const [frameSize, setFrameSize] = useState({ width: 600, height: 600, available: 600 });
  const [frameWidthShare, setFrameWidthShare] = useState(() => {
    try { return Number(localStorage.getItem('fh-frame-width-share')) || null; }
    catch { return null; }
  });
  useEffect(() => {
    try {
      if (frameWidthShare) localStorage.setItem('fh-frame-width-share', String(frameWidthShare));
      else localStorage.removeItem('fh-frame-width-share');
    } catch { /* ignore */ }
  }, [frameWidthShare]);

  const aspect = nativeSize ? nativeSize.height / nativeSize.width : 1;
  const frameMaxWidth = () => {
    const el = viewerRef.current;
    const room = (el ? el.clientWidth : window.innerWidth) - SPLITTER_WIDTH - SIDE_MIN_WIDTH - 2;
    return Math.max(FRAME_MIN_SIZE, room);
  };
  useLayoutEffect(() => {
    const fit = () => {
      const el = viewerRef.current;
      if (!el || el.offsetParent === null) return;    // hidden tab: keep the last size
      const top = el.getBoundingClientRect().top + window.scrollY;
      const maxHeight = window.innerHeight - top - consoleHeight(consoleOpen, consoleBodyHeight) - PAGE_BOTTOM_GAP - 2;
      if (narrow) {
        const width = Math.max(100, Math.floor(el.clientWidth - 2));
        setFrameSize({ width, height: Math.round(width * aspect), available: Math.max(0, maxHeight) });
        return;
      }
      const wanted = frameWidthShare
        ? frameWidthShare * window.innerWidth
        : Math.min(window.innerWidth * FRAME_MAX_WIDTH_SHARE, maxHeight / aspect);
      const width = Math.floor(Math.min(frameMaxWidth(), Math.max(FRAME_MIN_SIZE, wanted)));
      setFrameSize({ width, height: Math.round(width * aspect), available: Math.max(0, maxHeight) });
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [aspect, consoleOpen, consoleBodyHeight, activeTab, frameWidthShare, narrow]);

  const dragStartWidth = useRef(0);
  const onFrameSplitterDrag = (dx) => {
    const width = Math.min(frameMaxWidth(), Math.max(FRAME_MIN_SIZE, dragStartWidth.current + dx));
    setFrameWidthShare(width / window.innerWidth);
  };

  const [animalMetadata, setAnimalMetadata] = useState({});

  const fetchAnimalMetadata = useCallback(async () => {
    try {
      const { data } = await api.get('/api/animal_metadata');
      setAnimalMetadata(typeof data === 'string' ? JSON.parse(data) : data);
    } catch (err) {
      console.error('Error fetching animal metadata:', err);
      setAnimalMetadata({});
    }
  }, []);

  useEffect(() => { fetchAnimalMetadata(); }, [fetchAnimalMetadata]);

  const fetchFlies = useCallback(async () => {
    try {
      const { data } = await api.get('/api/pe/flies');
      const parsed = typeof data === 'string' ? JSON.parse(data) : data;

      setFlies(parsed);

      if (parsed.length) {
        setSelectedFly(parsed.includes(peLinkFly.current) ? peLinkFly.current : parsed[0]);
      } else {
        setSelectedFly(null);
      }
    } catch (err) {
      console.error("Couldn't fetch flies", err);
      setFlies([]);
      setSelectedFly(null);
    }
  }, []);

  const [ethogramFlies, setEthogramFlies] = useState([]);   // [{fly, available}]

  const fetchEthogramFlies = useCallback(async () => {
    try {
      const { data } = await api.get('/api/ethogram/flies');
      setEthogramFlies(typeof data === 'string' ? JSON.parse(data) : data);
    } catch (err) {
      console.error("Couldn't fetch ethogram flies", err);
      setEthogramFlies([]);
    }
  }, []);

  useEffect(() => { fetchEthogramFlies(); }, [fetchEthogramFlies]);

  // Blobs table interaction buttons: flies with interactions in the loaded experiment
  const [interactions, setInteractions] = useState({ available: false, path: null, identities: new Set() });
  const fetchInteractions = useCallback(async () => {
    try {
      const { data } = await api.get('/api/interactions/identities');
      const info = typeof data === 'string' ? JSON.parse(data) : data;
      setInteractions({ available: !!info?.available, path: info?.path ?? null, identities: new Set((info?.identities ?? []).map(Number)) });
    } catch (err) {
      console.error("Couldn't fetch the flies with interactions", err);
      setInteractions({ available: false, path: null, identities: new Set() });
    }
  }, []);

  useEffect(() => { fetchInteractions(); }, [fetchInteractions]);

  const fetchCurrentExperiment = useCallback(async () => {
    try {
      const { data } = await api.get('/api/current_experiment');
      const info = typeof data === 'string' ? JSON.parse(data) : data;
      setCurrentExperiment(info?.experiment ?? null);
      if (info?.experiment) rememberExperiment(info.experiment);   // this tab's (view.js)
      setExperimentInfo({ has_database: info?.has_database ?? true, has_blobs: !!info?.has_blobs, bundle: !!info?.bundle });
    } catch {
      setCurrentExperiment(null);
    }
  }, []);

  useEffect(() => { fetchCurrentExperiment(); }, [fetchCurrentExperiment]);

  // Ethoscope tab: enabled when a fly of the loaded experiment has an ethoscope run, here or
  // on cv1 (the tab then offers to copy it)
  const [ethoscopeAvailable, setEthoscopeAvailable] = useState(false);
  useEffect(() => {
    if (!currentExperiment) { setEthoscopeAvailable(false); return undefined; }
    let stale = false;
    let timer = null;
    // one retry: a failure (e.g. a request racing the experiment switch) must not gray the tab out
    const check = (retry) => api.get('/api/ethoscope/flies')
      .then(({ data }) => {
        const d = typeof data === 'string' ? JSON.parse(data) : data;
        if (!stale) setEthoscopeAvailable(!!(d?.available || d?.downloadable));
      })
      .catch(() => {
        if (stale) return;
        if (retry) timer = setTimeout(() => check(false), 3000);
        else setEthoscopeAvailable(false);
      });
    check(true);
    return () => { stale = true; clearTimeout(timer); };
  }, [currentExperiment]);
  useEffect(() => {
    if (!ethoscopeAvailable) setActiveTab((tab) => (tab === 'ethoscope' ? 'group_viewer' : tab));
  }, [ethoscopeAvailable]);

  // Blobs table "etho" button: show that fly's ethogram at the displayed frame.
  const [ethogramRequest, setEthogramRequest] = useState(null);   // { fly, frameNumber, nonce }
  const ethogramIdentities = useMemo(
    () => new Set(ethogramFlies.filter((f) => f.available).map((f) => Number(f.fly.split('__')[1]))),
    [ethogramFlies],
  );
  const openEthogram = useCallback((identity, frame) => {
    const suffix = `__${String(identity).padStart(2, '0')}`;
    const entry = ethogramFlies.find((f) => f.fly.endsWith(suffix));
    if (!entry) {
      log('warning', `No ethogram found for fly ${identity} of the loaded experiment`);
      return;
    }
    setIsPlaying(false);
    setEthogramRequest({ fly: entry.fly, frameNumber: frame, nonce: Date.now() });
    setActiveTab('ethogram');
  }, [ethogramFlies, log]);

  // QC tab pose charts: show that fly in the Pose tab (at that frame, if given)
  const [poseRequest, setPoseRequest] = useState(null);   // { fly, frameNumber, nonce }
  const openPose = useCallback((fly, frame) => {
    setIsPlaying(false);
    setPoseRequest({ fly, frameNumber: frame, nonce: Date.now() });
    setActiveTab('pose');
  }, []);

  // Pose tab "Label in SLEAP": that fly's frame in the SLEAP labels tab
  const [sleapRequest, setSleapRequest] = useState(null);   // { fly, frameNumber, nonce }
  const openSleap = useCallback((fly, frame) => {
    setIsPlaying(false);
    setSleapRequest({ fly, frameNumber: frame, nonce: Date.now() });
    setActiveTab('sleap_labels');
  }, []);

  const fetchFramerate = useCallback(async () => {
    try {
      const response = await api.get('/api/framerate');
      const data =
        typeof response.data === 'string'
          ? JSON.parse(response.data)
          : response.data;
      const raw =
        data?.framerate ??
        data?.RECORDING_FRAMERATE ??
        data;
      const numeric = Number(raw);
      if (Number.isFinite(numeric) && numeric > 0) {
        setRecordingFramerate(numeric);
        setVideoFrameRate(numeric);
      }
    } catch (error) {
      console.error('Error fetching recording framerate:', error);
    }
  }, []);

  useEffect(() => { fetchFramerate(); }, [fetchFramerate]);

  useEffect(() => { fetchFlies(); }, [fetchFlies]);

  // Ctrl+1 … Ctrl+9 switch tabs
  const hasDatabaseRef = useRef(true);
  hasDatabaseRef.current = experimentInfo.has_database && !experimentInfo.bundle;
  const missingRef = useRef({});
  missingRef.current = missing;
  useEffect(() => {
    const onKey = (e) => {
      if (!e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;   // Ctrl only, not Cmd/Alt/Shift combos (Ctrl+Shift+digit: PE fly, Annotate identity 10+)
      if (e.key === '1') { e.preventDefault(); setActiveTab('group_viewer'); }
      else if (e.key === '2') { e.preventDefault(); if (hasDatabaseRef.current && !missingRef.current.pe_validation) setActiveTab('proboscis_extension'); }
      else if (e.key === '3') { e.preventDefault(); if (hasDatabaseRef.current && !missingRef.current.ethogram) setActiveTab('ethogram'); }
      else if (e.key === '4') { e.preventDefault(); if (hasDatabaseRef.current) setActiveTab('qc'); }
      else if (e.key === '5') { e.preventDefault(); if (hasDatabaseRef.current && !missingRef.current.pose) setActiveTab('pose'); }
      else if (e.key === '6') { e.preventDefault(); setActiveTab('overview'); }
      else if (e.key === '7') { e.preventDefault(); setActiveTab('data_management'); }
      else if (e.key === '8') { e.preventDefault(); setActiveTab('monitor'); }
      else if (e.key === '9') { e.preventDefault(); setActiveTab('help'); }
      else if (e.key === '0') { e.preventDefault(); setActiveTab('data_collector'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Ctrl+Shift+1..9 select the Nth fly (only meaningful on the PE tab)
  useEffect(() => {
    const onKey = (e) => {
      if (!e.ctrlKey || !e.shiftKey || e.metaKey || e.altKey) return;
      if (activeTab !== 'proboscis_extension') return;
      const m = /^Digit([1-9])$/.exec(e.code);        // physical digit, Shift-proof
      if (!m) return;
      const n = parseInt(m[1], 10);
      if (n >= 1 && n <= flies.length) {
        e.preventDefault();
        setSelectedFly(flies[n - 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flies, activeTab]);

  // Light validation: drop rows with missing fields, round to integers.
  // Coordinates are kept in NATIVE space — scaling happens at draw time.
  const validateData = (dataArray) => {
    const filtered = dataArray.filter(
      (it) =>
        it.frame_number != null &&
        it.in_frame_index != null &&
        it.x != null &&
        it.y != null &&
        it.identity != null &&
        it.modified != null,
    );
    return filtered.map((it) => ({
      ...it,
      x: Math.round(it.x),
      y: Math.round(it.y),
      ZT: it.ZT,
    }));
  };

  // Placeholder: pose data is passed through unchanged for now.
  const validatePoseData = (dataArray) => dataArray;

  // ── Frame player: loads image + tracking + contours per frame, latest seek wins ──
  const showPoseRef = useRef(showPose);
  showPoseRef.current = showPose;

  // Tracking source: 'db' (the experiment's database), 'blobs' (idtrackerai's
  // blobs_collection*.npy of the frame's chunk, to check an ongoing run) or 'none'
  // (the recording only). Set from experimentInfo on every experiment load.
  const [trackingSource, setTrackingSource] = useState('db');
  const trackingSourceRef = useRef(trackingSource);
  trackingSourceRef.current = trackingSource;
  // File the displayed blobs come from, or why there are none ({path, mtime, error})
  const [blobsInfo, setBlobsInfo] = useState(null);
  // Source (id of /api/rois) whose settings segment each frame, or null
  const [segmentationSource, setSegmentationSource] = useState(null);
  const segmentationSourceRef = useRef(segmentationSource);
  segmentationSourceRef.current = segmentationSource;

  const playerRef = useRef(null);
  if (playerRef.current === null) {
    playerRef.current = new FramePlayer({
      load: async (n) => {
        const image = await api.get(`/api/frame/${n}`, { responseType: 'blob' });
        // Segmentation is costly: only ask for contours when they are drawn.
        const segment = segmentationSourceRef.current;
        const [tracking, preprocess] = await Promise.all([
          trackingSourceRef.current === 'none'
            ? { data: { tracking_data: [] } }
            : api.get(`/api/tracking/${n}?pose=${showPoseRef.current ? 1 : 0}&source=${trackingSourceRef.current}`),
          segment
            ? api.get(`/api/preprocess/${n}?source=${encodeURIComponent(segment)}`)
              .catch((error) => ({ data: { contours: [], error: error.response?.data?.error || error.message } }))
            : null,
        ]);
        const unwrap = (data) => (typeof data === 'string' ? JSON.parse(data) : data);
        return {
          frameNumber: n,
          url: URL.createObjectURL(image.data),
          blob: image.data,
          tracking: unwrap(tracking.data),
          segmentation: preprocess && unwrap(preprocess.data),
        };
      },
      onDisplay: (bundle) => {
        setFrame(bundle.url);
        setTrackingData(validateData(bundle.tracking.tracking_data || []));
        setTrackingPoseData(validatePoseData(bundle.tracking.pose || {}));
        setNumberOfAnimals(bundle.tracking.number_of_animals || 0);
        setBlobsInfo(bundle.tracking.blobs || null);
        setContoursData(bundle.segmentation?.contours || []);
        setSegmentation(bundle.segmentation);
      },
      onError: (n, error) => {
        console.error(`Error loading frame ${n}:`, error);
        log('error', `Could not load frame ${n}: ${error.response?.data?.error || error.message}`);
      },
    });
  }
  const player = playerRef.current;

  // { min, max: tracked frames (the recording's while nothing is tracked),
  //   recordingMin, recordingMax: frames that can be shown, chunksize }
  const [frameRange, setFrameRange] = useState(null);

  const fetchFrameRange = useCallback(async () => {
    try {
      const { data } = await api.get('/api/frame_range');
      const parsed = typeof data === 'string' ? JSON.parse(data) : data;
      const recordingMin = parsed.recording_min ?? undefined;
      const recordingMax = parsed.recording_max ?? undefined;
      const min = parsed.min_frame ?? recordingMin;
      const max = parsed.max_frame ?? recordingMax;
      setFrameRange({ min, max, recordingMin, recordingMax, chunksize: parsed.chunksize });
    } catch (error) {
      setFrameRange(null);   // no bounds rather than the previous experiment's
      console.error('Error fetching frame range:', error);
    }
  }, []);

  // Moving around is limited by the recording, not by the tracking
  const recordingRange = useMemo(
    () => ({ min: frameRange?.recordingMin, max: frameRange?.recordingMax }),
    [frameRange],
  );

  // Declared after fetchFrameRange: this handler calls it, and `const` is not
  // hoisted.
  const [useVal, setUseVal] = useState(false);

  // The server picks the source per experiment (validated for groups, raw for
  // single flies): read it at start-up and after every experiment load.
  const fetchUseVal = useCallback(() => {
    api.get('/api/use_val')
      .then(r => setUseVal(Boolean(r.data.use_val)))
      .catch(() => {});
  }, []);

  useEffect(() => { fetchUseVal(); }, [fetchUseVal]);

  const toggleUseVal = async (checked) => {
    try {
      const { data } = await api.post('/api/use_val', { use_val: checked });
      setUseVal(Boolean(data.use_val));
      fetchFrameRange();                 // bounds differ between the two tables
      player.invalidate();               // reload tracking from the new source
    } catch (e) {
      console.error('Could not switch validation source:', e);
    }
  };

  useEffect(() => { fetchFrameRange(); }, [fetchFrameRange]);

  useEffect(() => { player.seek(frameNumber); }, [player, frameNumber]);

  // Tracking rows include pose or not: cached frames are stale when it changes.
  const firstShowPose = useRef(true);
  useEffect(() => {
    if (firstShowPose.current) { firstShowPose.current = false; return; }
    player.invalidate();
  }, [player, showPose]);

  // Each loaded experiment starts on its database, else its blobs, else the recording only
  useEffect(() => {
    setTrackingSource(experimentInfo.has_database ? 'db' : experimentInfo.has_blobs ? 'blobs' : 'none');
  }, [experimentInfo]);

  // PE and Ethograms need the database
  useEffect(() => {
    if (!experimentInfo.has_database) {
      setActiveTab((tab) => (tab === 'proboscis_extension' || tab === 'ethogram' || tab === 'qc' || tab === 'pose' || tab === 'sleap_labels' || tab === 'annotate' ? 'group_viewer' : tab));
    } else if (experimentInfo.bundle) {
      setActiveTab((tab) => (tab === 'proboscis_extension' || tab === 'ethogram' || tab === 'qc' || tab === 'pose' || tab === 'sleap_labels' ? 'annotate' : tab));
    }
  }, [experimentInfo]);

  const firstTrackingSource = useRef(true);
  useEffect(() => {
    if (firstTrackingSource.current) { firstTrackingSource.current = false; return; }
    player.invalidate();
  }, [player, trackingSource]);

  const firstSegmentationSource = useRef(true);
  useEffect(() => {
    if (firstSegmentationSource.current) { firstSegmentationSource.current = false; return; }
    player.invalidate();
  }, [player, segmentationSource]);

  // Log each blobs_collection problem once, not once per frame
  const blobsError = trackingSource === 'blobs' ? blobsInfo?.error : null;
  useEffect(() => {
    if (blobsError) log('warning', blobsError);
  }, [blobsError, log]);

  // Playback: the player only advances once the next frame is loaded, so it never
  // runs ahead of the server. Speed = 2 x "Playback Framerate" recording frames per
  // second, as before; shown at up to PLAYBACK_FPS frames per second.
  const frameNumberRef = useRef(frameNumber);
  frameNumberRef.current = frameNumber;
  useEffect(() => {
    if (!isPlaying || !videoFrameRate) return undefined;
    const speed = 2 * Number(videoFrameRate);                    // recording frames / s
    const step = Math.max(1, Math.round(speed / PLAYBACK_FPS));
    // Started outside the tracked frames: loop over the recording, not back to the tracking
    const from = frameNumberRef.current;
    const tracked = frameRange && from >= frameRange.min && from <= frameRange.max;
    player.play({
      from,
      step,
      intervalMs: (1000 * step) / speed,
      min: tracked ? frameRange.min : frameRange?.recordingMin,
      max: tracked ? frameRange.max : frameRange?.recordingMax,
      onAdvance: setFrameNumber,
    });
    return () => player.stop();
  }, [player, isPlaying, videoFrameRate, frameRange]);

  // Native <select>s are themed by index.css; kept as a prop for EthogramViewer.
  const selectStyle = {};

  // Readout above the slider: position of the displayed frame.
  const firstRow = trackingData[0];
  const chunksize = firstRow?.chunksize ?? frameRange?.chunksize;

  // Everything that depends on the loaded experiment, refreshed after /api/load.
  const onExperimentLoaded = useCallback(async (firstFrame) => {
    // Load the new experiment's first frame, not the old frame number again.
    player.invalidate(firstFrame);
    setFrameNumber(firstFrame);
    fetchFramerate();
    fetchFrameRange();
    fetchUseVal();
    fetchAnimalMetadata();
    fetchEthogramFlies();
    fetchInteractions();
    fetchCurrentExperiment();
    await fetchFlies();
  }, [player, fetchCurrentExperiment, fetchFramerate, fetchFrameRange, fetchUseVal, fetchAnimalMetadata, fetchEthogramFlies, fetchInteractions, fetchFlies]);

  // Overview table "Open": load that experiment and show it in the Group viewer (or `tab`: the Annotate tab's queue).
  const openExperiment = useCallback(async (experiment, tab = 'group_viewer') => {
    try {
      const data = await postLoad(experiment);
      log('info', `Loaded ${experiment}`);
      setPickerKey((k) => k + 1);
      await onExperimentLoaded(data.first_frame ?? FIRST_FRAME);
      setActiveTab(tab);
    } catch (err) {
      log('error', `Failed to load ${experiment}: ${err.response?.data?.error ?? err.message}`);
    }
  }, [log, onExperimentLoaded]);

  // Monitor tab: load the fly's experiment (unless loaded) and show the fly in the Ethograms or Pose tab,
  // at the frame the viewer starts at (or the displayed one when the experiment is already loaded)
  // atFrame (optional): the frame to open the fly at (the Leg events tab's events), else the viewer's / the first one loaded
  const openFly = useCallback(async (experiment, fly, tab, atFrame = null) => {
    const flat = (name) => (name || '').replace(/\//g, '_').replace(/_arenas_(\d+)$/, '_arena$1');
    let frame = frameNumber;
    if (flat(currentExperiment) !== flat(experiment)) {
      try {
        const data = await postLoad(experiment);
        log('info', `Loaded ${experiment}`);
        setPickerKey((k) => k + 1);
        frame = data.first_frame ?? FIRST_FRAME;
        await onExperimentLoaded(frame);
      } catch (err) {
        log('error', `Failed to load ${experiment}: ${err.response?.data?.error ?? err.message}`);
        return;
      }
    }
    if (atFrame != null) frame = atFrame;
    setIsPlaying(false);
    if (tab === 'pose') {
      setPoseRequest({ fly, frameNumber: frame, nonce: Date.now() });
    } else {
      setEthogramRequest({ fly, frameNumber: frame, nonce: Date.now() });
    }
    setActiveTab(tab);
  }, [currentExperiment, frameNumber, log, onExperimentLoaded]);

  // Links ?tab=annotate&experiment=<name>&frame=<n> (server links.py, printed by flyhostel's
  // integrate-human-annotations): load the experiment unless it is the loaded one, then open the tab at that frame.
  const [annotateRequest, setAnnotateRequest] = useState(null);   // { experiment, frameNumber, nonce }
  // ?tab=proboscis_extension&experiment=<name>&fly=<identity or fly id>[&burst=<burst_id>]: the PE tab
  // on that fly and burst (server links.py pe_url; pe_composition.py records the video button from it)
  const [peRequest, setPeRequest] = useState(null);   // { fly, burstId, nonce }
  // ?tab=review[&set=<id>][&item=<id>]: the Review clips tab on that item (no experiment is loaded)
  const [reviewRequest, setReviewRequest] = useState(null);   // { set, item, nonce }
  const [reviewSeen, setReviewSeen] = useState(false);
  useEffect(() => { if (activeTab === 'review') setReviewSeen(true); }, [activeTab]);
  const [legEventsSeen, setLegEventsSeen] = useState(false);
  useEffect(() => { if (activeTab === 'leg_events') setLegEventsSeen(true); }, [activeTab]);
  const linkHandled = useRef(false);
  useEffect(() => {
    if (linkHandled.current) return;
    linkHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'review') {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      setReviewRequest({ set: params.get('set'), item: params.get('item'), nonce: Date.now() });
      setActiveTab('review');
      return;
    }
    // ?tab=flight / ?tab=leg_movements: tabs with their own queue (no experiment is loaded)
    if (['flight', 'leg_movements', 'leg_events'].includes(params.get('tab'))) {
      const tab = params.get('tab');
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      setActiveTab(tab);
      return;
    }
    if (['proboscis_extension', 'pe'].includes(params.get('tab'))) {
      const experiment = params.get('experiment');
      const flyParam = params.get('fly') ?? params.get('identity');
      const burst = Number.parseInt(params.get('burst') ?? params.get('burst_id'), 10);
      if (!experiment || !flyParam) return;
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      const flatName = (name) => (name || '').replace(/\//g, '_').replace(/_arenas_(\d+)$/, '_arena$1');
      const flyId = flyParam.includes('__')
        ? flyParam : `${flatName(experiment)}__${String(Number.parseInt(flyParam, 10)).padStart(2, '0')}`;
      peLinkFly.current = flyId;
      (async () => {
        try {
          const { data } = await api.get('/api/current_experiment');
          const info = typeof data === 'string' ? JSON.parse(data) : data;
          if (flatName(info?.experiment) !== flatName(experiment)) {
            const loaded = await postLoad(experiment);
            log('info', `Loaded ${experiment}`);
            setPickerKey((k) => k + 1);
            await onExperimentLoaded(loaded?.first_frame ?? FIRST_FRAME);
          }
        } catch (err) {
          log('error', `Link: failed to load ${experiment}: ${err.response?.data?.error ?? err.message}`);
          return;
        }
        setIsPlaying(false);
        setSelectedFly(flyId);
        setPeRequest({ fly: flyId, burstId: Number.isFinite(burst) ? burst : null, nonce: Date.now() });
        setActiveTab('proboscis_extension');
        log('info', `Link: ${flyId}${Number.isFinite(burst) ? `, burst ${burst}` : ''}`);
      })();
      return;
    }
    const experiment = params.get('experiment');
    const frame = Number.parseInt(params.get('frame'), 10);
    const tab = params.get('tab') || 'annotate';
    if (!experiment || !Number.isFinite(frame) || !['annotate', 'group_viewer'].includes(tab)) return;
    // a reload keeps what was done since, not the link
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    const flat = (name) => (name || '').replace(/\//g, '_').replace(/_arenas_(\d+)$/, '_arena$1');
    const open = async () => {
      const { data } = await api.get('/api/current_experiment');
      const info = typeof data === 'string' ? JSON.parse(data) : data;
      if (flat(info?.experiment) !== flat(experiment)) {
        await postLoad(experiment);
        log('info', `Loaded ${experiment}`);
        setPickerKey((k) => k + 1);
      }
      await onExperimentLoaded(frame);
    };
    (async () => {
      // a dropped connection (no response) gets a second try; a server error does not
      for (let attempt = 1; ; attempt += 1) {
        try {
          await open();
          break;
        } catch (err) {
          if (!err.response && attempt < 2) {
            log('warning', `Link: ${err.message}, trying again`);
            await new Promise((resolve) => setTimeout(resolve, 1000));
            continue;
          }
          log('error', `Link: failed to load ${experiment}: ${err.response?.data?.error ?? err.message}`);
          return;
        }
      }
      setIsPlaying(false);
      if (tab === 'annotate') setAnnotateRequest({ experiment: flat(experiment), frameNumber: frame, nonce: Date.now() });
      setActiveTab(tab);
      log('info', `Link: ${experiment}, frame ${frame}`);
    })();
  }, [log, onExperimentLoaded]);

  const switchToFly = useCallback(async (flyId) => {
    const experiment = flyId.split('__')[0];
    const current = selectedFly?.split('__')[0];
    if (experiment !== current) {
      // PEValidator's fly ids are flat (FlyHostel4_2X_2025-06-28_16-00-00, or
      // FlyHostel1_4X_2026-10-13_17-00-00_arena1); /api/load takes either form.
      const data = await postLoad(experiment);
      await onExperimentLoaded(data.first_frame ?? FIRST_FRAME);
    }
    setSelectedFly(flyId);
  }, [selectedFly, onExperimentLoaded]);
  

  return (
    <div style={{
      minHeight: '100vh',
      // leave room for the console docked at the bottom
      paddingBottom: consoleHeight(consoleOpen, consoleBodyHeight),
      boxSizing: 'border-box',
    }}>
      {/* ── App bar: title, experiment (shared across tabs), global toggles ── */}
      <header className={`app-bar${menuOpen ? ' menu-open' : ''}`}>
        <VersionTag onOpen={() => { setActiveTab('help'); setTimeout(() => document.getElementById('help-updates')?.scrollIntoView({ block: 'start' }), 50); }} />
        <img className="app-logo" src={`${import.meta.env.BASE_URL}logo.svg`} alt="" />
        <div className="app-title">
          <h1>FlyHostel Viewer</h1>
          <p>Liu Lab @ VIB-KU Leuven Center for Neuroscience</p>
        </div>

        <button className="app-menu-btn" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}
                title="Tracking source, theme, sign out">
          <i className={`fa ${menuOpen ? 'fa-times' : 'fa-bars'}`} />
        </button>

        <Logos />

        <SelectComponent
          key={`${selectedFly?.split('__')[0]}-${pickerKey}`}
          onExperimentChange={onExperimentLoaded}
        />

        <span className="spacer" />

        <div className="app-actions">
          <label className="chip" title="Database: the experiment's .db file. blobs_collection: idtrackerai's blobs_collection*.npy of the frame's chunk (idtrackerai/session_<chunk>/, most advanced step), e.g. to check an ongoing run. Grayed out when the experiment has none">
            Tracking
            <select value={trackingSource} onChange={(e) => setTrackingSource(e.target.value)}>
              <option value="db" disabled={!experimentInfo.has_database}>Database</option>
              <option value="blobs" disabled={!experimentInfo.has_blobs}>blobs_collection</option>
              <option value="none">None (recording only)</option>
            </select>
          </label>
          {trackingSource === 'blobs' && <BlobsSourceTag info={blobsInfo} />}
          <label className="chip check" title={trackingSource === 'db'
            ? 'Read tracking from IDENTITY_VAL (validated) instead of IDENTITY'
            : 'Only applies to the database'}>
            <input
              type="checkbox"
              checked={useVal}
              disabled={trackingSource !== 'db'}
              onChange={(e) => toggleUseVal(e.target.checked)}
            />
            Validated tracking
          </label>
          <button onClick={toggleTheme} title="Toggle light/dark theme">
            <i className={`fa ${themeName === 'light' ? 'fa-moon-o' : 'fa-sun-o'}`} style={{ marginRight: 6 }} />
            {themeName === 'light' ? 'Dark' : 'Light'}
          </button>
          <SignOut />
        </div>
      </header>

      {/* ── Tabs ── */}
      <nav className="tabs" ref={tabsRef}>
        <Tab id="data_collector" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+0" disabled={missingTab('data_collector')}>Data collector</Tab>
        <Tab id="group_viewer" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+1">Group viewer</Tab>
        <Tab id="proboscis_extension" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+2" disabled={noDatabase || bundleOnly || missingTab('pe_validation')}>Proboscis extension (PE)</Tab>
        <Tab id="leg_movements" activeTab={activeTab} setActiveTab={setActiveTab} disabled={missingTab('leg_validation')}>Leg movements</Tab>
        <Tab id="flight" activeTab={activeTab} setActiveTab={setActiveTab} disabled={missingTab('flight_validation')}>Flight</Tab>
        <Tab id="leg_events" activeTab={activeTab} setActiveTab={setActiveTab} disabled={missingTab('leg_validation')}>Leg events</Tab>
        <Tab id="ethogram" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+3" disabled={noDatabase || bundleOnly || missingTab('ethogram')}>Ethograms</Tab>
        <Tab id="ethoscope" activeTab={activeTab} setActiveTab={setActiveTab} disabled={!ethoscopeAvailable}>Ethoscope</Tab>
        <Tab id="qc" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+4" disabled={noDatabase || bundleOnly}>QC</Tab>
        <Tab id="annotate" activeTab={activeTab} setActiveTab={setActiveTab} disabled={noDatabase}>Annotate</Tab>
        <Tab id="review" activeTab={activeTab} setActiveTab={setActiveTab}>Review clips</Tab>
        <Tab id="drive_exchange" activeTab={activeTab} setActiveTab={setActiveTab}>Drive exchange</Tab>
        <Tab id="pose" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+5" disabled={noDatabase || bundleOnly || missingTab('pose')}>Pose</Tab>
        <Tab id="sleap_labels" activeTab={activeTab} setActiveTab={setActiveTab} disabled={noDatabase || bundleOnly || missingTab('sleap_labels')}>SLEAP labels</Tab>
        <Tab id="overview" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+6">Metadata overview</Tab>
        <Tab id="data_management" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+7">Data management</Tab>
        <Tab id="monitor" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+8">Monitor</Tab>
        <Tab id="help" activeTab={activeTab} setActiveTab={setActiveTab} shortcut="Ctrl+9">
          <i className="fa fa-question-circle-o" style={{ marginRight: 6 }} />How to use
        </Tab>
      </nav>

      {/* ── Group viewer: frame | tracking table + navigation ── */}
      <div className="tab-panel" style={{ display: activeTab === 'group_viewer' ? 'block' : 'none' }}>
        <div className="viewer" ref={viewerRef}>
          <div className="card viewer-frame">
            <FrameWithSquare
              imageURL={frame}
              videoFrameRate={videoFrameRate}
              trackingData={trackingData}
              contoursData={contoursData}
              roiOverlays={roiOverlays}
              frameNumber={frameNumber}
              setFrameNumber={setFrameNumber}
              isPlaying={isPlaying}
              setIsPlaying={setIsPlaying}
              number_of_animals={number_of_animals}
              poseData={trackingPoseData}
              ref={FrameWithSquareRef}
              displayWidth={frameSize.width}
              displayHeight={frameSize.height}
              nativeSize={nativeSize}
              onNativeSize={setNativeSize}
              showPose={showPose}
              labelField={labelField}
              colorByLabel={colorByLabel}
              magnifier={magnifier}
              onFrameClick={setFrameClick}
            />
          </div>

          {!narrow && <Splitter
            direction="vertical"
            title="Drag to resize the frame · double click to fit the window"
            onDragStart={() => { dragStartWidth.current = frameSize.width; }}
            onDrag={onFrameSplitterDrag}
            onReset={() => setFrameWidthShare(null)}
          />}

          <div className="viewer-side" style={narrow ? undefined : { height: Math.max(frameSize.height + 2, frameSize.available) }}>
            <section className={`card viewer-table${trackingOpen ? '' : ' viewer-table-closed'}`}>
              <div className="card-header viewer-table-header" onClick={toggleTracking} role="button" aria-expanded={trackingOpen}
                   title={trackingOpen ? 'Hide the tracking table' : 'Show the tracking table'}>
                <span>{trackingOpen ? '▾' : '▸'} Tracking</span>
                <span className="spacer" />
                <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
                  {trackingData.length} / {number_of_animals} animals detected
                </span>
              </div>
              {trackingOpen && <div className="scroll">
                <BlobsTable Data={trackingData} setFrameNumber={setFrameNumber}
                            frameRange={frameRange}
                            number_of_animals={number_of_animals}
                            animalMetadata={animalMetadata}
                            onOpenEthogram={openEthogram}
                            ethogramIdentities={ethogramIdentities}
                            interactions={interactions} />
              </div>}
              {trackingOpen && <CardResizer id="viewer-tracking" />}
            </section>

            <section className="card viewer-nav">
              <div className="card-header">
                Navigation
                <span className="spacer" />
                <div className="readout" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
                  <FrameJump
                    frameNumber={frameNumber}
                    chunksize={chunksize}
                    min={frameRange?.recordingMin}
                    max={frameRange?.recordingMax}
                    onSeek={(n) => { setIsPlaying(false); setFrameNumber(n); }}
                  />
                  {firstRow?.ZT && <span>ZT <b>{firstRow.ZT}</b></span>}
                </div>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Slider
                  isPlaying={isPlaying}
                  recordingFramerate={recordingFramerate}
                  frameNumber={frameNumber}
                  setFrameNumber={setFrameNumber}
                  minFrame={frameRange?.min}
                  maxFrame={frameRange?.max}
                />
                <Buttons
                  frameNumber={frameNumber}
                  setFrameNumber={setFrameNumber}
                  isPlaying={isPlaying}
                  setIsPlaying={setIsPlaying}
                  recordingFramerate={recordingFramerate}
                  frameRange={recordingRange}
                  active={activeTab === 'group_viewer'}
                />
                <div className="toolbar" style={{ justifyContent: 'center' }}>
                  <InteractiveText
                    value={videoFrameRate}
                    setValue={setVideoFrameRate}
                    id="playback_framerate"
                    labelText="Playback framerate"
                    title="Playback speed (2× this many recording frames per second) and frames skipped per mouse-wheel notch"
                  />
                  <FrameDisplayOptions
                    trackingData={trackingData}
                    showPose={showPose}
                    setShowPose={setShowPose}
                    labelField={labelField}
                    setLabelField={setLabelField}
                    colorByLabel={colorByLabel}
                    setColorByLabel={setColorByLabel}
                    magnifier={magnifier}
                    setMagnifier={setMagnifier}
                  />
                </div>
                <CvatLinks experiment={currentExperiment} frameNumber={frameNumber} />
              </div>
              <CardResizer id="viewer-navigation" />
            </section>

            <RoiPanel
              experiment={currentExperiment}
              segmentationSource={segmentationSource}
              setSegmentationSource={setSegmentationSource}
              onOverlaysChange={setRoiOverlays}
              segmentation={segmentation}
            />

            <ValidationCsvBuilder
              frameNumber={frameNumber}
              isPlaying={isPlaying}
              numberOfAnimals={number_of_animals}
              frameClick={frameClick}
              setFrameNumber={setFrameNumber}
            />
          </div>
        </div>
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'proboscis_extension' ? 'block' : 'none' }}>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <label className="field">
          Fly
          <select
            value={selectedFly || ""}
            onChange={e => setSelectedFly(e.target.value)}
          >
            {flies.map(fly => (
              <option key={fly} value={fly}>
                {fly}
              </option>
            ))}
          </select>
        </label>
        <span style={{ flex: 1 }} />
        <DeletePEAnnotations onDeleted={() => setPeReloadKey((k) => k + 1)} />
      </div>

      <PEValidator
            key={peReloadKey}
            fly={selectedFly}
            animalMetadata={animalMetadata}
            theme={theme}
            active={activeTab === 'proboscis_extension'}
            onRequestFly={switchToFly}
            request={peRequest}
        />
      </div>

      {/* Review clips: the items of a review set (proposed corrections, redone crops…), clip by clip, OK / Not OK (mounted when first shown) */}
      {(activeTab === 'review' || reviewSeen) && (
        <div className="tab-panel" style={{ display: activeTab === 'review' ? 'block' : 'none' }}>
          <Suspense fallback={<div style={{ padding: 12 }}>Loading…</div>}>
            <ReviewTab active={activeTab === 'review'} request={reviewRequest} />
          </Suspense>
        </div>
      )}

      {/* Leg movements: events of any fly (its own queue, not the loaded experiment) */}
      <div className="tab-panel" style={{ display: activeTab === 'leg_movements' ? 'block' : 'none' }}>
        <Suspense fallback={<div style={{ padding: 12 }}>Loading…</div>}>
          <LegValidator active={activeTab === 'leg_movements'} />
        </Suspense>
      </div>

      {/* Leg events: the leg-kick events of any fly with their calls and clips (LegEvents.js' parts; mounted when first shown) */}
      {(activeTab === 'leg_events' || legEventsSeen) && (
        <div className="tab-panel" style={{ display: activeTab === 'leg_events' ? 'block' : 'none' }}>
          <Suspense fallback={<div style={{ padding: 12 }}>Loading…</div>}>
            <LegEventsTab active={activeTab === 'leg_events'} experiment={currentExperiment} onOpenFly={openFly} />
          </Suspense>
        </div>
      )}

      {/* Flight: flight / jump candidates of any fly (its own queue, not the loaded experiment) */}
      <div className="tab-panel" style={{ display: activeTab === 'flight' ? 'block' : 'none' }}>
        <Suspense fallback={<div style={{ padding: 12 }}>Loading…</div>}>
          <FlightValidator active={activeTab === 'flight'} />
        </Suspense>
      </div>

      <div style={{ display: activeTab === 'ethogram' ? 'block' : 'none' }}>
        <Suspense fallback={<div style={{ padding: 12 }}>Loading…</div>}>
          <EthogramViewer
            flies={ethogramFlies}
            request={ethogramRequest}
            animalMetadata={animalMetadata}
            active={activeTab === 'ethogram'}
            theme={theme}
            themeName={themeName}
            selectStyle={selectStyle}
            onOpenInViewer={(fn) => {
              setFrameNumber(fn);
              setActiveTab('group_viewer');
            }}
            onOpenInPose={openPose}
          />
        </Suspense>
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'ethoscope' ? 'block' : 'none' }}>
        <EthoscopeTab active={activeTab === 'ethoscope'} currentExperiment={currentExperiment} />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'qc' ? 'block' : 'none' }}>
        <QcTab
          active={activeTab === 'qc'}
          currentExperiment={currentExperiment}
          useVal={useVal}
          onOpenFrame={(fn) => {
            setIsPlaying(false);
            setFrameNumber(fn);
            setActiveTab('group_viewer');
          }}
          onOpenPose={openPose}
          onOpenAnnotate={(fn) => {
            setAnnotateRequest({ experiment: (currentExperiment || '').replace(/\//g, '_').replace(/_arenas_(\d+)$/, '_arena$1'), frameNumber: fn, nonce: Date.now() });
            setActiveTab('annotate');
          }}
        />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'annotate' ? 'block' : 'none' }}>
        <AnnotateTab
          active={activeTab === 'annotate'}
          currentExperiment={currentExperiment}
          viewerFrame={frameNumber}
          request={annotateRequest}
          refresh={annotateRefresh}
          onOpenExperiment={(experiment) => openExperiment(experiment, 'annotate')}
          onOpenReview={(set) => { setReviewRequest({ set, item: null, nonce: Date.now() }); setActiveTab('review'); }}
          onOpenFrame={(fn) => {
            setIsPlaying(false);
            setFrameNumber(fn);
            setActiveTab('group_viewer');
          }}
        />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'drive_exchange' ? 'block' : 'none' }}>
        <DriveExchangeTab
          active={activeTab === 'drive_exchange'}
          currentExperiment={currentExperiment}
          onOpenExperiment={openExperiment}
          onOpenFrame={(fn) => {
            setAnnotateRequest({ experiment: (currentExperiment || '').replace(/\//g, '_').replace(/_arenas_(\d+)$/, '_arena$1'), frameNumber: fn, nonce: Date.now() });
            setActiveTab('annotate');
          }}
          onAnnotationsChanged={() => setAnnotateRefresh((k) => k + 1)}
        />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'pose' ? 'block' : 'none' }}>
        <PoseTab
          active={activeTab === 'pose'}
          currentExperiment={currentExperiment}
          request={poseRequest}
          viewerFrame={frameNumber}
          framerate={recordingFramerate}
          chunksize={chunksize}
          ethogramFlies={ethogramFlies}
          onOpenInViewer={(fn) => {
            setIsPlaying(false);
            setFrameNumber(fn);
            setActiveTab('group_viewer');
          }}
          onOpenInEthogram={(fly, fn) => {
            // the Group viewer follows too, so both show this frame
            setFrameNumber(fn);
            openEthogram(Number(fly.split('__').pop()), fn);
          }}
          onLabelInSleap={openSleap}
        />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'sleap_labels' ? 'block' : 'none' }}>
        <SleapLabelsTab
          active={activeTab === 'sleap_labels'}
          currentExperiment={currentExperiment}
          request={sleapRequest}
          viewerFrame={frameNumber}
          onOpenInPose={openPose}
        />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'overview' ? 'block' : 'none' }}>
        <OverviewTab
          active={activeTab === 'overview'}
          currentExperiment={currentExperiment}
          onOpenExperiment={openExperiment}
        />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'data_management' ? 'block' : 'none' }}>
        <DataManagementTab active={activeTab === 'data_management'} currentExperiment={currentExperiment} />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'monitor' ? 'block' : 'none' }}>
        <MonitorTab active={activeTab === 'monitor'} onOpenExperiment={openExperiment} onOpenFly={openFly} />
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'data_collector' ? 'block' : 'none' }}>
        {visitedCollector && (
          <Suspense fallback={<div className="card card-body">Loading…</div>}>
            <DataCollectorTab active={activeTab === 'data_collector'} onOpenExperiment={openExperiment} />
          </Suspense>
        )}
      </div>

      <div className="tab-panel" style={{ display: activeTab === 'help' ? 'block' : 'none' }}>
        <HelpTab />
      </div>

      <MessageConsole theme={theme} />
    </div>
  );
}

export default App;