import { toPlainText } from './adfText';

export function isRfiIssue(issue, config = null) {
  const fields = issue?.fields ?? {};
  const labels = fields.labels ?? issue?.labels ?? [];
  const isSample = labels.some((label) => typeof label === 'string' && label.toLowerCase() === 'plumbline-sample');
  const projectKey = (fields.project?.key ?? issue?.projectKey ?? '').toLowerCase();
  const configuredProjects = config?.rfiProjects?.map((key) => key.toLowerCase()) ?? [];
  if (!isSample && configuredProjects.length > 0 && !configuredProjects.includes(projectKey)) {
    return false;
  }
  const issueType = fields.issuetype?.name ?? issue?.issueType?.name ?? '';
  const summary = fields.summary ?? issue?.summary ?? '';
  const configuredTypes = config?.rfiIssueTypes?.map((t) => t.toLowerCase()) ?? [];
  const configuredLabel = config?.rfiLabel?.toLowerCase();

  const matchesConfiguredType = configuredTypes.length > 0
    ? configuredTypes.includes(issueType.toLowerCase())
    : /(?:^|\b)rfi(?:\b|[-\s])/i.test(issueType);

  return matchesConfiguredType
    || labels.some((label) => typeof label === 'string' && (
      /^(?:plumbline-)?rfi$/i.test(label)
      || (configuredLabel && label.toLowerCase() === configuredLabel)
    ))
    || /^\s*\[?RFI(?:-\d+)?\]?[:\s-]/i.test(summary);
}

const DEFAULT_NON_DRAWING_PREFIXES = ['RFI', 'CO', 'ASI', 'CLSD', 'ENGS', 'SRFI', 'UL', 'ASTM', 'NFPA', 'ACI', 'AISC', 'ANSI', 'ISO', 'CSI', 'IBC', 'ASHRAE', 'IEEE', 'NEC', 'OSHA'];

function getDiscipline(text, disciplineKeywords = null) {
  if (disciplineKeywords && typeof disciplineKeywords === 'object') {
    for (const [disc, words] of Object.entries(disciplineKeywords)) {
      if (Array.isArray(words) && words.some((w) => text.toLowerCase().includes(String(w).toLowerCase()))) {
        return disc;
      }
    }
  }
  if (/\bfire\s?stop(?:ping)?\b|\brated wall\b|\bfire damper\b|\bsprinkler\b|\bstandpipe\b|\bfire alarm\b|\begress\b/i.test(text)) {
    return 'fire-life-safety';
  }
  if (/\bhvac\b|\bduct\b|\bmechanical\b|\bpipe\b|\bpiping\b|\bchiller\b|\bahu\b|\bvav\b|\bboiler\b|\bplumbing\b/i.test(text)) {
    return 'mechanical';
  }
  if (/\belectrical\b|\bcable tray\b|\bconduit\b|\bpanel(?:board)?\b|\bswitchgear\b|\btransformer\b|\bbreaker\b|\blighting\b/i.test(text)) {
    return 'electrical';
  }
  if (/\bconcrete\b|\bslab\b|\bstructural\b|\breinforcement\b|\brebar\b|\bbeam\b|\bcolumn\b|\bfooting\b|\bfoundation\b|\bsteel\b|\banchor\b/i.test(text)) {
    return 'structural';
  }
  return 'unclassified';
}

function getUrgency(text) {
  if (/\b(today|tomorrow|immediately|urgent|critical|crew waiting|work stopped)\b/i.test(text)) {
    return 'high';
  }
  if (/\b(pour|next week|deadline|schedule)\b/i.test(text)) {
    return 'medium';
  }
  return 'normal';
}

export function getImpactFlags(text) {
  return {
    costImpact: /\b(change order|cost|budget|rework|discrepancy|supersede|thickness|relocate|core|sleeve)\b/i.test(text),
    scheduleImpact: /\b(pour|today|tomorrow|immediately|urgent|critical|crew waiting|work stopped|next week|deadline|schedule)\b/i.test(text),
  };
}

