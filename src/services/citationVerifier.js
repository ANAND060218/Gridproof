const DEFAULT_UNITS = ['mm', 'cm', 'm', 'km', '"', '″', 'inch', 'inches', 'ft', 'feet', 'yd', 'psi', 'ksi', 'kpa', 'mpa', 'gpa', 'kn', 'kg', 'lb', 'lbs', 'hr', 'hrs', 'hour', 'hours', '°c', '°f'];
const SECTION_PATTERN = /\b(?:section\s*)?(\d{2}\s\d{2}\s\d{2})\b/gi;
const STANDARD_CODE_PATTERN = /\b(UL|ASTM|NFPA|ACI|AISC)\s*[- ]?([A-Z]?\d+(?:[.-]\d+)*)\b/gi;

const UNIT_ALIASES = Object.freeze({
  '"': 'inch',
  '″': 'inch',
  inches: 'inch',
  feet: 'ft',
  lbs: 'lb',
  hrs: 'hr',
  hour: 'hr',
  hours: 'hr',
});

export function parseNumberToken(raw, decimalSeparator = '.') {
  const str = String(raw).trim();
  if (decimalSeparator === ',') {
    const normalized = str.replace(/\./g, '').replace(',', '.');
    return Number.parseFloat(normalized);
  }
  const normalized = str.replace(/,/g, '');
  return Number.parseFloat(normalized);
}

function buildMeasurementPattern(units = DEFAULT_UNITS) {
  const escaped = units
    .filter((u) => u !== 'in' && u !== 'n')
    .map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  return new RegExp(`(?<![A-Za-z0-9.])(\\d{1,3}(?:,\\d{3})*(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?)\\s?(${escaped})(?![A-Za-z])`, 'gi');
}

export function extractMeasurementFacts(text, { units = DEFAULT_UNITS, decimalSeparator = '.' } = {}) {
  const pattern = buildMeasurementPattern(units);
  const facts = [];
  for (const match of String(text ?? '').matchAll(pattern)) {
    const value = parseNumberToken(match[1], decimalSeparator);
    const rawUnit = match[2].toLowerCase();
    const unit = UNIT_ALIASES[rawUnit] ?? rawUnit;
    if (Number.isFinite(value)) {
      facts.push({ kind: 'measurement', value, unit, raw: match[0].trim() });
    }
  }
  return facts;
}

export function extractSectionFacts(text) {
  const facts = [];
  for (const match of String(text ?? '').matchAll(SECTION_PATTERN)) {
    facts.push({ kind: 'section', code: match[1].replace(/\s+/g, ' ').trim(), raw: match[0].trim() });
  }
  return facts;
}

export function extractStandardCodeFacts(text) {
  const facts = [];
  for (const match of String(text ?? '').matchAll(STANDARD_CODE_PATTERN)) {
    const code = `${match[1].toUpperCase()} ${match[2].toUpperCase()}`;
    facts.push({ kind: 'standard', code, raw: match[0].trim() });
  }
  return facts;
}

function factMatchesSource(fact, sourceFacts) {
  if (fact.kind === 'section') {
    return sourceFacts.some((sf) => sf.kind === 'section' && sf.code === fact.code);
  }
  if (fact.kind === 'standard') {
    return sourceFacts.some((sf) => sf.kind === 'standard' && sf.code === fact.code);
  }
  return sourceFacts.some((sf) => sf.kind === 'measurement' && sf.unit === fact.unit && sf.value === fact.value);
}

function findSourceForMarker(marker, citations) {
  return citations.find((citation) => {
    const key = citation.marker ?? citation.id;
    return typeof key === 'string' && key === marker;
  });
}

