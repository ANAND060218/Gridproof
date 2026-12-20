const AUTHORITY_PRIORITY = Object.freeze({
  'Approved Change Order': 4,
  Addendum: 3,
  'Specification Section': 2,
  'Drawing Note': 1,
});

function buildPriorityMap(precedenceOrder) {
  if (!Array.isArray(precedenceOrder) || precedenceOrder.length === 0) {
    return AUTHORITY_PRIORITY;
  }
  const map = {};
  precedenceOrder.forEach((type, index) => {
    map[type] = precedenceOrder.length - index;
  });
  return map;
}

export function resolvePrecedence(sources, precedenceOrder = null) {
  if (!Array.isArray(sources)) {
    throw new Error('Sources must be provided as an array.');
  }

  if (sources.length === 0) {
    return {
      winner: null,
      overridden: [],
      reason: 'No governing source was supplied.',
    };
  }

  const priorityMap = buildPriorityMap(precedenceOrder);
  const ranked = sources.map((source, index) => {
    const priority = priorityMap[source?.type] ?? AUTHORITY_PRIORITY[source?.type];
    if (priority === undefined) {
      throw new Error(`Unsupported authority type: ${source?.type ?? 'unknown'}.`);
    }
    return { source, index, priority };
  });

  ranked.sort((left, right) => right.priority - left.priority || left.index - right.index);
  const [winner, ...overridden] = ranked;
  const tied = overridden.some((item) => item.priority === winner.priority);
  const reason = tied
    ? `Two or more ${winner.source.type} sources apply; review all tied sources.`
    : `${winner.source.type} governs over lower-authority sources${overridden.length ? `, including ${[...new Set(overridden.map(({ source }) => source.type))].join(', ')}` : ''}.`;

  return {
    winner: winner.source,
    overridden: overridden.map(({ source }) => source),
    tied,
    reason,
  };
}
