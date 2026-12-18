export const DEFAULT_CONFIG = Object.freeze({
  targetProjectKey: null,
  targetSpaceId: null,
  rfiProjects: [],
  rfiIssueTypes: ['rfi', 'request for information'],
  rfiLabel: 'gridproof-rfi',
  fieldMap: {
    question: 'description',
    discipline: 'plumbline',
    drawingSheet: 'parse',
    location: 'parse',
  },
  specSpaces: [],
  specPageIds: [],
  replyMode: 'auto',
  responseDays: 5,
  holidays: [],
  precedenceOrder: ['Approved Change Order', 'Addendum', 'Specification Section', 'Drawing Note'],
  disciplines: ['structural', 'mechanical', 'electrical', 'fire-life-safety'],
  botIgnoreList: [],
  units: ['mm', 'cm', 'm', 'km', '"', '″', 'inch', 'inches', 'ft', 'feet', 'yd', 'psi', 'ksi', 'kpa', 'mpa', 'gpa', 'kn', 'kg', 'lb', 'lbs', 'hr', 'hrs', 'hour', 'hours', '°c', '°f'],
  decimalSeparator: '.',
  nonDrawingPrefixes: ['RFI', 'CO', 'ASI', 'CLSD', 'ENGS', 'UL', 'ASTM', 'NFPA', 'ANSI', 'ISO', 'AISC', 'ACI'],
  approvedStatusNames: ['Approved', 'Done'],
  coordinatorGroup: '',
  reviewerGroup: '',
  syncNativeJiraFields: false,
  disciplineKeywords: null,
  urgencyToPriority: {
    high: 'High',
    medium: 'Medium',
    normal: 'Low',
  },
  llmEnabled: false,
  llmDailyCap: 50,
});

function toStringArray(value, fallback) {
  if (!Array.isArray(value)) {
    return [...fallback];
  }
  return value.map((item) => String(item).trim()).filter(Boolean);
}

export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const parsedDays = Number.parseInt(source.responseDays, 10);
  const parsedCap = Number.parseInt(source.llmDailyCap, 10);

  return {
    ...DEFAULT_CONFIG,
    targetProjectKey: typeof source.targetProjectKey === 'string' && source.targetProjectKey.trim()
      ? source.targetProjectKey.trim()
      : null,
    targetSpaceId: typeof source.targetSpaceId === 'string' && source.targetSpaceId.trim()
      ? source.targetSpaceId.trim()
      : null,
    rfiProjects: toStringArray(source.rfiProjects, DEFAULT_CONFIG.rfiProjects),
    rfiIssueTypes: toStringArray(source.rfiIssueTypes, DEFAULT_CONFIG.rfiIssueTypes),
    rfiLabel: typeof source.rfiLabel === 'string' && source.rfiLabel.trim()
      ? source.rfiLabel.trim()
      : DEFAULT_CONFIG.rfiLabel,
    fieldMap: {
      ...DEFAULT_CONFIG.fieldMap,
      ...(source.fieldMap && typeof source.fieldMap === 'object' ? source.fieldMap : {}),
    },
    specSpaces: toStringArray(source.specSpaces, DEFAULT_CONFIG.specSpaces),
    specPageIds: toStringArray(source.specPageIds, DEFAULT_CONFIG.specPageIds),
    replyMode: ['auto', 'jsm_public', 'jira_comment'].includes(source.replyMode)
      ? source.replyMode
      : 'auto',
    responseDays: Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 60
      ? parsedDays
      : DEFAULT_CONFIG.responseDays,
    holidays: toStringArray(source.holidays, DEFAULT_CONFIG.holidays),
    precedenceOrder: source.precedenceOrder?.length
      ? toStringArray(source.precedenceOrder, DEFAULT_CONFIG.precedenceOrder)
      : [...DEFAULT_CONFIG.precedenceOrder],
    disciplines: source.disciplines?.length
      ? toStringArray(source.disciplines, DEFAULT_CONFIG.disciplines)
      : [...DEFAULT_CONFIG.disciplines],
    botIgnoreList: toStringArray(source.botIgnoreList, DEFAULT_CONFIG.botIgnoreList),
    units: source.units?.length
      ? toStringArray(source.units, DEFAULT_CONFIG.units)
      : [...DEFAULT_CONFIG.units],
    decimalSeparator: source.decimalSeparator === ',' ? ',' : '.',
    nonDrawingPrefixes: source.nonDrawingPrefixes?.length
      ? toStringArray(source.nonDrawingPrefixes, DEFAULT_CONFIG.nonDrawingPrefixes)
      : [...DEFAULT_CONFIG.nonDrawingPrefixes],
    approvedStatusNames: source.approvedStatusNames?.length
      ? toStringArray(source.approvedStatusNames, DEFAULT_CONFIG.approvedStatusNames)
      : [...DEFAULT_CONFIG.approvedStatusNames],
    coordinatorGroup: typeof source.coordinatorGroup === 'string' ? source.coordinatorGroup.trim() : '',
    reviewerGroup: typeof source.reviewerGroup === 'string' ? source.reviewerGroup.trim() : '',
    syncNativeJiraFields: typeof source.syncNativeJiraFields === 'boolean' ? source.syncNativeJiraFields : DEFAULT_CONFIG.syncNativeJiraFields,
    disciplineKeywords: source.disciplineKeywords && typeof source.disciplineKeywords === 'object' ? source.disciplineKeywords : null,
    urgencyToPriority: {
      ...DEFAULT_CONFIG.urgencyToPriority,
      ...(source.urgencyToPriority && typeof source.urgencyToPriority === 'object' ? source.urgencyToPriority : {}),
    },
    llmEnabled: typeof source.llmEnabled === 'boolean' ? source.llmEnabled : DEFAULT_CONFIG.llmEnabled,
    llmDailyCap: Number.isInteger(parsedCap) && parsedCap >= 1 && parsedCap <= 1000
      ? parsedCap
      : DEFAULT_CONFIG.llmDailyCap,
  };
}
