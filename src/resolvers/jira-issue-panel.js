import { randomUUID } from 'crypto';
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import {
  ensureRfiSchema,
  claimRfiApproval,
  getAppSettings,
  getRfiRecord,
  listCitations,
  listClockEvents,
  saveApprovedClarification,
  saveApprovedRuling,
  saveClockEvent,
  saveRfiAnalysis,
} from '../services/rfiStore';
import { findSupersededValueConflicts, verifyDraftCitations } from '../services/citationVerifier';
import { enqueueIssueAnalysis } from '../services/rfiAnalysisQueue';
import { readJiraIssue } from '../services/jiraIssue';
import { isRfiIssue } from '../services/rfiAnalysisEngine';
import { summarizeContractClock } from '../services/contractClock';
import { getRfiProperty, syncRfiProperty } from '../services/rfiProperty';
import { suggestReviewer } from '../services/reviewerRouter';
import { redactInaccessibleConfluenceData } from '../services/confluenceAccess';
import { getRelatedWorkForIssue } from '../services/teamworkGraphContext';
import { normalizeConfig } from '../services/configService';

const SAMPLE_DRAWING_FILENAME = 'gridproof-s204-slab-section.svg';

const resolver = new Resolver();

function getIssueKey(req) {
  const issueKey = req?.context?.extension?.issue?.key;
  if (typeof issueKey !== 'string' || !issueKey) {
    throw new Error('The Jira issue context is unavailable.');
  }
  return issueKey;
}

function toAdfComment(text) {
  const paragraphs = text
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((paragraph) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: paragraph }],
    })),
  };
}

async function findPublishComment(issueKey, publishId, kind, accountId) {
  const pageSize = 100;
  const maxPages = 10;
  let startAt = 0;
  for (let page = 0; page < maxPages; page += 1) {
    const response = await api.asUser(accountId).requestJira(
      route`/rest/api/3/issue/${issueKey}/comment?startAt=${startAt}&maxResults=${pageSize}&expand=properties`,
    );
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Checking for an existing gridproof ${kind} comment on ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
    }

    const result = await response.json();
    if (!Array.isArray(result.comments) || !Number.isInteger(result.total)) {
      throw new Error(`Checking for an existing gridproof ${kind} comment on ${issueKey} returned an unexpected response.`);
    }
    const match = result.comments.find((comment) =>
      comment.properties?.some((property) =>
        property.key === 'plumbline.approval'
        && property.value?.publishId === publishId
        && property.value?.kind === kind,
      ),
    );
    if (match?.id) {
      return match.id;
    }
    startAt += result.comments.length;
    if (startAt >= result.total || result.comments.length === 0) {
      return null;
    }
  }
  throw new Error(`Could not safely reconcile the gridproof ${kind} comment on ${issueKey}; more than ${pageSize * maxPages} comments may need checking.`);
}

async function getStoredOrPropertyRecord(issueKey, userId) {
  const [record, clockEvents] = await Promise.all([getRfiRecord(issueKey), listClockEvents(issueKey)]);
  if (record?.analysis) {
    return { record, clockEvents };
  }
  const property = await getRfiProperty(issueKey, userId);
  if (property) {
    return {
      record: {
        issue_key: issueKey,
        status: property.status,
        analysis: property.analysis,
        updated_at: property.updatedAt,
      },
      clockEvents: property.clockEvents ?? [],
    };
  }
  return { record, clockEvents };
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
      .filter((item) => item && !item.restricted && typeof item.text === 'string' && item.text.length > 0)
      .map((item) => [item.marker ?? item.id ?? `${item.pageId}:${item.sectionNumber}`, {
        ...item,
        marker: item.marker ?? item.id ?? `SPEC-${String(item.sectionNumber ?? '').replace(/\s+/g, '-')}`,
      }]),
  ).values()];
}

const MAX_INLINE_IMAGE_BYTES = 512 * 1024;
const INLINE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'image/svg+xml']);

