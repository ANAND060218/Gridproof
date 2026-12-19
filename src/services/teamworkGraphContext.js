import api, { route } from '@forge/api';

function toUserAri(accountId) {
  return accountId.startsWith('ari:cloud:identity::user/')
    ? accountId
    : `ari:cloud:identity::user/${accountId}`;
}

async function queryContributorGraphWork(accountId, userId) {
  const userAri = toUserAri(accountId);
  const query = `
    query gridproof_contributorWork {
      atlassianUserAssignedJiraWorkItems(userId: ${JSON.stringify(userAri)}, first: 15) {
        edges {
          node {
            ... on JiraWorkItem {
              id
              key
              summary
              status {
                name
              }
            }
          }
        }
      }
    }
  `;
  const response = await api.asUser(userId).requestTeamworkGraph(query);
  if (!response.ok) {
    return { ok: false, error: `Teamwork Graph returned HTTP ${response.status}.`, items: [] };
  }
  const result = await response.json();
  const edges = result?.data?.atlassianUserAssignedJiraWorkItems?.edges;
  if (!Array.isArray(edges)) {
    return {
      ok: false,
      error: result?.errors?.[0]?.message ?? 'Teamwork Graph returned no work items.',
      items: [],
    };
  }
  const items = edges
    .map((e) => e?.node)
    .filter((node) => node?.key)
    .map((node) => ({
      key: node.key,
      summary: node.summary ?? '',
      status: node.status?.name ?? 'Unknown',
      source: 'Teamwork Graph',
    }));
  return { ok: true, error: result?.errors?.[0]?.message ?? null, items };
}

export async function getRelatedWorkForIssue({
  issueKey,
  userId = null,
} = {}) {
  if (!issueKey || !userId) {
    return {
      source: 'unavailable',
      incomplete: true,
      note: 'Missing issueKey or userId; related work could not be loaded.',
      relatedIssues: [],
      relatedPages: [],
      contributors: [],
      twgActiveWork: [],
      twgSharedProjects: [],
    };
  }

  const relatedIssues = [];
  const relatedPages = [];
  const contributors = [];
  const twgMap = new Map();
  let twgError = null;
  let graphOk = false;

  let assigneeAccountId = null;
  let reporterAccountId = null;

  try {
    const jiraRes = await api.asUser(userId).requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=issuelinks,assignee,reporter`,
    );
    if (jiraRes.ok) {
      const issue = await jiraRes.json();
      for (const link of (issue?.fields?.issuelinks ?? []).slice(0, 10)) {
        const target = link.outwardIssue ?? link.inwardIssue;
        if (target?.key) {
          relatedIssues.push({
            key: target.key,
            summary: target.fields?.summary ?? '',
            status: target.fields?.status?.name ?? 'Unknown',
            source: 'Jira issue link',
          });
        }
      }
      if (issue?.fields?.assignee?.accountId) {
        assigneeAccountId = issue.fields.assignee.accountId;
        contributors.push({
          accountId: assigneeAccountId,
          displayName: issue.fields.assignee.displayName ?? assigneeAccountId,
          role: 'Assignee',
        });
      }
      if (issue?.fields?.reporter?.accountId) {
        reporterAccountId = issue.fields.reporter.accountId;
        if (reporterAccountId !== assigneeAccountId) {
          contributors.push({
            accountId: reporterAccountId,
            displayName: issue.fields.reporter.displayName ?? reporterAccountId,
            role: 'Reporter',
          });
        }
      }
    }

    const remoteRes = await api.asUser(userId).requestJira(
      route`/rest/api/3/issue/${issueKey}/remotelink`,
    );
    if (remoteRes.ok) {
      const remotes = await remoteRes.json();
      for (const remote of (Array.isArray(remotes) ? remotes : []).slice(0, 10)) {
        if (remote?.object?.url) {
          relatedPages.push({
            title: remote.object.title ?? 'Linked Confluence Page',
            url: remote.object.url,
            source: 'Jira remote link',
          });
        }
      }
    }
  } catch {
    // Keep partial Jira context
  }

  // Query Teamwork Graph for both Assignee and Reporter (multi-contributor cross-project provenance)
  const targetAccounts = [...new Set([assigneeAccountId, reporterAccountId, userId].filter(Boolean))].slice(0, 2);
  for (const acctId of targetAccounts) {
    try {
      const res = await queryContributorGraphWork(acctId, userId);
      if (res.ok) {
        graphOk = true;
        for (const item of res.items) {
          if (item.key !== issueKey && !twgMap.has(item.key)) {
            twgMap.set(item.key, item);
          }
        }
      } else if (!twgError && res.error) {
        twgError = res.error;
      }
    } catch (err) {
      if (!twgError) {
        twgError = `Teamwork Graph request failed: ${err.message}`;
      }
    }
  }

  const twgActiveWork = [...twgMap.values()].slice(0, 12);
  const twgActiveProjects = [...new Set(
    twgActiveWork
      .map((item) => item.key.split('-')[0])
      .filter(Boolean),
  )];

  return {
    source: graphOk ? 'teamwork-graph' : 'jira-only',
    incomplete: !graphOk,
    note: graphOk
      ? `Teamwork Graph (atlassianUserAssignedJiraWorkItems) returned ${twgActiveWork.length} contributor active item(s) across ${twgActiveProjects.length || 1} project(s) (context only, not citation evidence).`
      : `Teamwork Graph unavailable (${twgError ?? 'no data'}); showing Jira issue links & people only.`,
    relatedIssues,
    relatedPages,
    contributors,
    twgActiveWork,
    twgActiveProjects,
  };
}
