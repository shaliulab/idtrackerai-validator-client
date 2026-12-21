// The Metadata overview tab's loading line: "Loading metadata… 12 s · 340 of 812 databases · slow: server busy".
// `progress` is GET /api/overview/progress (null with an older server).

// Seconds after which a load counts as slow, and load per core above which the server is busy.
export const SLOW_AFTER_S = 10;
export const BUSY_LOAD_PER_CPU = 1;

const PHASES = {
  databases: 'reading the databases',
  sheets: 'reading the metadata sheets (experiments not analyzed yet)',
  deg: 'counting the DEG labels',
  nights: 'matching flies across nights',
};

export function phaseText(progress) {
  if (!progress?.running) return null;
  if (progress.phase === 'databases' && progress.total) return `${progress.done} of ${progress.total} databases`;
  return PHASES[progress.phase] || null;
}

// `slow: server busy (load 85 on 64 cores)` once the load took SLOW_AFTER_S and the 1-min load average
// is above the number of cores; `slow` alone when the server is not busy (e.g. a cold disk).
export function slowText(seconds, progress) {
  if (seconds < SLOW_AFTER_S) return null;
  const load = progress?.load?.[0];
  const cpus = progress?.cpus;
  if (load == null || !cpus) return null;
  if (load / cpus >= BUSY_LOAD_PER_CPU) return `slow: server busy (load ${Math.round(load)} on ${cpus} cores)`;
  return `slow (server load ${Math.round(load)} on ${cpus} cores: probably a cold disk)`;
}

export function loadingText(seconds, refreshing) {
  return `${refreshing ? 'Re-reading' : 'Loading'} metadata… ${Math.max(0, Math.floor(seconds))} s`;
}

// Why a control waiting for the table is grayed out.
export const NEEDS_DATA = 'Available once the metadata of every experiment is read (loading…)';
