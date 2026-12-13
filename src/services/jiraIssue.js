import api, { route } from '@forge/api';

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
      console.warn(`[Hold Point JiraSync] Updating native fields on ${issueKey} returned HTTP ${response.status}: ${details}`);
      return { synced: false, status: response.status, error: details || `HTTP ${response.status}` };
    }
    return { synced: true, fields };
  } catch (error) {
    console.warn(`[Hold Point JiraSync] Updating native fields on ${issueKey} failed: ${error.message}`);
    return { synced: false, error: error.message };
  }
}
