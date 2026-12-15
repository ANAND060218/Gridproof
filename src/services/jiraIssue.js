import api, { route } from '@forge/api';
import { extractPdfText } from './pdfExtractor';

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
  const pdfs = attachments.filter((item) => {
    const mime = String(item?.mimeType ?? '').toLowerCase();
    const name = String(item?.filename ?? '').toLowerCase();
    return mime === 'application/pdf' || name.endsWith('.pdf');
  }).slice(0, MAX_PDF_ATTACHMENTS);

  const results = [];
  for (const pdf of pdfs) {
    if (!pdf?.id) {
      continue;
    }
    if (Number(pdf.size ?? 0) > MAX_PDF_BYTES) {
      results.push({
        id: pdf.id,
        filename: pdf.filename ?? 'attachment.pdf',
        hasText: false,
        isScannedLikely: false,
        skippedReason: 'Exceeds 2 MB PDF parse limit.',
        extractedText: '',
      });
      continue;
    }
    try {
      const response = await api.asUser(userId).requestJira(
        route`/rest/api/3/attachment/content/${pdf.id}`,
        { signal: AbortSignal.timeout(8000) },
      );
      if (!response.ok) {
        results.push({
          id: pdf.id,
          filename: pdf.filename ?? 'attachment.pdf',
          hasText: false,
          isScannedLikely: false,
          skippedReason: `HTTP ${response.status}`,
          extractedText: '',
        });
        continue;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      const parsed = extractPdfText(buffer);
      results.push({
        id: pdf.id,
        filename: pdf.filename ?? 'attachment.pdf',
        hasText: parsed.hasText,
        isScannedLikely: parsed.isScannedLikely,
        extractedText: parsed.text,
      });
    } catch (error) {
      results.push({
        id: pdf.id,
        filename: pdf.filename ?? 'attachment.pdf',
        hasText: false,
        isScannedLikely: false,
        skippedReason: error.message,
        extractedText: '',
      });
    }
  }
  return results;
}