export function verifyDraftCitations(draft, citations, { units = DEFAULT_UNITS, decimalSeparator = '.' } = {}) {
  if (typeof draft !== 'string' || !Array.isArray(citations)) {
    throw new Error('A draft string and citations array are required.');
  }

  const unverifiedSentences = [];
  const verifiedCitations = [];
  let verifiedCount = 0;

  for (const rawSentence of draft.split(/(?<=[.!?])\s+(?=[A-Z\[])/)) {
    const sentence = rawSentence.trim();
    if (!sentence) {
      continue;
    }

    const markers = [...sentence.matchAll(/\[([^\]]+)\]/g)].map(([, marker]) => marker);
    const sentenceFacts = [
      ...extractMeasurementFacts(sentence, { units, decimalSeparator }),
      ...extractSectionFacts(sentence),
      ...extractStandardCodeFacts(sentence),
    ];
    const sources = markers.map((marker) => findSourceForMarker(marker, citations)).filter(Boolean);
    const sourceFacts = sources.flatMap((source) => [
      ...extractMeasurementFacts(source.text ?? '', { units, decimalSeparator }),
      ...extractSectionFacts(source.text ?? ''),
      ...extractStandardCodeFacts(source.text ?? ''),
    ]);

    const invalidFacts = sentenceFacts
      .filter((fact) => !factMatchesSource(fact, sourceFacts))
      .map((fact) => fact.raw);

    if (sources.length === 0 || invalidFacts.length > 0) {
      unverifiedSentences.push({
        sentence,
        reason: sources.length === 0
          ? 'No matching source citation was provided.'
          : `Source text does not contain: ${invalidFacts.join(', ')}.`,
      });
      continue;
    }

    for (const source of sources) {
      const sourceType = source.sourceType ?? 'confluence';
      const hasSourceReference = sourceType === 'jira'
        ? typeof source.issueKey === 'string' && source.issueKey.length > 0
        : Number.isInteger(source.versionNumber) && Boolean(source.pageId);
      if (!hasSourceReference) {
        unverifiedSentences.push({
          sentence,
          reason: 'A cited source is missing its required source identifier or version.',
        });
        continue;
      }
      verifiedCitations.push({
        marker: source.marker ?? source.id,
        sourceType,
        title: source.title ?? source.pageTitle ?? '',
        text: source.text,
        ...(sourceType === 'jira'
          ? { issueKey: source.issueKey }
          : {
              pageId: source.pageId,
              pageTitle: source.pageTitle,
              versionNumber: source.versionNumber,
              sectionNumber: source.sectionNumber,
            }),
      });
    }
    verifiedCount += 1;
  }

  return {
    verified: unverifiedSentences.length === 0,
    verifiedCount,
    flaggedCount: unverifiedSentences.length,
    verifiedCitations,
    unverifiedSentences,
  };
}

export function findSupersededValueConflicts(replyText, discrepancy, options = {}) {
  if (!(discrepancy?.hasDiscrepancy || discrepancy?.detected) || !Array.isArray(discrepancy.rows) || typeof replyText !== 'string') {
    return [];
  }
  const replyFacts = extractMeasurementFacts(replyText, options);
  if (replyFacts.length === 0) {
    return [];
  }
  const rowSets = Array.isArray(discrepancy.conflicts) && discrepancy.conflicts.length > 0
    ? discrepancy.conflicts.map((c) => c.rows ?? [])
    : [discrepancy.rows];
  const conflicts = [];
  for (const rows of rowSets) {
    const govRows = rows.filter((r) => r?.governing ?? r?.isGoverning);
    const allGovFacts = govRows.flatMap((r) => extractMeasurementFacts(r.value ?? '', options));
    if (allGovFacts.length === 0) {
      continue;
    }
    const overriddenRows = rows.filter((r) => !(r?.governing ?? r?.isGoverning));
    const allOverFacts = overriddenRows.flatMap((r) => extractMeasurementFacts(r.value ?? '', options));
    const uniqueGovFacts = allGovFacts.filter(
      (g) => !allOverFacts.some((ov) => ov.unit === g.unit && ov.value === g.value),
    );
    const govFacts = uniqueGovFacts.length > 0 ? uniqueGovFacts : allGovFacts;
    for (const row of overriddenRows) {
      const overFacts = extractMeasurementFacts(row.value ?? '', options);
      for (const ov of overFacts) {
        const sameAsGov = govFacts.some((g) => g.unit === ov.unit && g.value === ov.value);
        if (sameAsGov) {
          continue;
        }
        const statedInReply = replyFacts.some((rf) => rf.unit === ov.unit && rf.value === ov.value);
        const govInReply = replyFacts.some((rf) => govFacts.some((g) => g.unit === ov.unit && g.unit === rf.unit && g.value === rf.value));
        if (statedInReply && !govInReply) {
          const matchingGov = govFacts.find((g) => g.unit === ov.unit) ?? govFacts[0];
          conflicts.push({
            overridden: ov.raw,
            governing: matchingGov.raw,
            source: row.reference ?? row.ref ?? row.source ?? '',
          });
        }
      }
    }
  }
  return conflicts;
}
