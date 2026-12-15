import api, { route } from '@forge/api';

function toIssueAri(cloudId, issueIdOrKey) {
  if (!cloudId || !issueIdOrKey) {
    return null;
  }
  return `ari:cloud:jira:${cloudId}:issue/${issueIdOrKey}`;
}

export async function getRelatedWorkForIssue({
  issueKey,
  issueId = null,
  cloudId = null,
  userId = null,
} = {}) {
  if (!issueKey || !userId) {
    return {
      source: 'unavailable',
      incomplete: true,
      note: 'Missing issueKey or userId; related work may be incomplete.',
      relatedIssues: [],
      relatedPages: [],
      contributors: [],
    };
  }

  let graphOk = false;
  const relatedIssues = [];
  const relatedPages = [];
  const contributors = [];

  const issueAri = toIssueAri(cloudId, issueId);
  if (issueAri) {
    const query = `
      query gridproof_relatedWork {
        jiraWorkItem(id: ${JSON.stringify(issueAri)}) {
          id
          key
          summary
          assignee {
            accountId
            name
          }
          linkedIssues(first: 10) {
            edges {
              node {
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
    try {
      const response = await api.asUser(userId).requestTeamworkGraph(query);
      if (response.ok) {
        const result = await response.json();
        const item = result?.data?.jiraWorkItem;
        if (item && !result.errors?.length) {
          graphOk = true;
          if (item.assignee?.accountId) {
            contributors.push({
              accountId: item.assignee.accountId,
              displayName: item.assignee.name ?? item.assignee.accountId,
              role: 'Assignee (Teamwork Graph)',
            });
          }
          for (const edge of item.linkedIssues?.edges ?? []) {
            if (edge?.node?.key) {
              relatedIssues.push({
                key: edge.node.key,
                summary: edge.node.summary ?? '',
                status: edge.node.status?.name ?? 'Unknown',
                source: 'Teamwork Graph',
              });
            }
          }
        }
      }
    } catch {
      graphOk = false;
    }
  }

  // Transparent Jira REST fallback for linked issues & project context when TWG returns empty or errors
  if (!graphOk) {
    try {
      const jiraRes = await api.asUser(userId).requestJira(
        route`/rest/api/3/issue/${issueKey}?fields=issuelinks,assignee,reporter,remotelink`,
      );
      if (jiraRes.ok) {
        const issue = await jiraRes.json();
        const links = issue?.fields?.issuelinks ?? [];
        for (const link of links.slice(0, 10)) {
          const target = link.outwardIssue ?? link.inwardIssue;
          if (target?.key) {
            relatedIssues.push({
              key: target.key,
              summary: target.fields?.summary ?? '',
              status: target.fields?.status?.name ?? 'Unknown',
              source: 'Jira issue links (TWG fallback)',
            });
          }
        }
        if (issue?.fields?.assignee?.accountId) {
          contributors.push({
            accountId: issue.fields.assignee.accountId,
            displayName: issue.fields.assignee.displayName ?? issue.fields.assignee.accountId,
            role: 'Assignee',
          });
        }
        if (
          issue?.fields?.reporter?.accountId
          && issue.fields.reporter.accountId !== issue.fields.assignee?.accountId
        ) {
          contributors.push({
            accountId: issue.fields.reporter.accountId,
            displayName: issue.fields.reporter.displayName ?? issue.fields.reporter.accountId,
            role: 'Reporter',
          });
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
              source: 'Jira remote links (TWG fallback)',
            });
          }
        }
      }
    } catch {
      // Keep graceful empty lists with incomplete notice
    }
  }

  return {
    source: graphOk ? 'teamwork-graph' : 'jira-fallback',
    incomplete: !graphOk,
    note: graphOk
      ? 'Related work retrieved from Teamwork Graph (provenance only, not citation evidence).'
      : 'Teamwork Graph relationship query was unavailable or empty; showing Jira link fallback (results may be incomplete).',
    relatedIssues,
    relatedPages,
    contributors,
  };
}