const LOCATION_PATTERN = /\b(?:[Gg]rid|[Zz]one|[Aa]rea|[Rr]oom|[Bb]ay|[Cc]olumn|[Ll]evel|[Ff]loor|[Ss]ection|[Bb]uilding|[Ww]ing)\s+(?:[A-Z]{1,3}[- ]?)?\d+[A-Z]?\b|\b(?:\d+(?:st|nd|rd|th)\s+[Ff]loor|[Nn]orth|[Ss]outh|[Ee]ast|[Ww]est)\s+(?:[Ww]ing|[Ee]levation|[Ss]ide)\b/;
const NAMED_ZONE_PATTERN = /\b(?:stairwell|lobby|roof|penthouse|shaft|corridor|facade|elevation|basement|podium|mechanical\s+room|electrical\s+room|server\s+room|boiler\s+room|substation|loading\s+dock|courtyard|garage|slab\s+edge|riser)\b/i;
const EXPLICIT_DRAWING_REFERENCE = /\b(?:drawing|dwg|sheet|plan|detail)\b/i;
const PREFIXED_DRAWING_PATTERN = /\b(?:Drawing|Dwg|Sheet)\s+([A-Z]{1,3}[- ]?\d{2,}[A-Z]?)\b/g;
const HYPHEN_DRAWING_PATTERN = /\b([A-Z]{1,3}-\d{2,}[A-Z]?)\b/g;

export function getUnverifiedDrawings(text, { nonDrawingPrefixes = DEFAULT_NON_DRAWING_PREFIXES } = {}) {
  const excluded = new Set(nonDrawingPrefixes.map((p) => p.toUpperCase()));
  const found = [];
  for (const match of String(text ?? '').matchAll(PREFIXED_DRAWING_PATTERN)) {
    found.push(match[1].trim());
  }
  for (const match of String(text ?? '').matchAll(HYPHEN_DRAWING_PATTERN)) {
    found.push(match[1].trim());
  }
  const drawings = [...new Set(found)].filter((drawing) => {
    const prefix = drawing.match(/^([A-Z]+)/)?.[1] ?? '';
    return !excluded.has(prefix);
  });
  return drawings.map((drawing) => ({
    drawing,
    note: `Drawing ${drawing} values are reported in the RFI text only; gridproof did not independently verify the drawing file.`,
  }));
}

export function analyzeRfiQuestion({ summary = '', description = '', config = null } = {}) {
  if (typeof summary !== 'string') {
    throw new Error('RFI summary must be a string.');
  }

  const questionText = [summary, toPlainText(description)].filter(Boolean).join('\n').trim();
  const missingInformation = [];
  const nonDrawingPrefixes = config?.nonDrawingPrefixes ?? DEFAULT_NON_DRAWING_PREFIXES;
  const drawings = getUnverifiedDrawings(questionText, { nonDrawingPrefixes });
  const hasLocation = LOCATION_PATTERN.test(questionText) || NAMED_ZONE_PATTERN.test(questionText);
  const mentionsDrawing = EXPLICIT_DRAWING_REFERENCE.test(questionText);

  if (!questionText) {
    missingInformation.push('RFI question');
  }
  if (!hasLocation) {
    missingInformation.push('Exact grid/zone or room location');
  }
  if (mentionsDrawing && drawings.length === 0) {
    missingInformation.push('Affected drawing sheet or detail');
  }

  const clarificationQuestions = [];
  if (missingInformation.includes('Exact grid/zone or room location')) {
    clarificationQuestions.push('Which exact grid, zone, or room is affected?');
  }
  if (missingInformation.includes('Affected drawing sheet or detail')) {
    clarificationQuestions.push('Which drawing sheet or detail should be reviewed?');
  }

  return {
    status: missingInformation.length > 0 ? 'awaiting_clarification' : 'evidence_pending',
    discipline: getDiscipline(questionText, config?.disciplineKeywords ?? null),
    urgency: getUrgency(questionText),
    impactFlags: getImpactFlags(questionText),
    unverifiedDrawings: drawings,
    questionText,
    missingInformation,
    clarificationQuestion: clarificationQuestions.join(' '),
    note: 'No answer has been drafted; source evidence and citations must be retrieved and verified first.',
  };
}
