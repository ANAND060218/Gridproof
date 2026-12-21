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
    const normalized = /^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(str)
      ? str.replace(/\./g, '').replace(',', '.')
      : str.replace(',', '.');
    return Number.parseFloat(normalized);
  }
  const normalized = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(str)
    ? str.replace(/,/g, '')
    : /^-?\d+,\d+$/.test(str)
      ? str.replace(',', '.')
      : str.replace(/,/g, '');
  return Number.parseFloat(normalized);
}

function buildMeasurementPattern(units = DEFAULT_UNITS) {
  // Older installations persisted a shorter unit list. Site additions must
  // never switch off checks for supported dimensions such as fire ratings.
  const escaped = [...new Set([...DEFAULT_UNITS, ...(units ?? [])])]
    .filter((u) => u && u !== 'in' && u !== 'n')
    .sort((a, b) => b.length - a.length)
    .map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  return new RegExp(`(?<![A-Za-z0-9.])(-?(?:\\d{1,3}(?:,\\d{3})*(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?))\\s?(${escaped})(?![A-Za-z])`, 'gi');
}

// Keep replacement grammar local to adjacent values in one statement.
function measurementRole(prefix, suffix, hasNext) {
  if (/\b(?:do not|never|must not|shall not|avoid|reject|don['’]t)\b/i.test(prefix)) return 'negated';
  if (/\b(?:instead of|rather than|replaces|supersedes|not|excluding)\s+(?:the |a |typical |previous |old )*$/i.test(prefix)
      && !hasNext) return 'previous';
  if (hasNext && (/\b(?:replac(?:e|ing)|supersed(?:e|ing)|chang(?:e|ing)|increase|reduce|from)\b/i.test(prefix)
      && /\b(?:with|to|by)\b/i.test(suffix)
      || /\b(?:replaced|superseded) by\b/i.test(suffix))) return 'previous';
  if (/^\s*(?:is |was )?(?:prohibited|rejected|not permitted|not approved|not allowed|not required|not to be used)\b/i.test(suffix)) return 'negated';
  return 'active';
}

function measurementAttribute(text) {
  return ['cover', 'embedment', 'lap', 'splice', 'spacing', 'clearance', 'diameter', 'height', 'width', 'thickness', 'slab', 'slabs', 'thick']
    .find(word => new RegExp('\\b' + word + '\\b', 'i').test(text))?.replace(/^(slabs?|thick)$/, 'thickness');
}

export function measurementTokens(text, pattern) {
  const matches = [...text.matchAll(pattern)];
  return matches.map((match, index) => {
    const prev = matches[index - 1];
    const next = matches[index + 1];
    const prefix = text.slice(prev ? prev.index + prev[0].length : 0, match.index).split(/[;!?\n]|\.\s/).pop();
    const tail = text.slice(match.index + match[0].length, next?.index);
    const suffix = tail.split(/[;!?\n]|\.\s/)[0];
    const role = measurementRole(prefix, suffix, Boolean(next && tail === suffix));
    const prior = prefix.split(/\b(?:and|with|but|while|whereas)\b|,/i).pop();
    const following = suffix.split(/\b(?:and|with|but|while|whereas)\b|,/i)[0];
    const attribute = measurementAttribute(prior) ?? measurementAttribute(following);
    const locPrior = prefix.split(/\b(?:and|but|while|whereas)\b|;/i).pop();
    const locFollowing = suffix.split(/\b(?:and|but|while|whereas)\b|;/i)[0];
    const clauseLocations = locations(`${locPrior} ${match[0]} ${locFollowing}`);
    return { match, role, attribute, locations: clauseLocations };
  });
}

function locations(text) {
  const explicit = [...String(text ?? '').matchAll(/\b(grid|level|zone|bay|column|room|area)\s+([a-z]{0,3}[- ]?\d+[a-z]?|[a-z])\b/gi)]
    .map(([, kind, id]) => kind.toLowerCase() + ' ' + id.replace(/[- ]/g, '').toUpperCase());
  const bareGrid = [...String(text ?? '').matchAll(/\b(?:at|on|for)\s+([A-Z]\d{1,2})\b/g)]
    .map(([, id]) => 'grid ' + id.toUpperCase());
  return [...new Set([...explicit, ...bareGrid])];
}

export function extractMeasurementFacts(text, { units = DEFAULT_UNITS, decimalSeparator = '.' } = {}) {
  const pattern = buildMeasurementPattern(units);
  const facts = [];
  for (const { match, role, attribute, locations: factLocations } of measurementTokens(String(text ?? ''), pattern)) {
    const value = parseNumberToken(match[1], decimalSeparator);
    const rawUnit = match[2].toLowerCase();
    const unit = UNIT_ALIASES[rawUnit] ?? rawUnit;
    if (Number.isFinite(value)) {
      facts.push({ kind: 'measurement', value, unit, raw: match[0].trim(), role, attribute, locations: factLocations ?? [] });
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

function factMatchesSource(fact, sourceFacts, contextLocations = []) {
  if (fact.kind === 'section') {
    return sourceFacts.some((sf) => sf.kind === 'section' && sf.code === fact.code);
  }
  if (fact.kind === 'standard') {
    return sourceFacts.some((sf) => sf.kind === 'standard' && sf.code === fact.code);
  }
  const activeLocations = fact.locations?.length ? fact.locations : contextLocations;
  return sourceFacts.some((sf) => {
    if (sf.kind !== 'measurement' || sf.unit !== fact.unit || sf.value !== fact.value) {
      return false;
    }
    if (!(fact.role === 'previous' || sf.role === 'active')) {
      return false;
    }
    if (activeLocations.length > 0 && Array.isArray(sf.locations) && sf.locations.length > 0) {
      const sameKind = sf.locations.some((sl) => activeLocations.some((al) => al.split(' ')[0] === sl.split(' ')[0]));
      if (sameKind && !sf.locations.some((sl) => activeLocations.includes(sl))) {
        return false;
      }
    }
    return true;
  });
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
    const claim = sentence.replace(/\[[^\]]*\]/g, '');
    if (/[\[\]]/.test(claim) || !claim.replace(/[.!?,\s]/g, '')) {
      unverifiedSentences.push({ sentence, reason: 'Provide a complete claim and citation marker.' });
      continue;
    }
    const sentenceFacts = [
      ...extractMeasurementFacts(claim, { units, decimalSeparator }),
      ...extractSectionFacts(claim),
      ...extractStandardCodeFacts(claim),
    ];
    const sources = markers.map((marker) => findSourceForMarker(marker, citations)).filter(Boolean);
    const sourceFacts = sources.flatMap((source) => [
      ...extractMeasurementFacts(source.text ?? '', { units, decimalSeparator }),
      ...extractSectionFacts(source.text ?? ''),
      ...extractStandardCodeFacts(source.text ?? ''),
    ]);

    const scope = locations(claim);
    const invalidFacts = sentenceFacts
      .filter((fact) => !factMatchesSource(fact, sourceFacts, scope))
      .map((fact) => fact.raw);

    const unknown = markers.filter(marker => !findSourceForMarker(marker, citations));
    const measures = sentenceFacts.filter(f => f.kind === 'measurement');
    const claimExcerpt = claim.replace(/[.!?]+$/, '').trim().toLowerCase();
    const hasMatchingExcerpt = claimExcerpt.length > 0
      && sources.some((source) => typeof source.text === 'string' && source.text.toLowerCase().includes(claimExcerpt));
    const isAuthoritySummary = claimExcerpt.startsWith('governing authority:')
      && sources.some((source) => {
        const title = String(source.title ?? source.pageTitle ?? '').trim().toLowerCase();
        return title.length > 0 && claimExcerpt.includes(title);
      });
    if (sentenceFacts.length === 0 && !hasMatchingExcerpt && !isAuthoritySummary && unknown.length === 0 && sources.length > 0) {
      unverifiedSentences.push({
        sentence,
        reason: 'Sentence has no verifiable measurement, section, standard code, or matching source excerpt.',
      });
      continue;
    }
    const wrongScope = sources.some(source => {
      const limits = locations(source.text);
      return scope.some(place => limits.some(l => l.split(' ')[0] === place.split(' ')[0]) && !limits.includes(place));
    });
    const incorrectAttribute = measures.some(f => f.attribute && !sourceFacts.some(sf =>
      factMatchesSource(f, [sf], scope) && (!sf.attribute || sf.attribute === f.attribute)));
    const ambiguous = measures.some(f => f.role === 'active' && sourceFacts.some(sf =>
      sf.role === 'previous' && sf.value === f.value && sf.unit === f.unit));
    const unclear = measures.length && /\b(?:either|or|possibly|maybe|outside|except|unless)\b/i.test(claim)
      && !sources.some(source => source.text?.includes(claim.trim().replace(/[.!?]$/, '').trim()));
    const reason = unclear ? 'Conditional or ambiguous instruction requires engineering review.'
      : ambiguous ? 'Instruction uses a superseded measurement.'
      : unknown.length ? 'Unknown citation ' + unknown.join(', ')
      : wrongScope ? 'Location conflicts with the cited scope.'
      : measures.some(f => f.role === 'negated') ? 'Negated instruction requires engineering review.'
      : measures.length && !measures.some(f => f.role === 'active') ? 'Missing replacement instruction.'
      : !invalidFacts.length && incorrectAttribute ? 'Measurement does not match the cited attribute.'
      : null;
    if (reason) {
      unverifiedSentences.push({ sentence, reason });
      continue;
    }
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
      if (!hasSourceReference || !source.text?.trim() || source.restricted) {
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
    verified: verifiedCount > 0 && unverifiedSentences.length === 0,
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
    const govFacts = allGovFacts.length > 1 && uniqueGovFacts.length > 0 ? uniqueGovFacts : allGovFacts;
    for (const row of overriddenRows) {
      const overFacts = extractMeasurementFacts(row.value ?? '', options);
      for (const ov of overFacts) {
        const sameAsGov = govFacts.some((g) => g.unit === ov.unit && g.value === ov.value);
        if (sameAsGov) {
          continue;
        }
        if (replyFacts.some(rf => rf.unit === ov.unit && rf.value === ov.value && rf.role !== 'previous')) {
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
  return [...new Map(conflicts.map(c => [c.overridden + "/" + c.governing, c])).values()];
}

function buildVerificationSources(analysis, citations = []) {
  const precedentSources = (analysis?.matchedPrecedents ?? [])
    .filter((p) => p && !p.stale && !p.restricted && p.issueKey && typeof p.answer === 'string' && p.answer.trim())
    .map((p) => ({
      marker: p.issueKey,
      sourceType: 'jira',
      issueKey: p.issueKey,
      title: `Approved Precedent ${p.issueKey}`,
      text: p.answer,
    }));

  const rawSources = [
    ...(analysis?.verifiedCitations ?? []),
    ...(Array.isArray(citations) ? citations : []),
    ...precedentSources,
  ];
  return [...new Map(
    rawSources
      .filter((item) => item && item.verified !== false && !item.restricted && typeof item.text === 'string' && item.text.trim())
      .map((item) => [item.marker ?? item.id ?? `${item.pageId}:${item.sectionNumber}`, {
        ...item,
        marker: item.marker ?? item.id ?? `SPEC-${String(item.sectionNumber ?? '').replace(/\s+/g, '-')}`,
      }]),
  ).values()];
}


export function verifyReply(candidate, analysis, citations = [], config = {}) {
  const sources = buildVerificationSources(analysis, citations);
  const options = { units: config.units, decimalSeparator: config.decimalSeparator };
  const check = verifyDraftCitations(candidate, sources, options);
  const conflicts = findSupersededValueConflicts(candidate, analysis?.discrepancy, options);
  const reasons = conflicts.map(c => c.overridden + ' is superseded by ' + c.governing + '.');
  const question = locations(analysis?.questionText);
  for (const place of locations(candidate)) {
    if (question.some(q => q.split(' ')[0] === place.split(' ')[0]) && !question.includes(place)) {
      reasons.push('Location differs from the RFI. Confirm ' + place + '.');
    }
  }
  const unresolved = analysis?.discrepancy?.conflicts?.some(c => !c.rows.some(r => r.governing));
  const scans = analysis?.pdfParseSummary?.scannedFiles ?? [];
  const skipped = analysis?.pdfParseSummary?.skippedFiles ?? [];
  const incomplete = analysis?.evidenceComplete === false;
  const insufficient = incomplete || skipped.length > 0 || !sources.length || !candidate.trim() || unresolved || scans.length > 0;
  if (!sources.length) reasons.push('No accessible source text. Re-analyze the RFI.');
  else reasons.push(...check.unverifiedSentences.map(u => u.reason));
  if (!candidate.trim()) reasons.push('Enter a reply.');
  if (unresolved) reasons.push('No unique governing measurement. Engineering review required.');
  if (skipped.length) reasons.push('Manually review ' + skipped.join(', ') + '.');
  if (incomplete && !scans.length && !skipped.length && !unresolved) reasons.push('Evidence incomplete. Resolve outstanding questions before sign-off.');
  if (scans.length) reasons.push('Manually confirm dimensions on image-based drawings ' + scans.join(', ') + '.');
  const hasFact = extractMeasurementFacts(candidate, options).length || extractSectionFacts(candidate).length
    || extractStandardCodeFacts(candidate).length;
  const excerpt = candidate.replace(/\[[^\]]+\]/g, '').replace(/[.!?]+$/, '').trim().toLowerCase();
  const quoted = excerpt.length > 0 && sources.some(s => candidate.includes('[' + s.marker + ']')
    && s.text.toLowerCase().includes(excerpt));
  if (sources.length && !hasFact && !quoted) {
    reasons.push('No checkable claim or matching source excerpt. Add a specific cited requirement.');
  }
  const verified = !insufficient && check.verified && reasons.length === 0;
  return {
    verified, verifiedCount: verified ? check.verifiedCount : 0,
    state: verified ? 'verified' : insufficient ? 'insufficient_evidence' : 'conflict',
    flaggedCount: reasons.length, reasons, conflicts, unverifiedSentences: check.unverifiedSentences,
    measurements: extractMeasurementFacts(candidate, options).map(f => f.raw),
    markers: [...new Set(check.verifiedCitations.map(c => c.marker))],
    summary: verified ? 'Verified ' + check.verifiedCount + ' cited sentence(s).'
      : (insufficient ? 'Insufficient evidence. ' : 'Blocked. ') + reasons.join(' '),
  };
}
