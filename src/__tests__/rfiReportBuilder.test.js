import { buildStyledPdfString } from '../frontend/rfi-report-frame/rfiReportBuilder';
import { analyzeDiscrepancies } from '../services/discrepancyEngine';

describe('rfiReportBuilder', () => {
  it('renders a valid PDF containing real getRfiPanelData fields (governingSource, discrepancy, impactFlags, clockSummary, citations)', () => {
    const payload = {
      issueKey: 'CLSD-124',
      record: {
        status: 'replied',
        analysis: {
          discipline: 'structural',
          urgency: 'medium',
          impactFlags: { costImpact: true, scheduleImpact: true },
          governingSource: 'CO-04 Approved change: Level 3 Server Room Grid B4 slab thickness',
          precedenceReason: 'Approved Change Order governs over lower-authority sources.',
          verifiedCitations: [
            {
              marker: 'CLSD-186',
              title: 'CO-04 Approved change: Level 3 Server Room Grid B4 slab thickness',
              versionNumber: 2,
              sourceType: 'jira',
              text: 'Supersede the typical 225 mm slab thickness with a 250 mm slab.',
            },
          ],
          discrepancy: {
            detected: true,
            summary: 'CO-04 (250 mm) governs slab thickness over conflicting values.',
            rows: [
              { source: 'CO-04', value: '250 mm', ref: 'CLSD-186', isGoverning: true },
              { source: '03 30 00', value: '225 mm', ref: 'v2', isGoverning: false },
            ],
          },
          approvedBy: 'acc-1',
          approvedByName: 'Kevin Campbell',
          approvedAt: '2026-12-16T18:00:00Z',
          replyMode: 'jira_public_comment',
          publishId: 'pub-123',
          officialReply: 'Use 250 mm slab per CO-04 [CLSD-186].',
        },
      },
      clockSummary: {
        status: 'closed',
        deadlineDate: '2026-12-23',
        elapsedBusinessDays: 2,
        responseDays: 5,
      },
      clockEvents: [
        { type: 'started', at: '2026-12-14 10:00:00' },
        { type: 'closed', at: '2026-12-16 18:00:00', details: { reason: 'Official reply published.' } },
      ],
    };

    const pdf = buildStyledPdfString(payload);

    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('%%EOF');
    expect(pdf).toContain('CLSD-124');
    expect(pdf).toContain('Cost Impact, Schedule Impact');
    expect(pdf).toContain('Contract Clock: closed');
    expect(pdf).toContain('Deadline: 2026-12-23');
    expect(pdf).toContain('Governing Source: CO-04 Approved change: Level 3 Server Room Grid B4 slab thickness');
    expect(pdf).toContain('[CLSD-186]');
    expect(pdf).toContain('v2');
    expect(pdf).toContain('Supersede the typical 225 mm slab thickness with a 250 mm slab.');
    expect(pdf).toContain('DETECTED VALUE DISCREPANCIES');
    expect(pdf).toContain('250 mm');
    expect(pdf).toContain('Kevin Campbell');
  });

  it('renders discrepancy section and [Governing] from real analyzeDiscrepancies() output', () => {
    const realDiscrepancy = analyzeDiscrepancies([
      {
        type: 'Approved Change Order',
        title: 'CO-04 slab revision',
        issueKey: 'SRFI-1',
        text: 'Use a 250 mm slab.',
      },
      {
        type: 'Specification Section',
        title: '03 30 00 Cast-in-Place Concrete',
        versionNumber: 2,
        text: 'Typical floor slabs are 225 mm thick.',
      },
    ], { governingSource: 'CO-04 slab revision' });

    const pdf = buildStyledPdfString({
      issueKey: 'SRFI-20',
      record: {
        status: 'replied',
        analysis: {
          governingSource: 'CO-04 slab revision',
          discrepancy: realDiscrepancy,
          officialReply: 'Use a 250 mm slab [SRFI-1].',
        },
      },
    });

    expect(pdf).toContain('DETECTED VALUE DISCREPANCIES');
    expect(pdf).toContain('CO-04 slab revision');
    expect(pdf).toContain('[Governing]');
    expect(pdf).toContain('[Overridden/Conflicting]');
  });
});
