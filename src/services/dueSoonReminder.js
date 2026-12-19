import api, { route } from '@forge/api';
import { ensureRfiSchema, listClockEvents, listRfiRecords, saveRfiAnalysis } from './rfiStore';
import { addBusinessDays, normalizeClockEvents, summarizeContractClock } from './contractClock';

const OPEN_STATUSES = new Set(['awaiting_clarification', 'evidence_pending', 'awaiting_review']);

export function isDueWithinOneBusinessDay(clockSummary, now = new Date(), holidays = []) {
  if (!clockSummary || clockSummary.status !== 'running' || clockSummary.overdue) {
    return false;
  }
  const nextBusinessDay = addBusinessDays(now, 1, holidays);
  return clockSummary.deadlineDate <= nextBusinessDay;
}

export async function runDueSoonReminders({ now = new Date() } = {}) {
  await ensureRfiSchema();
  const records = await listRfiRecords(100);
  const reminded = [];
  const failures = [];

  for (const record of records) {
    try {
      if (!OPEN_STATUSES.has(record.status)) {
        continue;
      }
      if (record.analysis?.dueSoonReminderSentAt) {
        continue;
      }

      const events = await listClockEvents(record.issue_key);
      const start = events.find((event) => event.type === 'started');
      if (!Number.isInteger(start?.details?.responseDays)) {
        continue;
      }

      const holidays = start.details.holidays ?? [];
      const clockSummary = summarizeContractClock({
        events: normalizeClockEvents(events),
        responseDays: start.details.responseDays,
        now,
        holidays,
      });

      if (!isDueWithinOneBusinessDay(clockSummary, now, holidays)) {
        continue;
      }

      const reviewer = record.analysis?.assignedReviewer ?? record.analysis?.suggestedReviewer ?? null;
      const content = [
        { type: 'text', text: `gridproof Reminder: This RFI is due on ${clockSummary.deadlineDate} (within 1 business day). ` },
        ...(reviewer?.accountId
          ? [{ type: 'mention', attrs: { id: reviewer.accountId, text: `@${reviewer.displayName ?? 'Reviewer'}` } }]
          : [{ type: 'text', text: 'Please review and publish an official reply.' }]),
      ];

      const response = await api.asApp().requestJira(
        route`/rest/api/3/issue/${record.issue_key}/comment`,
        {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            body: {
              type: 'doc',
              version: 1,
              content: [{ type: 'paragraph', content }],
            },
            properties: [
              { key: 'sd.public.comment', value: { internal: true } },
            ],
          }),
        },
      );

      if (response.ok) {
        await saveRfiAnalysis({
          issueKey: record.issue_key,
          status: record.status,
          analysis: {
            ...record.analysis,
            dueSoonReminderSentAt: now.toISOString(),
          },
        });
        reminded.push(record.issue_key);
      } else {
        failures.push({ issueKey: record.issue_key, error: `HTTP ${response.status}` });
      }
    } catch (err) {
      failures.push({ issueKey: record.issue_key, error: err?.message ?? 'Unknown error' });
    }
  }

  const incomplete = records.length === 100;
  if (incomplete) {
    console.warn('[gridproof reminders] Checked the latest 100 records; additional due RFIs may not have been scanned.');
  }
  return {
    checked: records.length,
    reminded,
    failures,
    incomplete,
    ...(incomplete ? { note: 'Only the latest 100 records were checked; additional due RFIs may not have been scanned.' } : {}),
  };
}
