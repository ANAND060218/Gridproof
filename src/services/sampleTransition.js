export function selectSampleTransition(transitions, names) {
  for (const name of names?.length ? names : ['Approved', 'Done']) {
    if (/cancel|reject|declin|withdraw|won.t do/i.test(name)) continue;
    const target = transitions.find(t => t.to?.name?.toLowerCase() === name.toLowerCase());
    if (target) return target;
  }
  return null;
}

// Only used on new sample issues. Never treat an intermediate state as approval.
export function nextSampleStep(transitions, names, visited) {
  const eligible = transitions.filter(t => t.id && !visited.has(t.id));
  const approval = selectSampleTransition(eligible, names);
  if (approval) return { id: approval.id, complete: true };
  const progress = selectSampleTransition(eligible, ['In Progress', 'In Review', 'Pending']);
  return progress ? { id: progress.id, complete: false } : null;
}
