import { invoke } from '@forge/bridge';

function sanitizeAscii(text) {
  return String(text ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function escapePdfText(text) {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLines(text, maxChars = 88) {
  const out = [];
  for (const rawLine of sanitizeAscii(text).split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ` ${word}`;
      } else {
        out.push(current);
        current = word;
      }
    }
    if (current) {
      out.push(current);
    }
  }
  return out;
}

function buildSimplePdf(lines) {
  const linesPerPage = 48;
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) {
    pages.push(['gridproof Audit Report']);
  }

  // Object numbering:
  // 1: Catalog, 2: Pages, 3: Font (Helvetica), 4: Bold Font (Helvetica-Bold)
  // Then for each page p (0..N-1):
  //   5 + p*2: Page object
  //   6 + p*2: Content stream object
  const objects = [];
  const pageIds = pages.map((_, idx) => 5 + idx * 2);

  objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`;
  objects[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';
  objects[4] = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n';

  pages.forEach((pageLines, idx) => {
    const pageId = 5 + idx * 2;
    const contentId = pageId + 1;
    const streamParts = ['BT\n/F1 10 Tf\n50 750 Td\n14 TL\n'];
    pageLines.forEach((line, lineIdx) => {
      const isHeading = line.startsWith('## ');
      const clean = isHeading ? line.slice(3) : line;
      if (isHeading) {
        streamParts.push('/F2 11 Tf\n');
      } else if (lineIdx > 0 && pageLines[lineIdx - 1]?.startsWith('## ')) {
        streamParts.push('/F1 10 Tf\n');
      }
      streamParts.push(`(${escapePdfText(clean)}) Tj\nT*\n`);
    });
    streamParts.push('ET\n');
    const stream = streamParts.join('');
    objects[pageId] = `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`;
    objects[contentId] = `${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 1; i < objects.length; i += 1) {
    offsets[i] = pdf.length;
    pdf += objects[i];
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Blob([pdf], { type: 'application/pdf' });
}

function formatReportLines(data) {
  const issueKey = data?.issueKey ?? 'RFI';
  const record = data?.record ?? {};
  const analysis = record?.analysis ?? {};
  const clockSummary = data?.clockSummary ?? null;
  const clockEvents = data?.clockEvents ?? [];
  const lines = [];

  lines.push(`## gridproof - Construction RFI Sign-Off & Audit Report (${issueKey})`);
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push('');
  lines.push('## Summary');
  lines.push(`Issue Key: ${issueKey}`);
  lines.push(`Status: ${record.status ?? 'unknown'}`);
  lines.push(`Discipline: ${analysis.discipline ?? 'unclassified'} | Urgency: ${analysis.urgency ?? 'normal'}`);
  if (analysis.scheduleImpact || analysis.costImpact) {
    const impacts = [analysis.costImpact ? 'Cost Impact' : null, analysis.scheduleImpact ? 'Schedule Impact' : null].filter(Boolean);
    lines.push(`Impacts: ${impacts.join(', ')}`);
  }
  lines.push('');

  lines.push('## Contract Clock');
  if (clockSummary) {
    lines.push(`State: ${clockSummary.state ?? '—'} | Deadline: ${clockSummary.dueDate ?? '—'} | Elapsed Business Days: ${clockSummary.elapsedBusinessDays ?? 0} of ${clockSummary.responseDays ?? '—'}`);
  } else {
    lines.push('No contract clock summary recorded.');
  }
  for (const ev of clockEvents) {
    lines.push(`- ${ev.type} at ${ev.at}${ev.details?.reason ? ` (${ev.details.reason})` : ''}`);
  }
  lines.push('');

  lines.push('## Governing Authority & Precedence');
  if (analysis.governingSource) {
    lines.push(`Governing Source: ${analysis.governingSource.type ?? ''} - ${analysis.governingSource.title ?? analysis.governingSource.reference ?? ''}`);
  }
  if (analysis.precedenceReason) {
    lines.push(...wrapLines(`Precedence Reason: ${analysis.precedenceReason}`));
  }
  lines.push('');

  lines.push('## Verified Citations');
  const citations = analysis.verifiedCitations ?? [];
  if (citations.length === 0) {
    lines.push('No verified citations recorded.');
  } else {
    for (const c of citations) {
      lines.push(...wrapLines(`[${c.sourceRef ?? c.reference ?? 'SOURCE'}] ${c.title ?? ''} (${c.version ? `v${c.version}` : c.sourceType ?? ''}): ${c.quote ?? c.excerpt ?? ''}`));
    }
  }
  lines.push('');

  if (analysis.clarifications?.length) {
    lines.push('## Clarifications');
    for (const clar of analysis.clarifications) {
      lines.push(...wrapLines(`- ${clar.submittedAt ?? ''}: ${clar.text ?? ''}`));
    }
    lines.push('');
  }

  lines.push('## Official Reply & Human Sign-Off');
  lines.push(`Approved By: ${analysis.approvedByName ?? analysis.approvedBy ?? '—'}`);
  lines.push(`Approved At: ${analysis.approvedAt ?? '—'}`);
  lines.push(`Reply Mode: ${analysis.replyMode ?? 'jira_public_comment'} | Publish ID: ${analysis.publishId ?? '—'}`);
  if (analysis.overrideReason) {
    lines.push(...wrapLines(`Override Reason: ${analysis.overrideReason}`));
  }
  lines.push('');
  lines.push('Official Reply:');
  lines.push(...wrapLines(analysis.officialReply ?? analysis.draft ?? 'No official reply recorded.'));

  return lines;
}

const button = document.getElementById('download-pdf-btn');
const status = document.getElementById('status');

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Generating PDF...';
  try {
    const data = await invoke('getRfiPanelData');
    const lines = formatReportLines(data);
    const blob = buildSimplePdf(lines);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const filename = `gridproof-${data?.issueKey ?? 'rfi'}-audit-report.pdf`;
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = `Downloaded ${filename}`;
  } catch (err) {
    status.textContent = `PDF export failed: ${err?.message ?? 'Unknown error'}`;
  } finally {
    button.disabled = false;
  }
});