async function loadImageAttachments(attachments = [], userId) {
  if (!userId || !Array.isArray(attachments) || attachments.length === 0) {
    return [];
  }
  const nonSample = attachments.filter((att) => att?.filename && att.filename !== SAMPLE_DRAWING_FILENAME);
  const results = [];
  for (const att of nonSample.slice(0, 3)) {
    const mime = String(att.mimeType ?? '').toLowerCase();
    if (!INLINE_IMAGE_TYPES.has(mime)) {
      results.push({
        id: att.id,
        filename: att.filename,
        mimeType: att.mimeType ?? 'application/octet-stream',
        dataUrl: null,
        note: `Open "${att.filename}" in Jira Attachments (${att.mimeType ?? 'file'} cannot be previewed inline).`,
      });
      continue;
    }
    if (typeof att.size === 'number' && att.size > MAX_INLINE_IMAGE_BYTES) {
      results.push({
        id: att.id,
        filename: att.filename,
        mimeType: mime,
        dataUrl: null,
        note: `Open "${att.filename}" in Jira Attachments (exceeds 512 KB inline preview limit).`,
      });
      continue;
    }
    try {
      const response = await api.asUser(userId).requestJira(
        route`/rest/api/3/attachment/content/${att.id}`,
      );
      if (!response.ok) {
        results.push({
          id: att.id,
          filename: att.filename,
          mimeType: mime,
          dataUrl: null,
          note: `Could not load "${att.filename}" as current user (HTTP ${response.status}).`,
        });
        continue;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.byteLength > MAX_INLINE_IMAGE_BYTES) {
        results.push({
          id: att.id,
          filename: att.filename,
          mimeType: mime,
          dataUrl: null,
          note: `Open "${att.filename}" in Jira Attachments (exceeds 512 KB inline preview limit).`,
        });
        continue;
      }
      results.push({
        id: att.id,
        filename: att.filename,
        mimeType: mime,
        dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
        note: null,
      });
    } catch (error) {
      results.push({
        id: att.id,
        filename: att.filename,
        mimeType: mime,
        dataUrl: null,
        note: `Could not load "${att.filename}" (${error.message}).`,
      });
    }
  }
  return results;
}

resolver.define('getRfiPanelData', async (req) => {
  const issueKey = getIssueKey(req);
  const userId = req?.context?.accountId;
  await ensureRfiSchema();
  const { record: rawRecord, clockEvents } = await getStoredOrPropertyRecord(issueKey, userId);
  const filtered = rawRecord?.analysis
    ? await redactInaccessibleConfluenceData({ analysis: rawRecord.analysis, citations: [] })
    : { analysis: rawRecord?.analysis ?? null };
  const record = rawRecord ? { ...rawRecord, analysis: filtered.analysis } : null;
  const issue = userId ? await readJiraIssue(issueKey, ['assignee', 'attachment', 'summary', 'issuetype', 'project', 'labels'], userId) : null;
  const drawingAttachment = issue?.fields?.attachment?.find(
    (attachment) => attachment.filename === SAMPLE_DRAWING_FILENAME,
  );
  const assignedAccountId = issue?.fields?.assignee?.accountId
    ?? record?.analysis?.assignedReviewer?.accountId;
  const start = clockEvents.find((event) => event.type === 'started');
  let clockSummary = null;
  if (Number.isInteger(start?.details?.responseDays)) {
    try {
      clockSummary = summarizeContractClock({
        events: clockEvents.map(({ type, at }) => ({
          type,
          at: `${at.replace(' ', 'T')}Z`,
        })),
        responseDays: start.details.responseDays,
        holidays: start.details.holidays ?? [],
      });
      clockSummary.responseDays = start.details.responseDays;
    } catch {
      clockSummary = null;
    }
  }
  const [imageAttachments, relatedWork] = await Promise.all([
    loadImageAttachments(issue?.fields?.attachment ?? [], userId),
    userId
      ? getRelatedWorkForIssue({
          issueKey,
          issueId: issue?.id ?? null,
          cloudId: req?.context?.cloudId ?? null,
          userId,
        }).catch(() => null)
      : Promise.resolve(null),
  ]);
  const config = normalizeConfig(await getAppSettings());
  const matchesRfiRules = issue ? isRfiIssue(issue, config) : true;
  return {
    issueKey,
    record,
    clockEvents,
    clockSummary,
    drawingPreview: drawingAttachment
      ? {
          filename: drawingAttachment.filename,
        }
      : null,
    imageAttachments,
    relatedWork,
    matchesRfiRules,
    unrestrictedApprovalMode: !config.coordinatorGroup && !config.reviewerGroup,
    canApprove: Boolean(userId && assignedAccountId === userId),
    analysisState: record ? record.status : 'not_analyzed',
    note: record ? null : 'Not yet analyzed — run Analyze RFI.',
  };
});

resolver.define('enqueueRfiAnalysis', async (req) => {
  const issueKey = getIssueKey(req);
  const userId = req?.context?.accountId;
  if (!userId) {
    throw new Error('A signed-in Jira user is required to analyze this RFI.');
  }
  const config = normalizeConfig(await getAppSettings());
  const tagAsRfi = req?.payload?.tagAsRfi === true;
  if (tagAsRfi) {
    const issue = await readJiraIssue(issueKey, ['summary', 'issuetype', 'project', 'labels'], userId);
    if (!isRfiIssue(issue, config)) {
      const labelToAdd = config.rfiLabel || 'plumbline-rfi';
      const labelResponse = await api.asUser(userId).requestJira(
        route`/rest/api/3/issue/${issueKey}`,
        {
          method: 'PUT',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ update: { labels: [{ add: labelToAdd }] } }),
        },
      );
      if (!labelResponse.ok) {
        const details = await labelResponse.text();
        throw new Error(`Tagging ${issueKey} as RFI failed with HTTP ${labelResponse.status}${details ? `: ${details}` : '.'}`);
      }
    }
  }
  return enqueueIssueAnalysis(issueKey, { force: true, userId });
});

