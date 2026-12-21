function sanitizeAscii(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B0/g, ' deg ')
    .replace(/\s{2,}/g, ' ')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function escapePdfText(text) {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLines(text, maxChars = 84) {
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

function rgbFill(r, g, b) {
  return `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} rg\n`;
}

function rgbStroke(r, g, b) {
  return `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} RG\n`;
}

function rectFill(x, y, w, h, r, g, b) {
  return `${rgbFill(r, g, b)}${x} ${y} ${w} ${h} re f\n`;
}

function rectStroke(x, y, w, h, r, g, b, lineWidth = 0.75) {
  return `${lineWidth} w\n${rgbStroke(r, g, b)}${x} ${y} ${w} ${h} re S\n`;
}

function drawText(x, y, text, { font = 'F1', size = 10, color = [23, 43, 77] } = {}) {
  return `BT\n/${font} ${size} Tf\n${rgbFill(color[0], color[1], color[2])}${x} ${y} Td\n(${escapePdfText(text)}) Tj\nET\n`;
}

export function buildStyledPdfString(data) {
  const issueKey = data?.issueKey ?? 'RFI';
  const record = data?.record ?? {};
  const analysis = record?.analysis ?? {};
  const clockSummary = data?.clockSummary ?? null;
  const clockEvents = data?.clockEvents ?? [];

  const pageWidth = 612;
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = 56;

  const pages = [];
  let ops = [];
  let y = 748;

  function startNewPage() {
    if (ops.length > 0) {
      pages.push(ops);
      ops = [];
    }
    ops.push(rectFill(0, 766, pageWidth, 26, 9, 30, 66));
    ops.push(drawText(margin, 775, `gridproof - Construction RFI Audit Report (${issueKey})`, {
      font: 'F2',
      size: 9.5,
      color: [255, 255, 255],
    }));
    y = 742;
  }

  function ensureSpace(needed) {
    if (y - needed < bottomLimit) {
      startNewPage();
    }
  }

  function addSectionHeader(title) {
    ensureSpace(34);
    y -= 6;
    ops.push(rectFill(margin, y - 4, contentWidth, 20, 244, 245, 247));
    ops.push(rectFill(margin, y - 4, 4, 20, 12, 102, 228));
    ops.push(drawText(margin + 10, y + 2, title, {
      font: 'F2',
      size: 10.5,
      color: [9, 30, 66],
    }));
    y -= 24;
  }

  function addParagraphs(text, { color = [23, 43, 77], size = 9.5, indent = 6, font = 'F1', maxChars = 84 } = {}) {
    const lines = wrapLines(text, maxChars);
    for (const line of lines) {
      ensureSpace(14);
      if (line) {
        ops.push(drawText(margin + indent, y, line, { font, size, color }));
      }
      y -= 13.5;
    }
  }

  // Page 1 Hero Banner
  ops.push(rectFill(0, 720, pageWidth, 72, 9, 30, 66));
  ops.push(rectFill(0, 717, pageWidth, 3, 12, 102, 228));
  ops.push(drawText(margin, 758, 'GRIDPROOF  |  CONSTRUCTION RFI AUDIT REPORT', {
    font: 'F2',
    size: 14,
    color: [255, 255, 255],
  }));
  ops.push(drawText(margin, 738, `Issue: ${issueKey}   |   Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`, {
    font: 'F1',
    size: 9.5,
    color: [179, 212, 255],
  }));

  const statusLabel = String(record.status ?? 'unknown').replace(/_/g, ' ').toUpperCase();
  const isPublished = record.status === 'replied';
  const badgeBg = isPublished ? [227, 252, 239] : [222, 235, 255];
  const badgeFg = isPublished ? [0, 102, 68] : [7, 71, 166];
  ops.push(rectFill(pageWidth - margin - 130, 739, 130, 22, badgeBg[0], badgeBg[1], badgeBg[2]));
  ops.push(drawText(pageWidth - margin - 122, 746, statusLabel, {
    font: 'F2',
    size: 9,
    color: badgeFg,
  }));

  y = 696;

  // Metadata Summary Card (reads actual impactFlags and contractClock fields)
  const costImpact = Boolean(analysis.impactFlags?.costImpact ?? analysis.costImpact);
  const scheduleImpact = Boolean(analysis.impactFlags?.scheduleImpact ?? analysis.scheduleImpact);
  const impacts = [
    costImpact ? 'Cost Impact' : null,
    scheduleImpact ? 'Schedule Impact' : null,
  ].filter(Boolean);

  const clockState = clockSummary?.status ?? clockSummary?.state ?? null;
  const clockDeadline = clockSummary?.deadlineDate ?? clockSummary?.dueDate ?? null;

  const cardHeight = 62;
  ops.push(rectFill(margin, y - cardHeight + 12, contentWidth, cardHeight, 250, 251, 252));
  ops.push(rectStroke(margin, y - cardHeight + 12, contentWidth, cardHeight, 223, 225, 230));
  ops.push(drawText(margin + 10, y - 4, `Discipline: ${analysis.discipline ?? 'unclassified'}`, { font: 'F2', size: 9.5, color: [23, 43, 77] }));
  ops.push(drawText(margin + 260, y - 4, `Urgency: ${analysis.urgency ?? 'normal'}`, { font: 'F2', size: 9.5, color: [23, 43, 77] }));
  ops.push(drawText(margin + 10, y - 21, `Impacts: ${impacts.length ? impacts.join(', ') : 'None flagged'}`, { font: 'F1', size: 9.5, color: [68, 84, 111] }));
  if (clockSummary) {
    ops.push(drawText(margin + 10, y - 38, `Contract Clock: ${clockState ?? '-'}   |   Deadline: ${clockDeadline ?? '-'}   |   Elapsed: ${clockSummary.elapsedBusinessDays ?? 0} of ${clockSummary.responseDays ?? '-'} business days`, {
      font: 'F1',
      size: 9.5,
      color: [68, 84, 111],
    }));
  } else {
    ops.push(drawText(margin + 10, y - 38, 'Contract Clock: Not started', { font: 'F1', size: 9.5, color: [68, 84, 111] }));
  }
  y -= cardHeight + 6;

  // Section 1: Official Reply & Human Sign-Off
  addSectionHeader('OFFICIAL REPLY & HUMAN SIGN-OFF');
  const replyText = analysis.officialReply ?? analysis.draft ?? 'No official reply recorded.';
  const replyLines = wrapLines(replyText, 80);
  const boxH = Math.max(44, replyLines.length * 13.5 + 16);
  ensureSpace(boxH + 36);
  const calloutBg = isPublished ? [227, 252, 239] : [244, 245, 247];
  const calloutAccent = isPublished ? [0, 135, 90] : [12, 102, 228];
  ops.push(rectFill(margin, y - boxH + 10, contentWidth, boxH, calloutBg[0], calloutBg[1], calloutBg[2]));
  ops.push(rectFill(margin, y - boxH + 10, 4, boxH, calloutAccent[0], calloutAccent[1], calloutAccent[2]));
  let ry = y - 4;
  for (const rLine of replyLines) {
    if (rLine) {
      ops.push(drawText(margin + 12, ry, rLine, { font: 'F1', size: 9.5, color: [9, 30, 66] }));
    }
    ry -= 13.5;
  }
  y -= boxH + 4;

  const approverDisplay = analysis.approvedByName
    ?? (analysis.assignedReviewer?.accountId === analysis.approvedBy ? analysis.assignedReviewer?.displayName : null)
    ?? (analysis.suggestedReviewer?.accountId === analysis.approvedBy ? analysis.suggestedReviewer?.displayName : null)
    ?? analysis.approvedBy
    ?? '-';
  addParagraphs(`Approved By: ${approverDisplay}   |   Approved At: ${analysis.approvedAt ?? '-'}`, {
    font: 'F2',
    size: 9,
    color: [0, 102, 68],
  });
  addParagraphs(`Reply Mode: ${analysis.replyMode ?? 'jira_public_comment'}   |   Publish ID: ${analysis.publishId ?? '-'}`, {
    size: 8.5,
    color: [94, 108, 132],
  });
  if (analysis.overrideUsed) {
    ops.push(rectFill(margin, y - 18, contentWidth, 18, 255, 235, 230));
    ops.push(rectFill(margin, y - 18, 4, 18, 222, 53, 11));
    ops.push(drawText(margin + 10, y - 12, 'UNVERIFIED OVERRIDE - Published with human override bypassing verification', {
      font: 'F2',
      size: 8.5,
      color: [191, 38, 0],
    }));
    y -= 24;
  }
  if (analysis.overrideReason) {
    addParagraphs(`Override Reason: ${analysis.overrideReason}`, { size: 9, color: [151, 79, 12] });
  }

  // Section 2: Governing Authority & Precedence (governingSource is a string)
  addSectionHeader('GOVERNING AUTHORITY & PRECEDENCE');
  if (typeof analysis.governingSource === 'string' && analysis.governingSource.trim()) {
    addParagraphs(`Governing Source: ${analysis.governingSource}`, {
      font: 'F2',
      size: 9.5,
      color: [7, 71, 166],
    });
  } else if (analysis.governingSource && typeof analysis.governingSource === 'object') {
    addParagraphs(`Governing Source: ${analysis.governingSource.type ?? ''} - ${analysis.governingSource.title ?? analysis.governingSource.reference ?? ''}`, {
      font: 'F2',
      size: 9.5,
      color: [7, 71, 166],
    });
  } else {
    addParagraphs('Governing Source: Pending / None selected', { color: [94, 108, 132] });
  }
  if (analysis.precedenceReason) {
    addParagraphs(`Precedence Reason: ${analysis.precedenceReason}`);
  }

  // Section 3: Verified Citations (marker, title, versionNumber, sourceType, text)
  addSectionHeader('VERIFIED CITATIONS & EVIDENCE');
  const citations = analysis.verifiedCitations ?? [];
  if (citations.length === 0) {
    addParagraphs('No verified citations recorded.', { color: [94, 108, 132] });
  } else {
    for (const c of citations) {
      const refLabel = c.marker ?? c.sourceRef ?? c.reference ?? 'SOURCE';
      const versionLabel = c.versionNumber ? `v${c.versionNumber}` : (c.version ? `v${c.version}` : (c.sourceType ?? ''));
      const header = `[${refLabel}] ${c.title ?? ''}${versionLabel ? ` (${versionLabel})` : ''}`;
      addParagraphs(header, { font: 'F2', size: 9, color: [7, 71, 166] });
      const bodyText = c.text ?? c.quote ?? c.excerpt ?? '';
      if (bodyText) {
        addParagraphs(bodyText, { size: 9, color: [23, 43, 77], indent: 14, maxChars: 80 });
      }
    }
  }

  // Section 4: Detected Value Discrepancies (stored as analysis.discrepancy)
  const discrepancy = analysis.discrepancy ?? null;
  if ((discrepancy?.hasDiscrepancy || discrepancy?.detected) && Array.isArray(discrepancy.rows) && discrepancy.rows.length > 0) {
    addSectionHeader('DETECTED VALUE DISCREPANCIES');
    if (discrepancy.summary) {
      addParagraphs(discrepancy.summary, { font: 'F2', size: 9 });
    }
    for (const row of discrepancy.rows) {
      const refLabel = row.reference ?? row.ref ?? row.versionOrDate ?? '';
      const ver = refLabel ? ` (${refLabel})` : '';
      const isGov = Boolean(row.governing ?? row.isGoverning);
      addParagraphs(`- ${row.source ?? ''}${ver}: ${row.value ?? ''} [${isGov ? 'Governing' : row.role === 'previous' ? 'Superseded' : 'Overridden/Conflicting'}]`, {
        size: 9,
        indent: 12,
      });
    }
  }

  // Section 5: Clarifications (when present)
  if (analysis.clarifications?.length) {
    addSectionHeader('CLARIFICATIONS SUBMITTED');
    for (const clar of analysis.clarifications) {
      addParagraphs(`- ${clar.submittedAt ?? ''}: ${clar.text ?? ''}`, { size: 9 });
    }
  }

  // Section 6: Contract Clock Timeline
  addSectionHeader('CONTRACT CLOCK TIMELINE');
  if (clockEvents.length === 0) {
    addParagraphs('No clock events recorded.', { color: [94, 108, 132] });
  } else {
    for (const ev of clockEvents) {
      addParagraphs(`- ${ev.type}  @  ${ev.at}${ev.details?.reason ? `  (${ev.details.reason})` : ''}`, { size: 9 });
    }
  }

  pages.push(ops);

  const objects = [];
  const pageIds = pages.map((_, idx) => 5 + idx * 2);
  objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`;
  objects[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';
  objects[4] = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n';

  pages.forEach((pageOps, idx) => {
    const pageId = 5 + idx * 2;
    const contentId = pageId + 1;
    const footerOps = [
      rectFill(margin, 38, contentWidth, 0.75, 223, 225, 230),
      drawText(margin, 24, `gridproof Verification Audit Record  |  ${issueKey}  |  Page ${idx + 1} of ${pages.length}`, {
        font: 'F1',
        size: 8.5,
        color: [94, 108, 132],
      }),
    ];
    const stream = `${pageOps.join('')}${footerOps.join('')}`;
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
  return pdf;
}
