function firstSentence(text = '') {
  const cleaned = String(text).replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return '';
  }
  return cleaned.length > 140 ? `${cleaned.slice(0, 137)}...` : cleaned;
}

export function buildEvidenceRows({
  sources = [],
  governingSource = null,
  restrictedSources = [],
} = {}) {
  const rows = sources.map((source) => {
    const title = source.title ?? source.pageTitle ?? source.marker ?? 'Source';
    const isGoverning = Boolean(governingSource && (source.marker === governingSource || title === governingSource));
    const isOverridden = Boolean(governingSource && !isGoverning);
    const sourceType = source.sourceType ?? 'confluence';
    const reference = sourceType === 'jira'
      ? source.issueKey ?? source.marker
      : sourceType === 'pdf'
        ? source.filename ?? source.marker
        : `${source.sectionNumber ?? ''} ${source.pageTitle ?? ''}`.trim();
    const versionOrDate = sourceType === 'jira'
      ? 'Approved in Jira'
      : sourceType === 'pdf'
        ? 'Attached PDF'
        : `v${source.versionNumber ?? '?'}`;
    const href = sourceType === 'jira' && source.issueKey
      ? `/browse/${source.issueKey}`
      : source.pageId
        ? `/wiki/pages/viewpage.action?pageId=${source.pageId}`
        : null;

    return {
      marker: source.marker ?? reference,
      sourceType,
      pageId: source.pageId ?? null,
      type: source.type ?? (sourceType === 'jira' ? 'Approved Change Order' : 'Specification Section'),
      reference,
      title,
      versionOrDate,
      extractedValue: firstSentence(source.text),
      href,
      isGoverning,
      isOverridden,
      restricted: false,
    };
  });

  for (const restricted of restrictedSources) {
    rows.push({
      marker: restricted?.marker ?? 'RESTRICTED',
      type: restricted?.type ?? 'Restricted Source',
      reference: restricted?.reference ?? 'Restricted',
      title: 'restricted source',
      versionOrDate: '—',
      extractedValue: 'restricted source (current user lacks access)',
      href: null,
      isGoverning: false,
      isOverridden: false,
      restricted: true,
    });
  }

  return rows;
}
