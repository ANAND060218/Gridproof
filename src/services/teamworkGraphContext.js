import api, { route } from '@forge/api';

function toUserAri(accountId) {
  return accountId.startsWith('ari:cloud:identity::user/')
    ? accountId
    : `ari:cloud:identity::user/${accountId}`;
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
    };
  }

  const relatedIssues = [];
  const relatedPages = [];
  const contributors = [];
  const twgActiveWork = [];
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

  // Query real Teamwork Graph curated endpoint for the primary contributor's cross-project work items
  const targetAccountId = assigneeAccountId ?? reporterAccountId ?? userId;
  if (targetAccountId) {
    const userAri = toUserAri(targetAccountId);
    const query = `
      query gridproof_contributorWork {
        atlassianUserAssignedJiraWorkItems(userId: ${JSON.stringify(userAri)}, first: 10) {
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
    try {
      const response = await api.asUser(userId).requestTeamworkGraph(query);
      if (!response.ok) {
        twgError = `Teamwork Graph returned HTTP ${response.status}.`;
      } else {
        const result = await response.json();
        const edges = result?.data?.atlassianUserAssignedJiraWorkItems?.edges;
        if (!Array.isArray(edges)) {
          twgError = result?.errors?.[0]?.message ?? 'Teamwork Graph returned no work items.';
        } else {
          graphOk = true;
          for (const edge of edges) {
            const node = edge?.node;
            if (node?.key && node.key !== issueKey) {
              twgActiveWork.push({
                key: node.key,
                summary: node.summary ?? '',
                status: node.status?.name ?? 'Unknown',
                source: 'Teamwork Graph',
              });
            }
          }
          if (result?.errors?.length) {
            twgError = result.errors[0]?.message ?? null;
          }
        }
      }
    } catch (err) {
      twgError = `Teamwork Graph request failed: ${err.message}`;
    }
  }

  return {
    source: graphOk ? 'teamwork-graph' : 'jira-only',
    incomplete: !graphOk,
    note: graphOk
      ? 'Contributor workload & cross-project items retrieved from Teamwork Graph (provenance only, not citation evidence).'
      : `Teamwork Graph unavailable (${twgError ?? 'no data'}); showing Jira issue links & people only.`,
    relatedIssues,
    relatedPages,
    contributors,
    twgActiveWork,
  };
}
