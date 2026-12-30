// What the "Prepare scenes" card shows of GET /api/annotate/unprepared (PrepareScenes.js), without React: tested in
// prepareList.test.js

// jobs: {experiment (flat): job} started from this page, as they were at the start: the list's own is of the same job
// further on, or of an earlier (failed) one
export function jobOf(item, jobs = {}) {
  const started = jobs[item.experiment];
  return started && started.id !== item.job?.id ? started : item.job || null;
}
export const isPreparing = (item, jobs, starting) => !!starting?.has(item.experiment) || jobOf(item, jobs)?.status === 'running';

// one line on a job: which step, how far, or what it waits for
export function jobText(job) {
  if (!job) return '';
  if (job.status === 'failed') return `failed: ${job.error || '?'}`;
  if (job.status !== 'running') return job.status;
  const items = job.items || [];
  const i = items.findIndex((it) => it.status === 'running');
  if (i < 0) return 'starting…';
  const it = items[i];
  if ((it.stage || '').startsWith('waiting')) return 'waiting for a free slot';
  const pct = it.progress > 0 ? ` ${Math.round(100 * it.progress)} %` : '';
  return `${it.name}${pct} (step ${i + 1} of ${items.length})`;
}

// 0–1 over the job's steps
export function jobProgress(job) {
  const items = job?.items || [];
  if (!items.length) return 0;
  return items.reduce((sum, it) => sum + (it.status === 'done' ? 1 : it.progress || 0), 0) / items.length;
}

// group sizes in the list, smallest first: [[2, 90], [3, 41], …]
export function sizesOf(items) {
  const count = new Map();
  items.forEach((it) => count.set(it.n_animals, (count.get(it.n_animals) || 0) + 1));
  return [...count].sort((a, b) => a[0] - b[0]);
}

export function filterItems(items, { text = '', size = '' } = {}) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((it) => (size === '' || it.n_animals === Number(size))
    && words.every((w) => it.experiment.toLowerCase().includes(w)));
}