resolver.define('submitRfiClarification', async (req) => {
  const issueKey = getIssueKey(req);
  const accountId = req?.context?.accountId;
  const text = req?.payload?.clarification;
  if (!accountId) {
    throw new Error('A signed-in user is required to submit an RFI clarification.');
  }
  if (typeof text !== 'string' || !text.trim() || text.trim().length > 2000) {
    throw new Error('Enter a clarification of 1 to 2000 characters.');
  }

  await ensureRfiSchema();
  const record = await getRfiRecord(issueKey);
  if (!['awaiting_clarification', 'awaiting_review'].includes(record?.status)) {
    throw new Error('This RFI cannot accept clarifications in its current status.');
  }

  const clarification = {
    text: text.trim(),
    submittedAt: new Date().toISOString(),
    submittedBy: accountId,
  };
  await saveRfiAnalysis({
    issueKey,
    status: 'evidence_pending',
    analysis: {
      ...record.analysis,
      draft: null,
      evidenceComplete: false,
      verifiedCitations: [],
      governingSource: null,
      precedenceReason: null,
      overriddenSources: [],
      clarifications: [...(record.analysis.clarifications ?? []), clarification],
    },
  });

  const events = await listClockEvents(issueKey);
  if (events[events.length - 1]?.type === 'paused_for_clarification') {
    await saveClockEvent({
      issueKey,
      type: 'resumed',
      details: { reason: 'Clarification submitted by the current user.' },
    });
  }
  await syncRfiProperty(issueKey, accountId);
  return enqueueIssueAnalysis(issueKey, { force: true, userId: accountId });
});

resolver.define('proceedWithoutClarification', async (req) => {
  const issueKey = getIssueKey(req);
  const accountId = req?.context?.accountId;
  if (!accountId) {
    throw new Error('A signed-in user is required to proceed.');
  }
  await ensureRfiSchema();
  const record = await getRfiRecord(issueKey);
  if (record?.status !== 'awaiting_clarification') {
    throw new Error('This RFI is not waiting for clarification.');
  }
  await saveRfiAnalysis({
    issueKey,
    status: 'evidence_pending',
    analysis: {
      ...record.analysis,
      skipMissingFields: true,
    },
  });
  const events = await listClockEvents(issueKey);
  if (events[events.length - 1]?.type === 'paused_for_clarification') {
    await saveClockEvent({
      issueKey,
      type: 'resumed',
      details: { reason: 'Coordinator proceeded without missing fields.' },
    });
  }
  await syncRfiProperty(issueKey, accountId);
  return enqueueIssueAnalysis(issueKey, { force: true, userId: accountId });
});

resolver.define('suggestRfiReviewer', async (req) => {
  const issueKey = getIssueKey(req);
  const accountId = req?.context?.accountId;
  if (!accountId) {
    throw new Error('A signed-in user is required to route a reviewer.');
  }

  await ensureRfiSchema();
  const record = await getRfiRecord(issueKey);
  if (!record) {
    throw new Error('Analyze this RFI before routing a reviewer.');
  }

  const issue = await readJiraIssue(issueKey, ['project', 'summary'], accountId);
  const config = normalizeConfig(await getAppSettings());
  const suggestedReviewer = await suggestReviewer({
    issueKey,
    projectKey: issue.fields?.project?.key,
    discipline: record.analysis?.discipline ?? 'unclassified',
    userId: accountId,
    botIgnoreList: config.botIgnoreList,
  });

  if (!suggestedReviewer) {
    return { suggestedReviewer: null, note: 'No assignable reviewer candidate was found in this project.' };
  }

  await saveRfiAnalysis({
    issueKey,
    status: record.status,
    analysis: {
      ...record.analysis,
      suggestedReviewer,
    },
  });
  await syncRfiProperty(issueKey, accountId);
  return { suggestedReviewer };
});

async function isUserInGroup(accountId, groupName, callerId) {
  if (!groupName) {
    return true;
  }
  const response = await api.asUser(callerId).requestJira(
    route`/rest/api/3/user/groups?accountId=${accountId}`,
  );
  if (!response.ok) {
    return false;
  }
  const groups = await response.json();
  return Array.isArray(groups) && groups.some((g) => g?.name?.toLowerCase() === groupName.toLowerCase());
}

