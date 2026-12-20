import { Queue } from '@forge/events';
import {
  ensureRfiSchema,
  getAppSettings,
  getRfiRecord,
  listClockEvents,
  saveClockEvent,
  saveRfiAnalysis,
} from './rfiStore';
import { isRfiIssue } from './rfiAnalysisEngine';
import { normalizeConfig } from './configService';
import { toPlainText } from './adfText';

const analysisQueue = new Queue({ key: 'rfi-analysis-queue' });
const COMPLETED_STATUSES = new Set([
  'awaiting_clarification',
  'evidence_pending',
  'awaiting_review',
  'publishing',
  'approved',
  'replied',
  'ignored',
]);
const FINAL_STATUSES = new Set(['publishing', 'approved', 'replied']);

export async function enqueueIssueAnalysis(issueKey, { force = false, userId } = {}) {
  if (typeof issueKey !== 'string' || !issueKey.trim()) {
    throw new Error('A Jira issue key is required to queue RFI analysis.');
  }
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new Error('A signed-in Jira user is required to queue RFI analysis.');
  }

  await ensureRfiSchema();
  const existing = await getRfiRecord(issueKey);
  if (existing && (FINAL_STATUSES.has(existing.status) || (!force && COMPLETED_STATUSES.has(existing.status)))) {
    return { queued: false, issueKey, status: existing.status };
  }

  const { jobId } = await analysisQueue.push({
    body: { issueKey, force, userId },
    concurrency: { key: `rfi-analysis-${issueKey}`, limit: 1 },
  });

  return { queued: true, issueKey, jobId };
}

export async function enqueueCreatedIssue(event, context) {
  if (event?.selfGenerated === true) {
    return { queued: false, reason: 'self-generated' };
  }

  const issue = event?.issue;
  const labels = issue?.fields?.labels ?? issue?.labels ?? [];
  if (labels.some((label) => typeof label === 'string' && ['plumbline-sample', 'gridproof-sample'].includes(label.toLowerCase()))) {
    return { queued: false, reason: 'sample-data' };
  }

  const userId = event?.user?.accountId
    ?? event?.atlassianId
    ?? context?.principal?.accountId
    ?? issue?.fields?.reporter?.accountId;
  if (!userId) {
    return { queued: false, reason: 'missing-user-identity' };
  }

  await ensureRfiSchema();
  const config = normalizeConfig(await getAppSettings());
  if (!isRfiIssue(issue, config)) {
    return { queued: false, reason: 'not-an-rfi' };
  }
  return enqueueIssueAnalysis(issue.key, { userId });
}

export async function enqueueCommentedIssue(event, context) {
  if (event?.selfGenerated === true) {
    return { queued: false, reason: 'self-generated' };
  }
  const comment = event?.comment;
  const issue = event?.issue;
  if (!issue?.key || !comment) {
    return { queued: false, reason: 'missing-comment-or-issue' };
  }

  const commentText = toPlainText(comment.body).trim();
  if (!commentText || /^gridproof\b/i.test(commentText)) {
    return { queued: false, reason: 'ignored-app-comment' };
  }

  const userId = comment?.author?.accountId
    ?? event?.atlassianId
    ?? context?.principal?.accountId;
  if (!userId) {
    return { queued: false, reason: 'missing-user-identity' };
  }

  await ensureRfiSchema();
  const existing = await getRfiRecord(issue.key);
  if (!existing || existing.status !== 'awaiting_clarification') {
    return { queued: false, reason: 'not-awaiting-clarification' };
  }

  const clarifications = [
    ...(existing.analysis?.clarifications ?? []),
    {
      text: commentText,
      submittedBy: userId,
      submittedAt: new Date().toISOString(),
      source: 'jira-comment',
    },
  ];
  await saveRfiAnalysis({
    issueKey: issue.key,
    status: 'evidence_pending',
    analysis: {
      ...(existing.analysis ?? {}),
      clarifications,
    },
  });

  const clockEvents = await listClockEvents(issue.key);
  if (clockEvents[clockEvents.length - 1]?.type === 'paused_for_clarification') {
    await saveClockEvent({
      issueKey: issue.key,
      type: 'resumed',
      details: { reason: 'Clarification reply received via Jira comment.' },
    });
  }

  return enqueueIssueAnalysis(issue.key, { force: true, userId });
}
