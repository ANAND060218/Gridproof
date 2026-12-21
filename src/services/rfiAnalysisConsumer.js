import api, { route } from '@forge/api';
import {
  deleteRfiCitations,
  ensureRfiSchema,
  getAppSettings,
  getRfiRecord,
  listApprovedClarifications,
  listApprovedRulings,
  listClockEvents,
  saveClockEvent,
  saveRfiAnalysis,
  saveVerifiedCitation,
} from './rfiStore';
import { analyzeRfiQuestion, isRfiIssue } from './rfiAnalysisEngine';
import { retrieveRfiEvidence } from './rfiEvidence';
import { suggestReviewer } from './reviewerRouter';
import { toPlainText } from './adfText';
import { getIssuePdfAttachments, readJiraIssue, syncNativeJiraFields } from './jiraIssue';
import { normalizeClockEvents, summarizeContractClock } from './contractClock';
import { syncRfiProperty } from './rfiProperty';
import { normalizeConfig } from './configService';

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

const EMPTY_EVIDENCE = {
  draft: null,
  discrepancy: null,
  evidenceRows: [],
  matchedPrecedents: [],
  pdfParseSummary: null,
  evidenceNote: null,
  verifiedCount: 0,
  flaggedCount: 0,
  evidenceComplete: false,
  verifiedCitations: [],
  governingSource: null,
  precedenceReason: null,
  overriddenSources: [],
};

async function updateClockForClarification(issueKey, shouldPause) {
  const events = await listClockEvents(issueKey);
  const lastEvent = events[events.length - 1];
  if (!lastEvent) {
    return;
  }

  if (shouldPause && ['started', 'resumed'].includes(lastEvent.type)) {
    await saveClockEvent({
      issueKey,
      type: 'paused_for_clarification',
      details: { reason: 'RFI is waiting for required location or drawing details.' },
    });
  } else if (!shouldPause && lastEvent.type === 'paused_for_clarification') {
    await saveClockEvent({
      issueKey,
      type: 'resumed',
      details: { reason: 'Clarification was submitted by the current user.' },
    });
  }
}

