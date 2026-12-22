// The Annotate tab's "Fragment labels:" line: batches of fragment labels (swap completion, solver, decisions) from
// /api/annotate/scenes' fragment_batches. The server says whether each still counts (fragment_labels.batch_status):
// `status` in_force / resolved / undone, `in_force` = its labels still in force, `why` = what resolved the others
// (withdrawn / replaced by a later batch, overridden by boxes a person saved, a batch only withdrawing labels).

// a batch shown as resolved (greyed, ✓) instead of as an open warning
export function isResolvedBatch(b) {
  return !!b && !b.undone && b.status === 'resolved';
}

// its tooltip
export function batchTitle(b, when = (t) => new Date(t * 1000).toLocaleString()) {
  const head = `${b.note || b.kind} · ${when(b.t)} · ${b.author}`;
  const why = b.why || [];
  if (isResolvedBatch(b)) return `Resolved (no longer in force): ${why.length ? why.join('\n') : 'its labels no longer count'}\n${head}`;
  if (b.status === 'in_force' && b.in_force != null && b.in_force < b.n) {
    return `${b.in_force} of ${b.n} labels in force${why.length ? `; the others: ${why.join('; ')}` : ''}\n${head}`;
  }
  return head;
}