resolver.define('assignRfiReviewer', async (req) => {
  const issueKey = getIssueKey(req);
  const accountId = req?.context?.accountId;
  if (!accountId) {
    throw new Error('A signed-in user is required to assign a reviewer.');
  }

  await ensureRfiSchema();
  const config = normalizeConfig(await getAppSettings());
  if (config.coordinatorGroup) {
    const isCoordinator = await isUserInGroup(accountId, config.coordinatorGroup, accountId);
    if (!isCoordinator) {
      throw new Error(`Only members of coordinator group "${config.coordinatorGroup}" can assign reviewers.`);
    }
  }

  const record = await getRfiRecord(issueKey);
  const targetAccountId = req?.payload?.accountId ?? record?.analysis?.suggestedReviewer?.accountId;
  if (!targetAccountId) {
    throw new Error('No reviewer account ID is available to assign.');
  }
  if (config.reviewerGroup) {
    const isReviewerMember = await isUserInGroup(targetAccountId, config.reviewerGroup, accountId);
    if (!isReviewerMember) {
      throw new Error(`Selected assignee is not a member of reviewer group "${config.reviewerGroup}".`);
    }
  }

  const response = await api.asUser(accountId).requestJira(
    route`/rest/api/3/issue/${issueKey}/assignee`,
    {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: targetAccountId }),
    },
  );
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Assigning reviewer on ${issueKey} failed with HTTP ${response.status}${details ? `: ${details}` : '.'}`);
  }

  if (record) {
    await saveRfiAnalysis({
      issueKey,
      status: record.status,
      analysis: {
        ...record.analysis,
        assignedReviewer: record.analysis?.suggestedReviewer?.accountId === targetAccountId
          ? record.analysis.suggestedReviewer
          : { accountId: targetAccountId },
      },
    });
    await syncRfiProperty(issueKey, accountId);
  }

  return { assigned: true, accountId: targetAccountId };
});

resolver.define('approveAndPublishRfi', async (req) => {
  const issueKey = getIssueKey(req);
  const accountId = req?.context?.accountId;
  const officialReply = req?.payload?.officialReply;
  if (!accountId) {
    throw new Error('A signed-in human reviewer is required to approve and publish an official reply.');
  }
  if (typeof officialReply !== 'string' || !officialReply.trim() || officialReply.trim().length > 10000) {
    throw new Error('Enter an official reply of 1 to 10,000 characters before publishing.');
  }

  await ensureRfiSchema();
  const record = await getRfiRecord(issueKey);
  if (record?.status === 'replied') {
    if (record.analysis?.approvedBy !== accountId) {
      throw new Error('Only the reviewer who approved this reply can resume its publication.');
    }
    await syncRfiProperty(issueKey, accountId);
    return {
      published: true,
      issueKey,
      status: 'replied',
      replyMode: record.analysis?.replyMode ?? 'jira_public_comment',
      replyCommentId: record.analysis?.replyCommentId ?? null,
      auditCommentId: record.analysis?.auditCommentId ?? null,
      approvedAt: record.analysis?.approvedAt ?? null,
    };
  }
  if (!record || !['awaiting_review', 'publishing'].includes(record.status)) {
    throw new Error('This RFI is not awaiting human review.');
  }

  const issue = await readJiraIssue(issueKey, ['assignee', 'project'], accountId);
  const config = normalizeConfig(await getAppSettings());
  const assignedAccountId = issue?.fields?.assignee?.accountId
    ?? record.analysis?.assignedReviewer?.accountId
    ?? null;
  if (!assignedAccountId || assignedAccountId !== accountId) {
    throw new Error('Only the assigned reviewer can approve and publish an official reply.');
  }
  if (config.reviewerGroup) {
    const inReviewerGroup = await isUserInGroup(accountId, config.reviewerGroup, accountId);
    if (!inReviewerGroup) {
      throw new Error(`Only members of reviewer group "${config.reviewerGroup}" can approve and publish an official reply.`);
    }
  }

  const isServiceDesk = issue?.fields?.project?.projectTypeKey === 'service_desk';
  if (config.replyMode === 'jsm_public' && !isServiceDesk) {
    throw new Error('The configured JSM public reply mode requires a Jira Service Management project.');
  }
  const replyMode = config.replyMode === 'jsm_public'
    ? 'jsm_public_comment'
    : config.replyMode === 'jira_comment'
      ? 'jira_public_comment'
      : isServiceDesk
        ? 'jsm_public_comment'
        : 'jira_public_comment';

  const trimmedReply = officialReply.trim();
  const overrideReason = typeof req?.payload?.overrideReason === 'string' ? req.payload.overrideReason.trim() : '';
  const storedCitations = typeof listCitations === 'function' ? await listCitations(issueKey) : [];
  const verificationSources = buildVerificationSources(record.analysis, storedCitations);

  const editedFromDraft = typeof record.analysis?.draft === 'string' && trimmedReply !== record.analysis.draft.trim();
  let supersededConflicts = [];
  if (editedFromDraft && record.status === 'awaiting_review') {
    supersededConflicts = findSupersededValueConflicts(trimmedReply, record.analysis?.discrepancy, {
      units: config.units,
      decimalSeparator: config.decimalSeparator,
    });
    if (supersededConflicts.length > 0 && overrideReason.length < 10) {
      const first = supersededConflicts[0];
      throw new Error(`Edited reply states a superseded value (${first.overridden}) instead of the governing value (${first.governing}). Update the reply or supply an override reason (min 10 characters).`);
    }
  }
  let editVerification = { verified: true, verifiedCount: 0, flaggedCount: 0, unverifiedSentences: [], verifiedCitations: [] };
  if (verificationSources.length > 0 && record.status === 'awaiting_review') {
    editVerification = verifyDraftCitations(trimmedReply, verificationSources, {
      units: config.units,
      decimalSeparator: config.decimalSeparator,
    });
    if (!editVerification.verified && overrideReason.length < 10) {
      const reasons = editVerification.unverifiedSentences.map((u) => u.reason).join(' ');
      throw new Error(`Edited reply failed citation verification: ${reasons} Fix the numbers/citations or supply an override reason (min 10 characters).`);
    }
  } else if (editedFromDraft && verificationSources.length === 0 && overrideReason.length < 10) {
    const measRegex = /\b\d+(?:[.,]\d+)?\s?(?:mm|cm|m|inches?|ft|feet|psi|ksi|kpa|mpa|gpa|kn|kg|lbs?|°[cf])/gi;
    const origNums = new Set((String(record.analysis?.draft ?? '').match(measRegex) ?? []).map((m) => m.toLowerCase()));
    const newNums = (trimmedReply.match(measRegex) ?? []).map((m) => m.toLowerCase());
    const introducedUnverifiedNum = newNums.some((n) => !origNums.has(n));
    if (introducedUnverifiedNum) {
      throw new Error('Edited reply introduces numeric claims without verified source citations. Supply an override reason (min 10 characters) or revert to the drafted answer.');
    }
  }

  const approverName = issue?.fields?.assignee?.displayName
    ?? record.analysis?.assignedReviewer?.displayName
    ?? accountId;
  const publishId = record.analysis?.publishId ?? randomUUID();
  const overrideUsed = (!editVerification.verified || supersededConflicts.length > 0) && overrideReason.length >= 10;
  let publishAnalysis = {
    ...record.analysis,
    pendingOfficialReply: trimmedReply,
    publishId,
    replyMode,
    editedFromDraft,
    publishVerificationPassed: editVerification.verified && supersededConflicts.length === 0,
    overrideUsed,
    overrideReason: overrideUsed ? overrideReason : null,
  };
  if (record.status === 'publishing' && record.analysis?.pendingOfficialReply !== trimmedReply) {
    throw new Error('A different official reply is already being published. Resume with the saved reply or contact an administrator.');
  }
  if (record.status === 'awaiting_review') {
    publishAnalysis = {
      ...publishAnalysis,
      publishStartedAt: new Date().toISOString(),
    };
    const claimed = await claimRfiApproval({
      issueKey,
      analysis: publishAnalysis,
    });
    if (!claimed) {
      throw new Error('Another publish action has already started for this RFI. Refresh the panel before trying again.');
    }
    await syncRfiProperty(issueKey, accountId);
  }

  const citations = editVerification.verifiedCitations?.length
    ? editVerification.verifiedCitations
    : (record.analysis?.verifiedCitations ?? []);
  const auditLines = [
    overrideUsed ? 'UNVERIFIED OVERRIDE — Published with human override bypassing failed verification.' : null,
    `gridproof Audit Record — Approved by ${approverName} (${accountId}) (${replyMode})`,
    editedFromDraft ? 'Draft edit status: Edited by assigned reviewer prior to publish.' : 'Draft edit status: Unmodified verified draft.',
    overrideUsed && overrideReason ? `Citation verification override reason: ${overrideReason}` : null,
    !config.reviewerGroup ? 'Governance notice: No reviewerGroup configured; assignment relied on Jira project permissions.' : null,
    record.analysis?.governingSource ? `Governing source: ${record.analysis.governingSource}` : null,
    record.analysis?.precedenceReason ? `Precedence: ${record.analysis.precedenceReason}` : null,
    citations.length
      ? `Verified citations: ${citations.map((c) => `[${c.marker}] ${c.title} (${c.sourceType === 'jira' ? c.issueKey : `Confluence v${c.versionNumber}`})`).join('; ')}`
      : 'Verified citations: none recorded.',
  ].filter(Boolean);

  let replyCommentId = record.analysis?.replyCommentId ?? null;
  let auditCommentId = record.analysis?.auditCommentId ?? null;
  if (record.status === 'publishing' && !replyCommentId) {
    replyCommentId = await findPublishComment(issueKey, publishId, 'official', accountId);
  }
  if (!replyCommentId) {
    const commentResponse = await api.asUser(accountId).requestJira(
      route`/rest/api/3/issue/${issueKey}/comment`,
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: toAdfComment(trimmedReply),
          properties: [
            { key: 'sd.public.comment', value: { internal: false } },
            { key: 'plumbline.approval', value: { publishId, kind: 'official' } },
          ],
        }),
      },
    );
    if (!commentResponse.ok) {
      const details = await commentResponse.text();
      const failure = new Error(`Publishing official reply on ${issueKey} failed with HTTP ${commentResponse.status}${details ? `: ${details}` : '.'}`);
      await saveRfiAnalysis({
        issueKey,
        status: 'awaiting_review',
        analysis: {
          ...record.analysis,
          pendingOfficialReply: null,
          publishStartedAt: null,
        },
      });
      await syncRfiProperty(issueKey, accountId);
      throw failure;
    }

    const comment = await commentResponse.json();
    replyCommentId = comment?.id ?? null;
    if (!replyCommentId) {
      throw new Error(`Jira accepted the official reply for ${issueKey} without returning a comment ID. The publish operation remains pending; inspect the issue comments before retrying.`);
    }
    publishAnalysis = { ...publishAnalysis, replyCommentId };
    await saveRfiAnalysis({
      issueKey,
      status: 'publishing',
      analysis: publishAnalysis,
    });
    await syncRfiProperty(issueKey, accountId);
  }

  if (record.status === 'publishing' && !auditCommentId) {
    auditCommentId = await findPublishComment(issueKey, publishId, 'audit', accountId);
  }
  if (!auditCommentId) {
    const auditResponse = await api.asUser(accountId).requestJira(
      route`/rest/api/3/issue/${issueKey}/comment`,
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: toAdfComment(auditLines.join('\n')),
          properties: [
            { key: 'sd.public.comment', value: { internal: true } },
            { key: 'plumbline.approval', value: { publishId, kind: 'audit' } },
          ],
        }),
      },
    );
    if (!auditResponse.ok) {
      const details = await auditResponse.text();
      throw new Error(`Publishing the internal audit comment on ${issueKey} failed with HTTP ${auditResponse.status}${details ? `: ${details}` : '.'} The official reply is already posted; retry to resume publishing.`);
    }
    const auditComment = await auditResponse.json();
    auditCommentId = auditComment?.id ?? null;
    if (!auditCommentId) {
      throw new Error(`Jira accepted the audit comment for ${issueKey} without returning a comment ID. The publish operation remains pending; inspect the issue comments before retrying.`);
    }
    publishAnalysis = { ...publishAnalysis, replyCommentId, auditCommentId };
    await saveRfiAnalysis({
      issueKey,
      status: 'publishing',
      analysis: publishAnalysis,
    });
    await syncRfiProperty(issueKey, accountId);
  }

  const events = await listClockEvents(issueKey);
  const lastEvent = events[events.length - 1];
  if (!lastEvent) {
    await saveClockEvent({
      issueKey,
      type: 'started',
      details: {
        responseDays: config.responseDays,
        holidays: config.holidays,
        reason: 'Clock initialized on official reply approval.',
      },
    });
    await saveClockEvent({
      issueKey,
      type: 'closed',
      details: { reason: 'Official reply approved and published.', approvedBy: accountId },
    });
  } else if (lastEvent.type === 'paused_for_clarification') {
    await saveClockEvent({
      issueKey,
      type: 'resumed',
      details: { reason: 'Resumed for official reply approval.' },
    });
    await saveClockEvent({
      issueKey,
      type: 'closed',
      details: { reason: 'Official reply approved and published.', approvedBy: accountId },
    });
  } else if (lastEvent.type !== 'closed') {
    await saveClockEvent({
      issueKey,
      type: 'closed',
      details: { reason: 'Official reply approved and published.', approvedBy: accountId },
    });
  }

  const approvedAt = new Date().toISOString();
  await saveApprovedClarification({
    issueKey,
    question: record.analysis?.questionText ?? issueKey,
    answer: trimmedReply,
    approvedBy: approverName,
  });
  if (typeof saveApprovedRuling === 'function') {
    await saveApprovedRuling({
      issueKey,
      discipline: record.analysis?.discipline ?? null,
      governingSource: record.analysis?.governingSource ?? null,
      sourcePageId: record.analysis?.specPageId ?? null,
      sourceVersion: record.analysis?.specVersion ?? null,
      question: record.analysis?.questionText ?? issueKey,
      answer: trimmedReply,
      approvedBy: approverName,
    });
  }

  await saveRfiAnalysis({
    issueKey,
    status: 'replied',
    analysis: {
      ...publishAnalysis,
      status: 'replied',
      pendingOfficialReply: null,
      officialReply: trimmedReply,
      approvedBy: accountId,
      approvedByName: approverName,
      approvedAt,
      replyCommentId,
      auditCommentId,
      replyMode,
    },
  });
  await syncRfiProperty(issueKey, accountId);

  return {
    published: true,
    issueKey,
    status: 'replied',
    replyMode,
    replyCommentId,
    auditCommentId,
    approvedAt,
  };
});

resolver.define('verifyDraftPreview', async (req) => {
  const issueKey = getIssueKey(req);
  const accountId = req?.context?.accountId;
  const candidate = typeof req?.payload?.officialReply === 'string' ? req.payload.officialReply.trim() : '';
  if (!candidate) {
    return {
      verified: false,
      verifiedCount: 0,
      flaggedCount: 1,
      summary: 'Enter reply text to verify.',
      reasons: ['Reply text is empty.'],
    };
  }

  await ensureRfiSchema();
  const [record, configRaw, storedCitations] = await Promise.all([
    getRfiRecord(issueKey),
    getAppSettings(),
    typeof listCitations === 'function' ? listCitations(issueKey) : Promise.resolve([]),
  ]);
  if (!record?.analysis) {
    return {
      verified: false,
      verifiedCount: 0,
      flaggedCount: 1,
      summary: 'Analyze this RFI before verifying edits.',
      reasons: ['No analysis record found.'],
    };
  }
  const redacted = await redactInaccessibleConfluenceData({
    analysis: record.analysis,
    citations: Array.isArray(storedCitations) ? storedCitations : [],
  });
  const redactedAnalysis = redacted?.analysis ?? record.analysis;
  const redactedCitations = redacted?.citations ?? storedCitations;

  const config = normalizeConfig(configRaw);
  const conflicts = findSupersededValueConflicts(candidate, redactedAnalysis?.discrepancy, {
    units: config.units,
    decimalSeparator: config.decimalSeparator,
  });
  if (conflicts.length > 0) {
    const first = conflicts[0];
    return {
      verified: false,
      verifiedCount: 0,
      flaggedCount: conflicts.length,
      summary: `Blocked — "${first.overridden}" is superseded by governing "${first.governing}".`,
      reasons: conflicts.map((c) => `Superseded value ${c.overridden} used instead of governing ${c.governing}.`),
    };
  }

  const verificationSources = buildVerificationSources(redactedAnalysis, redactedCitations);

  if (verificationSources.length === 0) {
    return {
      verified: true,
      verifiedCount: 0,
      flaggedCount: 0,
      summary: 'No numeric/section citations to check.',
      reasons: [],
    };
  }

  const check = verifyDraftCitations(candidate, verificationSources, {
    units: config.units,
    decimalSeparator: config.decimalSeparator,
  });
  if (!check.verified) {
    const reasons = check.unverifiedSentences.map((u) => u.reason);
    return {
      verified: false,
      verifiedCount: check.verifiedCount,
      flaggedCount: check.flaggedCount,
      summary: `Blocked — ${reasons[0] ?? 'Unverified claim detected.'}`,
      reasons,
    };
  }

  return {
    verified: true,
    verifiedCount: check.verifiedCount,
    flaggedCount: 0,
    summary: `Verified — ${check.verifiedCount}/${check.verifiedCount} sentence(s) matched.`,
    reasons: [],
  };
});

resolver.define('publishRulingToConfluence', async (req) => {
  const issueKey = getIssueKey(req);
  const accountId = req?.context?.accountId;
  if (!accountId) {
    throw new Error('A signed-in user is required to log a ruling to Confluence.');
  }

  await ensureRfiSchema();
  const [record, configRaw] = await Promise.all([getRfiRecord(issueKey), getAppSettings()]);
  if (record?.status !== 'replied' || !record?.analysis?.officialReply) {
    throw new Error('Approve and publish this RFI before logging its ruling to Confluence.');
  }
  if (record.analysis?.decisionLogPageUrl) {
    return {
      alreadyLogged: true,
      pageId: record.analysis.decisionLogPageId,
      pageUrl: record.analysis.decisionLogPageUrl,
      title: 'gridproof RFI Decision Register',
    };
  }

  const config = normalizeConfig(configRaw);
  let spaceId = config.targetSpaceId ?? config.specSpaces?.[0] ?? null;
  if (!spaceId && record.analysis?.specPageId) {
    const specRes = await api.asUser(accountId).requestConfluence(
      route`/wiki/api/v2/pages/${record.analysis.specPageId}`,
    );
    if (specRes.ok) {
      const specPage = await specRes.json();
      spaceId = specPage?.spaceId ?? null;
    }
  }
  if (!spaceId) {
    throw new Error('Configure a Target Confluence Space in Settings before logging rulings to Confluence.');
  }

  const registerTitle = 'gridproof RFI Decision Register';
  const approverText = record.analysis.approvedByName ?? record.analysis.approvedBy ?? 'Reviewer';
  const rawApprovedAt = record.analysis.approvedAt ?? new Date().toISOString();
  const parsedApprovedDate = new Date(rawApprovedAt);
  const approvedAtText = Number.isNaN(parsedApprovedDate.getTime())
    ? String(rawApprovedAt)
    : parsedApprovedDate.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
      timeZoneName: 'short',
    });
  const specText = `${record.analysis.specPageTitle ?? 'N/A'}${record.analysis.specVersion ? ` (v${record.analysis.specVersion})` : ''}`;
  const tableRow = (label, value) => ({
    type: 'tableRow',
    content: [
      {
        type: 'tableHeader',
        attrs: { colwidth: [180] },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: label, marks: [{ type: 'strong' }] }] }],
      },
      {
        type: 'tableCell',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: String(value ?? '—') }] }],
      },
    ],
  });
  const entryNodes = [
    {
      type: 'panel',
      attrs: { panelType: 'success' },
      content: [
        {
          type: 'heading',
          attrs: { level: 3 },
          content: [
            { type: 'status', attrs: { text: 'APPROVED', color: 'green', localId: issueKey } },
            { type: 'text', text: `  ${issueKey} — ${record.analysis.governingSource ?? 'Approved RFI Ruling'}` },
          ],
        },
        {
          type: 'table',
          attrs: { isNumberColumnEnabled: false, layout: 'default' },
          content: [
            tableRow('Jira RFI', issueKey),
            tableRow('Governing Authority', record.analysis.governingSource ?? '—'),
            tableRow('Pinned Specification', specText),
            tableRow('Approved By', approverText),
            tableRow('Approved At', approvedAtText),
            tableRow('Official Ruling', record.analysis.officialReply),
          ],
        },
      ],
    },
  ];

  const findRes = await api.asUser(accountId).requestConfluence(
    route`/wiki/api/v2/pages?space-id=${spaceId}&title=${registerTitle}&limit=1&body-format=atlas_doc_format`,
  );
  if (!findRes.ok) {
    const details = await findRes.text();
    throw new Error(`Checking Confluence Decision Register failed with HTTP ${findRes.status}${details ? `: ${details}` : '.'}`);
  }
  const found = await findRes.json();
  const existingPage = found?.results?.[0] ?? null;

  let savedPage = null;
  if (existingPage) {
    const rawBody = existingPage.body?.atlas_doc_format?.value ?? existingPage.body?.atlas_doc_format;
    const parsed = typeof rawBody === 'string' ? JSON.parse(rawBody) : (rawBody ?? { type: 'doc', version: 1, content: [] });
    const nextDoc = {
      type: 'doc',
      version: 1,
      content: [...(Array.isArray(parsed.content) ? parsed.content : []), ...entryNodes],
    };
    const putRes = await api.asUser(accountId).requestConfluence(
      route`/wiki/api/v2/pages/${existingPage.id}`,
      {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: existingPage.id,
          status: 'current',
          title: existingPage.title ?? registerTitle,
          spaceId: String(spaceId),
          body: { representation: 'atlas_doc_format', value: JSON.stringify(nextDoc) },
          version: {
            number: Number(existingPage.version?.number ?? 1) + 1,
            message: `Logged approved ruling for ${issueKey}`,
          },
        }),
      },
    );
    if (!putRes.ok) {
      const details = await putRes.text();
      throw new Error(`Updating Confluence Decision Register failed with HTTP ${putRes.status}${details ? `: ${details}` : '.'}`);
    }
    savedPage = await putRes.json();
  } else {
    const introDoc = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'panel',
          attrs: { panelType: 'info' },
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'gridproof RFI Decision Register', marks: [{ type: 'strong' }] },
                { type: 'text', text: ' — Engineer-approved construction RFI rulings logged from Jira for bidirectional Confluence traceability.' },
              ],
            },
          ],
        },
        ...entryNodes,
      ],
    };
    const postRes = await api.asUser(accountId).requestConfluence(
      route`/wiki/api/v2/pages`,
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spaceId: String(spaceId),
          status: 'current',
          title: registerTitle,
          body: { representation: 'atlas_doc_format', value: JSON.stringify(introDoc) },
        }),
      },
    );
    if (!postRes.ok) {
      const details = await postRes.text();
      throw new Error(`Creating Confluence Decision Register failed with HTTP ${postRes.status}${details ? `: ${details}` : '.'}`);
    }
    savedPage = await postRes.json();
  }

  const pageId = String(savedPage?.id ?? existingPage?.id ?? '');
  const webui = savedPage?._links?.webui ?? existingPage?._links?.webui ?? `/wiki/pages/viewpage.action?pageId=${pageId}`;
  const pageUrl = webui.startsWith('/') ? (webui.startsWith('/wiki') ? webui : `/wiki${webui}`) : webui;

  await saveRfiAnalysis({
    issueKey,
    status: record.status,
    analysis: {
      ...record.analysis,
      decisionLogPageId: pageId,
      decisionLogPageUrl: pageUrl,
    },
  });
  await syncRfiProperty(issueKey, accountId).catch(() => {});

  return {
    logged: true,
    pageId,
    pageUrl,
    title: registerTitle,
  };
});

export const handler = resolver.getDefinitions();
