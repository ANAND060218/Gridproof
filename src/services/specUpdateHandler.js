import api, { route } from '@forge/api';
import {
  deleteSpecChunks,
  ensureRfiSchema,
  getAppSettings,
  getRfiRecord,
  listAllCitations,
  listApprovedRulings,
  listSpecChunks,
  saveRfiAnalysis,
  saveSpecChunks,
} from './rfiStore';
import { chunkSpecPage } from './specChunker';
import { normalizeConfig } from './configService';
import { syncRfiProperty } from './rfiProperty';

function toInternalAlertAdf(text) {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

export async function handleConfluencePageUpdated(event, context) {
  const pageId = event?.content?.id ? String(event.content.id) : null;
  if (!pageId) {
    return { handled: false, reason: 'missing-page-id' };
  }

  await ensureRfiSchema();
  const [configRaw, citations, rulings, existingChunks] = await Promise.all([
    getAppSettings(),
    listAllCitations(200),
    listApprovedRulings(50),
    listSpecChunks(200),
  ]);
  const config = normalizeConfig(configRaw);
  const trackedPageIds = new Set([
    ...(config.specPageIds ?? []).map(String),
    ...citations.map((c) => String(c.pageId ?? '')),
    ...rulings.map((r) => String(r.sourcePageId ?? '')),
    ...existingChunks.map((c) => String(c.pageId ?? '')),
  ].filter(Boolean));

  if (!trackedPageIds.has(pageId)) {
    return { handled: false, reason: 'not-a-tracked-spec-page', pageId };
  }

  const userId = event?.atlassianId
    ?? event?.user?.accountId
    ?? event?.content?.version?.by?.accountId
    ?? context?.principal?.accountId
    ?? null;
  let newVersion = event?.content?.version?.number ?? null;
  let pageTitle = event?.content?.title ?? `Page ${pageId}`;
  let reindexedChunks = 0;

  if (userId) {
    try {
      const pageRes = await api.asUser(userId).requestConfluence(
        route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`,
      );
      if (pageRes.ok) {
        const page = await pageRes.json();
        newVersion = page?.version?.number ?? newVersion;
        pageTitle = page?.title ?? pageTitle;
        const body = page?.body?.atlas_doc_format?.value ?? page?.body?.atlas_doc_format ?? null;
        if (body && newVersion) {
          const chunks = chunkSpecPage({
            pageId,
            pageTitle,
            versionNumber: newVersion,
            body,
          });
          await deleteSpecChunks(pageId);
          await saveSpecChunks(pageId, chunks);
          reindexedChunks = chunks.length;
        }
      }
    } catch {
      // Continue with stale-ruling flagging using event metadata
    }
  }

  const affectedMap = new Map();
  for (const r of rulings) {
    if (String(r.sourcePageId ?? '') === pageId && r.issueKey) {
      const oldVer = Number(r.sourceVersion ?? 0);
      if (!newVersion || oldVer === 0 || oldVer < Number(newVersion)) {
        affectedMap.set(r.issueKey, oldVer || null);
      }
    }
  }
  for (const c of citations) {
    if (String(c.pageId ?? '') === pageId && c.issueKey && !affectedMap.has(c.issueKey)) {
      const oldVer = Number(c.versionNumber ?? 0);
      if (!newVersion || oldVer === 0 || oldVer < Number(newVersion)) {
        affectedMap.set(c.issueKey, oldVer || null);
      }
    }
  }

  const flaggedIssues = [];
  for (const [issueKey, oldVer] of [...affectedMap.entries()].slice(0, 10)) {
    const record = await getRfiRecord(issueKey);
    const alertKey = `${pageId}:v${newVersion ?? 'updated'}`;
    if (record?.analysis?.specUpdateAlerts?.includes(alertKey)) {
      continue;
    }

    const message = `gridproof Spec Update Alert: "${pageTitle}" updated to v${newVersion ?? 'latest'}${oldVer ? ` (RFI cited v${oldVer})` : ''}. Review this ruling for potential impact.`;

    if (record) {
      await saveRfiAnalysis({
        issueKey,
        status: record.status,
        analysis: {
          ...record.analysis,
          specUpdateAlerts: [...(record.analysis?.specUpdateAlerts ?? []), alertKey],
          incompleteNotices: [
            ...(record.analysis?.incompleteNotices ?? []).filter((n) => !n.includes(pageTitle)),
            message,
          ],
        },
      });
      if (userId) {
        await syncRfiProperty(issueKey, userId).catch(() => {});
      }
    }

    if (userId) {
      try {
        await api.asUser(userId).requestJira(
          route`/rest/api/3/issue/${issueKey}/comment`,
          {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({
              body: toInternalAlertAdf(message),
              properties: [{ key: 'sd.public.comment', value: { internal: true } }],
            }),
          },
        );
      } catch {
        // Non-fatal if user lacks comment permission on one issue
      }
    }
    flaggedIssues.push(issueKey);
  }

  return {
    handled: true,
    pageId,
    newVersion,
    reindexedChunks,
    flaggedIssues,
  };
}
