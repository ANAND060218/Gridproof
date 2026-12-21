import api, { route } from '@forge/api';
import { extractPdfText } from './pdfExtractor';
import { extractDocxText } from './docxExtractor';

export async function readJiraIssue(issueKey, fields, userId) {
  const response = await api.asUser(userId).requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=${fields.join(',')}`,
  );
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Reading Jira issue ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }
  return response.json();
}

export async function syncNativeJiraFields(issueKey, { deadlineDate = null, urgency = null, config = null, userId } = {}) {
  if (!issueKey || !userId) {
    return { synced: false, error: 'Missing issueKey or userId.' };
  }
  const fields = {};
  if (typeof deadlineDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(deadlineDate)) {
    fields.duedate = deadlineDate;
  }
  const priorityMap = config?.urgencyToPriority ?? { high: 'High', medium: 'Medium', normal: 'Low' };
  const mappedPriority = urgency ? priorityMap[urgency] : null;
  if (typeof mappedPriority === 'string' && mappedPriority.trim()) {
    fields.priority = { name: mappedPriority.trim() };
  }
  if (Object.keys(fields).length === 0) {
    return { synced: false, error: 'No native fields to update.' };
  }

  try {
    const response = await api.asUser(userId).requestJira(
      route`/rest/api/3/issue/${issueKey}`,
      {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      },
    );
    if (!response.ok) {
      const details = await response.text();
      console.warn(`[gridproof JiraSync] Updating native fields on ${issueKey} returned HTTP ${response.status}: ${details}`);
      return { synced: false, status: response.status, error: details || `HTTP ${response.status}` };
    }
    return { synced: true, fields };
  } catch (error) {
    console.warn(`[gridproof JiraSync] Updating native fields on ${issueKey} failed: ${error.message}`);
    return { synced: false, error: error.message };
  }
}

const MAX_PDF_BYTES = 2 * 1024 * 1024;
const MAX_PDF_ATTACHMENTS = 3;

export async function getIssuePdfAttachments(issue, userId) {
  const attachments = Array.isArray(issue?.fields?.attachment) ? issue.fields.attachment : [];
  const docs = attachments.filter((item) => {
    const mime = String(item?.mimeType ?? '').toLowerCase();
    const name = String(item?.filename ?? '').toLowerCase();
    return mime === 'application/pdf'
      || name.endsWith('.pdf')
      || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      || name.endsWith('.docx')
      || /\.(dwg|dxf|ifc|rvt)$/.test(name);
  });

  const results = [];
  for (const [index, doc] of docs.entries()) {
    if (index >= MAX_PDF_ATTACHMENTS || /\.(dwg|dxf|ifc|rvt)$/i.test(doc.filename)) {
      results.push({ filename: doc.filename, hasText: false, skippedReason: index >= MAX_PDF_ATTACHMENTS
        ? 'Attachment analysis limit reached' : 'CAD/BIM geometry requires manual review' });
      continue;
    }
    if (!doc?.id) {
      continue;
    }
    const isDocx = String(doc.filename ?? '').toLowerCase().endsWith('.docx')
      || String(doc.mimeType ?? '').toLowerCase().includes('wordprocessingml');
    if (Number(doc.size ?? 0) > MAX_PDF_BYTES) {
      results.push({
        id: doc.id,
        filename: doc.filename ?? 'attachment',
        hasText: false,
        isScannedLikely: false,
        skippedReason: 'Exceeds 2 MB attachment parse limit.',
        extractedText: '',
      });
      continue;
    }
    try {
      const response = await api.asUser(userId).requestJira(
        route`/rest/api/3/attachment/content/${doc.id}`,
        { signal: AbortSignal.timeout(8000) },
      );
      if (!response.ok) {
        results.push({
          id: doc.id,
          filename: doc.filename ?? 'attachment',
          hasText: false,
          isScannedLikely: false,
          skippedReason: `HTTP ${response.status}`,
          extractedText: '',
        });
        continue;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      const parsed = isDocx ? extractDocxText(buffer) : extractPdfText(buffer);
      results.push({
        id: doc.id,
        filename: doc.filename ?? 'attachment',
        hasText: parsed.hasText,
        isScannedLikely: Boolean(parsed.isScannedLikely),
        skippedReason: parsed.unsupportedReason ?? parsed.error ?? null,
        extractedText: parsed.text,
      });
    } catch (error) {
      results.push({
        id: doc.id,
        filename: doc.filename ?? 'attachment',
        hasText: false,
        isScannedLikely: false,
        skippedReason: error.message,
        extractedText: '',
      });
    }
  }
  return results;
}