export async function handleRfiAnalysis(event, context) {
  const issueKey = event?.body?.issueKey;
  if (typeof issueKey !== 'string' || !issueKey.trim()) {
    throw new Error('RFI analysis event is missing its Jira issue key.');
  }
  const userId = event?.body?.userId ?? context?.principal?.accountId;
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new Error(`RFI analysis for ${issueKey} has no user identity; refusing to read as the app.`);
  }

  await ensureRfiSchema();
  const config = normalizeConfig(await getAppSettings());
  const existing = await getRfiRecord(issueKey);
  const force = event?.body?.force === true;
  if (existing && (FINAL_STATUSES.has(existing.status) || (!force && COMPLETED_STATUSES.has(existing.status)))) {
    return { issueKey, status: existing.status, skipped: true };
  }

  const jobId = event.jobId ?? null;
  try {
    const issue = await readJiraIssue(issueKey, ['summary', 'description', 'issuetype', 'project', 'labels', 'created', 'attachment'], userId);
    if (!force && !isRfiIssue(issue, config)) {
      return { issueKey, status: 'ignored' };
    }

    const clockEvents = await listClockEvents(issueKey);
    if (!clockEvents.some((event) => event.type === 'started')) {
      const createdAt = issue.fields?.created ? new Date(issue.fields.created) : new Date();
      await saveClockEvent({
        issueKey,
        type: 'started',
        at: Number.isNaN(createdAt.getTime()) ? new Date() : createdAt,
        details: { responseDays: config.responseDays, holidays: config.holidays },
      });
    }

    await saveRfiAnalysis({
      issueKey,
      status: 'analyzing',
      analysis: { ...(existing?.analysis ?? {}), jobId, startedAt: new Date().toISOString() },
    });
    await syncRfiProperty(issueKey, userId);
    const clarifications = existing?.analysis?.clarifications ?? [];
    // Keep all clarifications for audit. Only the latest explicit grid scopes the decision.
    const answers = clarifications.map(item => item.text).filter(Boolean);
    const grid = /\bgrid\s+[a-z]{0,3}[- ]?\d+[a-z]?\b/i;
    const latestGrid = answers.findLastIndex(text => grid.test(text));
    const clarificationText = answers.filter((text, i) => i === latestGrid || !grid.test(text)).join('\n');
    const analysis = analyzeRfiQuestion({
      summary: issue.fields?.summary ?? '',
      description: [
        toPlainText(issue.fields?.description),
        clarificationText,
      ].filter(Boolean).join('\n'),
    });
    const skipMissingFields = existing?.analysis?.skipMissingFields === true || event?.body?.skipMissingFields === true;
    if (analysis.status === 'awaiting_clarification' && !skipMissingFields) {
      await deleteRfiCitations(issueKey);
      await updateClockForClarification(issueKey, true);
      let clarificationRequestedAt = existing?.analysis?.clarificationRequestedAt ?? null;
      if (!clarificationRequestedAt && analysis.clarificationQuestion) {
        try {
          const promptText = `gridproof Clarification Requested: ${analysis.clarificationQuestion} Reply to this comment with the missing details to automatically resume the contract clock and re-run verification.`;
          const commentRes = await api.asUser(userId).requestJira(
            route`/rest/api/3/issue/${issueKey}/comment`,
            {
              method: 'POST',
              headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
              body: JSON.stringify({
                body: {
                  type: 'doc',
                  version: 1,
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: promptText }] }],
                },
              }),
            },
          );
          if (commentRes?.ok) {
            clarificationRequestedAt = new Date().toISOString();
          }
        } catch {
          // Non-fatal: panel still displays the clarification prompt.
        }
      }
      const mergedAnalysis = {
        ...(existing?.analysis ?? {}),
        ...analysis,
        ...EMPTY_EVIDENCE,
        ...(clarificationRequestedAt ? { clarificationRequestedAt } : {}),
        jobId,
      };
      await saveRfiAnalysis({ issueKey, status: analysis.status, analysis: mergedAnalysis });
      await syncRfiProperty(issueKey, userId);
      return { issueKey, status: analysis.status, missingInformation: analysis.missingInformation };
    }

    let approvedPrecedents = [];
    const incompleteNotices = [];
    try {
      const [rulings, clarificationsList] = await Promise.all([
        typeof listApprovedRulings === 'function' ? listApprovedRulings(25) : [],
        typeof listApprovedClarifications === 'function' ? listApprovedClarifications(25) : [],
      ]);
      const precedentByIssue = new Map();
      for (const item of [...rulings, ...clarificationsList]) {
        if (item?.issueKey && !precedentByIssue.has(item.issueKey)) {
          precedentByIssue.set(item.issueKey, item);
        }
      }
      approvedPrecedents = [...precedentByIssue.values()];
    } catch (error) {
      console.error(`[gridproof analysis] Approved precedent lookup failed for ${issueKey}:`, error);
      approvedPrecedents = [];
      incompleteNotices.push(`Approved precedent lookup failed; results may be incomplete (${error.message}).`);
    }

    const pdfAttachments = typeof getIssuePdfAttachments === 'function'
      ? await getIssuePdfAttachments(issue, userId).catch(() => [{ filename: 'Attachments', skippedReason: 'Could not read attachments' }])
      : [];

    const evidence = await retrieveRfiEvidence({
      questionText: analysis.questionText,
      projectKey: issue.fields?.project?.key,
      projectName: issue.fields?.project?.name,
      existingAnalysis: existing?.analysis ?? {},
      approvedPrecedents,
      pdfAttachments,
      config,
      userId,
    });
    let suggestedReviewer = null;
    if (evidence.status === 'awaiting_review') {
      try {
        suggestedReviewer = await suggestReviewer({
          issueKey,
          projectKey: issue.fields?.project?.key,
          discipline: analysis.discipline,
          specPageId: evidence.analysis?.specPageId ?? null,
          userId,
          botIgnoreList: config.botIgnoreList,
        });
        if (!suggestedReviewer) {
          incompleteNotices.push('No eligible reviewer suggestion was returned; reviewer routing may be incomplete.');
        } else if (suggestedReviewer.graphIncomplete) {
          incompleteNotices.push('Teamwork Graph workload was unavailable; reviewer routing used Jira fallback and may be incomplete.');
        }
      } catch (error) {
        console.error(`[gridproof analysis] Reviewer routing failed for ${issueKey}:`, error);
        suggestedReviewer = null;
        incompleteNotices.push(`Reviewer routing failed; results may be incomplete (${error.message}).`);
      }
    }
    await deleteRfiCitations(issueKey);
    for (const citation of evidence.citations) {
      await saveVerifiedCitation({ issueKey, citation, verified: true });
    }
    const mergedIncompleteNotices = [...new Set([
      ...(evidence.analysis.incompleteNotices ?? []),
      ...incompleteNotices,
    ])];
    let nativeFieldSync = null;
    if (typeof syncNativeJiraFields === 'function' && config.syncNativeJiraFields === true) {
      try {
        const events = await listClockEvents(issueKey);
        const start = events.find((event) => event.type === 'started');
        const clock = Number.isInteger(start?.details?.responseDays)
          ? summarizeContractClock({
              events: normalizeClockEvents(events),
              responseDays: start.details.responseDays,
              holidays: start.details.holidays ?? [],
            })
          : null;
        nativeFieldSync = await syncNativeJiraFields(issueKey, {
          deadlineDate: clock?.deadlineDate ?? null,
          urgency: analysis.urgency,
          config,
          userId,
        });
      } catch (syncError) {
        nativeFieldSync = { synced: false, error: syncError.message };
      }
    }

    const mergedAnalysis = {
      ...(existing?.analysis ?? {}),
      ...analysis,
      ...EMPTY_EVIDENCE,
      ...evidence.analysis,
      ...(suggestedReviewer ? { suggestedReviewer } : {}),
      ...(nativeFieldSync ? { nativeFieldSync } : {}),
      ...(mergedIncompleteNotices.length > 0
        ? { incompleteNotices: mergedIncompleteNotices }
        : {}),
      status: evidence.status,
      note: evidence.analysis.note ?? null,
      jobId,
    };
    await saveRfiAnalysis({ issueKey, status: evidence.status, analysis: mergedAnalysis });
    try {
      await syncRfiProperty(issueKey, userId);
    } catch (propError) {
      console.warn(`[gridproof analysis] Property sync skipped for ${issueKey}: ${propError.message}`);
    }
    return { issueKey, status: evidence.status, evidenceComplete: evidence.analysis.evidenceComplete };
  } catch (error) {
    await saveRfiAnalysis({
      issueKey,
      status: 'analysis_failed',
      analysis: { ...(existing?.analysis ?? {}), jobId, error: error.message },
    });
    try {
      await syncRfiProperty(issueKey, userId);
    } catch (propError) {
      console.warn(`[gridproof analysis] Failure property sync skipped for ${issueKey}: ${propError.message}`);
    }
    throw error;
  }
}
