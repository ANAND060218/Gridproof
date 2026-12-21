import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  BarChart,
  DatePicker,
  DonutChart,
  DynamicTable,
  EmptyState,
  Heading,
  HorizontalBarChart,
  Image,
  Inline,
  Label,
  Link,
  Lozenge,
  PieChart,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Tag,
  TagGroup,
  Text,
  TextArea,
  Textfield,
  Toggle,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import gridproofLogo from './gridproof-logo.png';

const globalHeaderStyle = xcss({
  backgroundColor: 'color.background.accent.blue.subtlest',
  borderColor: 'color.border.accent.blue',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});

const kpiCardStyle = xcss({
  backgroundColor: 'color.background.neutral.subtle',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.100',
  padding: 'space.150',
  flexGrow: 1,
  minWidth: '180px',
});

const fullWidthBoxStyle = xcss({
  width: '100%',
});

const chartCardStyle = xcss({
  backgroundColor: 'color.background.neutral.subtle',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
  flexGrow: 1,
  minWidth: '300px',
  width: '50%',
});

const settingsCardStyle = xcss({
  backgroundColor: 'color.background.neutral.subtle',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});

const settingsFormColumnStyle = xcss({
  flexGrow: 2,
  minWidth: '360px',
});

const settingsSideColumnStyle = xcss({
  flexGrow: 1,
  minWidth: '280px',
});

const saveBarStyle = xcss({
  backgroundColor: 'color.background.accent.blue.subtlest',
  borderColor: 'color.border.accent.blue',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.100',
  padding: 'space.150',
});

const compactNumberBoxStyle = xcss({
  width: '110px',
});

const REPLY_MODE_DESCRIPTIONS = {
  auto: 'Posts a JSM customer-visible reply on Service Management projects or a standard Jira comment on Jira Software projects (human approval required).',
  jsm_public: 'Always posts official answers as a JSM customer-visible public reply (human approval required).',
  jira_comment: 'Always posts official answers as a standard Jira issue comment (human approval required).',
};

const STATUS_APPEARANCE = {
  awaiting_clarification: 'moved',
  evidence_pending: 'default',
  awaiting_review: 'inprogress',
  approved: 'success',
  replied: 'success',
  analysis_failed: 'removed',
};

const STATUS_LABEL = {
  awaiting_clarification: 'Awaiting Clarification',
  evidence_pending: 'Evidence Pending',
  awaiting_review: 'Awaiting Review',
  publishing: 'Publishing Official Reply',
  approved: 'Approved',
  replied: 'Replied',
  analysis_failed: 'Failed',
};

const RFI_TABLE_HEAD = {
  cells: [
    { key: 'issueKey', content: 'RFI', isSortable: true },
    { key: 'summary', content: 'Summary' },
    { key: 'discipline', content: 'Discipline', isSortable: true },
    { key: 'status', content: 'Status', isSortable: true },
    { key: 'ballInCourt', content: 'Ball in Court' },
    { key: 'clock', content: 'Contract Clock' },
    { key: 'governing', content: 'Governing Source' },
  ],
};

const HOTSPOT_TABLE_HEAD = {
  cells: [
    { key: 'section', content: 'Spec Section' },
    { key: 'page', content: 'Confluence Page' },
    { key: 'count', content: 'RFIs Cited' },
    { key: 'issues', content: 'Issues' },
    { key: 'action', content: 'Action' },
  ],
};

const App = () => {
  const [data, setData] = useState(null);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [disciplineFilter, setDisciplineFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [clockFilter, setClockFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('default');

  const [targetProjectKey, setTargetProjectKey] = useState('');
  const [targetSpaceId, setTargetSpaceId] = useState('');
  const [rfiIssueTypes, setRfiIssueTypes] = useState(['rfi', 'request for information']);
  const [projectIssueTypes, setProjectIssueTypes] = useState([]);
  const [replyMode, setReplyMode] = useState('auto');
  const [responseDays, setResponseDays] = useState('5');
  const [holidays, setHolidays] = useState([]);
  const [holidayPickerValue, setHolidayPickerValue] = useState('');
  const [llmEnabled, setLlmEnabled] = useState(false);
  const [syncNativeJiraFields, setSyncNativeJiraFields] = useState(false);
  const [approvalStatuses, setApprovalStatuses] = useState('Approved, Done');
  const [coordinatorGroup, setCoordinatorGroup] = useState('');
  const [reviewerGroup, setReviewerGroup] = useState('');
  const [showPermissions, setShowPermissions] = useState(false);
  const [healthChecks, setHealthChecks] = useState([]);
  const [gapTasks, setGapTasks] = useState({});

  const refresh = async () => {
    const nextData = await invoke('getGlobalPageData');
    setData(nextData);
    setTargetProjectKey(nextData?.settings?.targetProjectKey ?? '');
    setTargetSpaceId(nextData?.settings?.targetSpaceId ?? '');
    if (Array.isArray(nextData?.settings?.rfiIssueTypes)) {
      setRfiIssueTypes(nextData.settings.rfiIssueTypes);
    }
    setProjectIssueTypes(Array.isArray(nextData?.projectIssueTypes) ? nextData.projectIssueTypes : []);
    setReplyMode(nextData?.settings?.replyMode ?? 'auto');
    setResponseDays(String(nextData?.settings?.responseDays ?? 5));
    setHolidays(Array.isArray(nextData?.settings?.holidays) ? nextData.settings.holidays : []);
    setLlmEnabled(nextData?.settings?.llmEnabled === true);
    setSyncNativeJiraFields(nextData?.settings?.syncNativeJiraFields === true);
    setApprovalStatuses((nextData?.settings?.approvedStatusNames ?? ['Approved', 'Done']).join(', '));
    setCoordinatorGroup(nextData?.settings?.coordinatorGroup ?? '');
    setReviewerGroup(nextData?.settings?.reviewerGroup ?? '');
  };

  useEffect(() => {
    refresh().catch((loadError) => setError(loadError.message));
  }, []);

  const runSampleAction = async (actionName) => {
    setBusy(true);
    setError('');
    setResult('');
    try {
      if (actionName === 'loadSampleProject') {
        await invoke('saveGridproofSettings', {
          targetProjectKey: targetProjectKey || null,
          targetSpaceId: targetSpaceId || null,
          rfiProjects: targetProjectKey ? [targetProjectKey] : [],
          rfiIssueTypes,
          replyMode,
          responseDays,
          holidays,
          llmEnabled,
          syncNativeJiraFields,
          approvedStatusNames: approvalStatuses.split(',').map(s => s.trim()).filter(Boolean),
          coordinatorGroup: coordinatorGroup.trim() || null,
          reviewerGroup: reviewerGroup.trim() || null,
        });
        const actionResult = await invoke('loadSampleProject', {
          targetProjectKey: targetProjectKey || null,
          targetSpaceId: targetSpaceId || null,
        });
        await invoke('indexConfiguredSpecs');
        const health = await invoke('runHealthCheck');
        setHealthChecks(health.checks ?? []);
        setResult(
          `Created ${actionResult.resourceCount} resources in ${actionResult.projectName} (${actionResult.projectKey}), indexed specs, and ran health check. Test RFI: ${actionResult.testRfiKey}; approved change order: ${actionResult.changeOrderKey}.`,
        );
      } else {
        const actionResult = await invoke(actionName);
        const unconfirmed = actionResult.unconfirmedResources ?? [];
        setResult(
          `Removed ${actionResult.removed} recorded sample resources and cleared ${actionResult.clearedAnalyses ?? 0} stored sample analysis record(s).`
          + (unconfirmed.length > 0
            ? ` Jira/Confluence returned 404 for ${unconfirmed.length} resource(s); they may be deleted or hidden, so remote removal could not be confirmed.`
            : ''),
        );
      }
      await refresh();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    setBusy(true);
    setError('');
    setResult('');
    try {
      await invoke('saveGridproofSettings', {
        targetProjectKey: targetProjectKey || null,
        targetSpaceId: targetSpaceId || null,
        rfiProjects: targetProjectKey ? [targetProjectKey] : [],
        rfiIssueTypes,
        replyMode,
        responseDays,
        holidays,
        llmEnabled,
        syncNativeJiraFields,
        approvedStatusNames: approvalStatuses.split(',').map(s => s.trim()).filter(Boolean),
        coordinatorGroup: coordinatorGroup.trim() || null,
        reviewerGroup: reviewerGroup.trim() || null,
      });
      setResult('Setup wizard configuration saved.');
      await refresh();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReindexSpecs = async () => {
    setBusy(true);
    setError('');
    setResult('');
    try {
      const res = await invoke('indexConfiguredSpecs');
      setResult(
        `Indexed ${res.chunksIndexed} spec section chunk(s) across ${res.pagesIndexed} Confluence page(s).`
        + (res.incomplete ? ' The 100-page per-space limit was reached; results may be incomplete.' : ''),
      );
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleHealthCheck = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await invoke('runHealthCheck');
      setHealthChecks(res.checks ?? []);
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSpecGapTask = async (spot) => {
    setBusy(true);
    setError('');
    setResult('');
    try {
      const res = await invoke('createSpecGapTask', {
        sectionNumber: spot.sectionNumber,
        pageTitle: spot.pageTitle,
        issueKeys: spot.issues,
      });
      setGapTasks((prev) => ({
        ...prev,
        [`${spot.sectionNumber}::${spot.pageTitle}`]: res.issueKey,
      }));
      setResult(
        res.duplicate
          ? `Spec Gap task already exists for Section ${spot.sectionNumber}: ${res.issueKey}.`
          : `Created Spec Gap task ${res.issueKey} for Section ${spot.sectionNumber}.`,
      );
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <Stack space="space.200">
        <Heading size="large">gridproof RFI Desk</Heading>
        <Spinner size="medium" />
      </Stack>
    );
  }

  const allRows = data.rows ?? [];
  const getClockBucket = (row) => {
    if (row.analysisStatus === 'replied' || row.clockSummary?.status === 'closed') return 'closed';
    if (row.clockSummary?.overdue) return 'overdue';
    if (row.clockSummary?.status === 'paused_for_clarification' || row.clockSummary?.status === 'paused') return 'paused';
    if (
      row.clockSummary
      && Number.isInteger(row.clockSummary.responseDays)
      && Number.isInteger(row.clockSummary.elapsedBusinessDays)
      && (row.clockSummary.responseDays - row.clockSummary.elapsedBusinessDays) <= 1
    ) {
      return 'due_soon';
    }
    return 'on_track';
  };

  const query = searchQuery.trim().toLowerCase();
  const filteredRows = allRows.filter((row) => {
    if (statusFilter !== 'all' && row.analysisStatus !== statusFilter) {
      return false;
    }
    if (disciplineFilter !== 'all' && row.discipline !== disciplineFilter) {
      return false;
    }
    if (projectFilter !== 'all' && row.projectKey !== projectFilter) {
      return false;
    }
    if (clockFilter !== 'all' && getClockBucket(row) !== clockFilter) {
      return false;
    }
    if (query) {
      const haystack = `${row.issueKey ?? ''} ${row.summary ?? ''} ${row.governingSource ?? ''} ${row.ballInCourt ?? ''}`.toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });

  const sortedRows = [...filteredRows].sort((a, b) => {
    if (sortBy === 'deadline_asc') {
      const da = a.clockSummary?.deadlineDate ?? '9999-12-31';
      const db = b.clockSummary?.deadlineDate ?? '9999-12-31';
      return da.localeCompare(db);
    }
    if (sortBy === 'key_asc') {
      return String(a.issueKey ?? '').localeCompare(String(b.issueKey ?? ''), undefined, { numeric: true });
    }
    if (sortBy === 'key_desc') {
      return String(b.issueKey ?? '').localeCompare(String(a.issueKey ?? ''), undefined, { numeric: true });
    }
    if (sortBy === 'status') {
      return String(a.analysisStatus ?? '').localeCompare(String(b.analysisStatus ?? ''));
    }
    return 0;
  });

  const tableRows = sortedRows.map((row) => ({
    key: row.issueKey,
    cells: [
      {
        key: 'issueKey',
        content: <Link href={`/browse/${row.issueKey}`}>{row.issueKey}</Link>,
      },
      {
        key: 'summary',
        content: <Text>{row.summary}</Text>,
      },
      {
        key: 'discipline',
        content: <Lozenge appearance="default">{row.discipline}</Lozenge>,
      },
      {
        key: 'status',
        content: (
          <Inline space="space.050">
            <Lozenge appearance={STATUS_APPEARANCE[row.analysisStatus] ?? 'default'}>
              {STATUS_LABEL[row.analysisStatus] ?? row.analysisStatus}
            </Lozenge>
            {row.overrideUsed ? <Lozenge appearance="removed">UNVERIFIED OVERRIDE</Lozenge> : null}
          </Inline>
        ),
      },
      {
        key: 'ballInCourt',
        content: <Text>{row.ballInCourt}</Text>,
      },
      {
        key: 'clock',
        content: row.clockSummary ? (
          <Inline space="space.050">
            <Text>
              {row.clockSummary.deadlineDate} ({row.clockSummary.elapsedBusinessDays}d)
            </Text>
            {row.clockSummary.overdue ? <Lozenge appearance="removed">Overdue</Lozenge> : null}
          </Inline>
        ) : (
          <Text>—</Text>
        ),
      },
      {
        key: 'governing',
        content: <Text>{row.governingSource ?? 'Pending'}</Text>,
      },
    ],
  }));

  const hotspotRows = (data.specHotspots ?? []).map((spot) => {
    const existingTaskKey = gapTasks[`${spot.sectionNumber}::${spot.pageTitle}`];
    return {
      key: `${spot.sectionNumber}-${spot.pageTitle}`,
      cells: [
        { key: 'section', content: <Text>{spot.sectionNumber}</Text> },
        { key: 'page', content: <Text>{spot.pageTitle}</Text> },
        { key: 'count', content: <Lozenge appearance="inprogress">{spot.count}</Lozenge> },
        { key: 'issues', content: <Text>{spot.issues.join(', ')}</Text> },
        {
          key: 'action',
          content: existingTaskKey ? (
            <Link href={`/browse/${existingTaskKey}`}>{existingTaskKey}</Link>
          ) : (
            <Button isDisabled={busy} onClick={() => handleCreateSpecGapTask(spot)}>
              Create Design Task
            </Button>
          ),
        },
      ],
    };
  });

  const projectOptions = [
    { label: 'Auto-select (first service desk / accessible project)', value: '' },
    ...(data.targets?.projects ?? []).map((project) => ({
      label: `${project.name} (${project.key})`,
      value: project.key,
    })),
  ];

  const spaceOptions = [
    { label: 'Auto-select (first accessible Confluence space)', value: '' },
    ...(data.targets?.spaces ?? []).map((space) => ({
      label: `${space.name} (${space.key})`,
      value: space.id,
    })),
  ];

  const distinctProjects = [...new Set(allRows.map((row) => row.projectKey).filter(Boolean))];
  const summary = data.summary ?? {};

  return (
    <Stack space="space.250">
      <Box xcss={globalHeaderStyle}>
        <Inline spread="space-between" alignBlock="center">
          <Inline space="space.150" alignBlock="center">
            <Image src={gridproofLogo} alt="gridproof logo" width="40px" height="40px" />
            <Stack space="space.050">
              <Heading size="large">Construction RFI Control Tower</Heading>
              <Text>Verified construction RFI citations, contract clocks, and engineer sign-off.</Text>
            </Stack>
          </Inline>
          <Button appearance="primary" isDisabled={busy} onClick={() => refresh().catch((e) => setError(e.message))}>
            Refresh Log
          </Button>
        </Inline>
      </Box>

      {error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : null}
      {result ? <SectionMessage appearance="success"><Text>{result}</Text></SectionMessage> : null}
      {data?.incompleteNotices?.length ? (
        <SectionMessage appearance="warning" title="Some RFI Log data may be incomplete">
          <Stack space="space.050">
            {data.incompleteNotices.map((notice, index) => (
              <Text key={`${notice}-${index}`}>{notice}</Text>
            ))}
          </Stack>
        </SectionMessage>
      ) : null}

      <Inline space="space.150" grow="fill" shouldWrap>
        <Box xcss={kpiCardStyle}>
          <Stack space="space.025">
            <Text>Open RFIs</Text>
            <Heading size="medium">{Math.max(0, (summary.total ?? 0) - (summary.replied ?? 0))}</Heading>
          </Stack>
        </Box>
        <Box xcss={kpiCardStyle}>
          <Stack space="space.025">
            <Text>Overdue / Due Soon</Text>
            <Heading size="medium">{summary.overdueOrDueSoon ?? summary.overdue ?? 0}</Heading>
          </Stack>
        </Box>
        <Box xcss={kpiCardStyle}>
          <Stack space="space.025">
            <Text>Stale Rulings Flagged</Text>
            <Heading size="medium">{summary.staleRulingsFlagged ?? 0}</Heading>
          </Stack>
        </Box>
        <Box xcss={kpiCardStyle}>
          <Stack space="space.025">
            <Text>Signed-Off Replies</Text>
            <Heading size="medium">{summary.signedOffSummary ?? `${summary.replied ?? 0} / ${summary.total ?? 0}`}</Heading>
          </Stack>
        </Box>
      </Inline>

      <Inline space="space.150">
        <Lozenge appearance="default">Total RFIs: {summary.total ?? 0}</Lozenge>
        <Lozenge appearance="moved">Awaiting Clarification: {summary.awaitingClarification ?? 0}</Lozenge>
        <Lozenge appearance="inprogress">Awaiting Review: {summary.awaitingReview ?? 0}</Lozenge>
        <Lozenge appearance="success">Replied: {summary.replied ?? 0}</Lozenge>
        <Lozenge appearance={summary.overdue > 0 ? 'removed' : 'default'}>
          Overdue: {summary.overdue ?? 0}
        </Lozenge>
      </Inline>

      {summary.inaccessibleCount > 0 ? (
        <Stack space="space.100">
          {summary.permissionDeniedCount > 0 ? (
            <SectionMessage appearance="warning">
              <Text>
                Jira explicitly denied access to {summary.permissionDeniedCount} stored RFI issue(s) (HTTP 403). Their local records are retained.
              </Text>
            </SectionMessage>
          ) : null}
          {summary.notFoundOrHiddenCount > 0 ? (
            <SectionMessage appearance="information">
              <Text>
                Jira returned HTTP 404 for {summary.notFoundOrHiddenCount} stored RFI issue(s). Jira may use 404 for deleted issues or issues hidden by permissions, so gridproof retains their records and does not label them as permission failures.
              </Text>
            </SectionMessage>
          ) : null}
        </Stack>
      ) : null}

      <Tabs id="gridproof-global-tabs">
        <TabList>
          <Tab>RFI Log</Tab>
          <Tab>Spec Hotspots</Tab>
          <Tab>Target Project & Sample</Tab>
        </TabList>

        <TabPanel>
          <Stack space="space.200">
            <Inline space="space.150" alignBlock="end" shouldWrap>
              <Textfield
                label="Search"
                placeholder="Filter by RFI key, summary, or spec..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              <Select
                label="Status"
                value={{ label: statusFilter === 'all' ? 'All statuses' : (STATUS_LABEL[statusFilter] ?? statusFilter), value: statusFilter }}
                options={[
                  { label: 'All statuses', value: 'all' },
                  { label: 'Awaiting Clarification', value: 'awaiting_clarification' },
                  { label: 'Evidence Pending', value: 'evidence_pending' },
                  { label: 'Awaiting Review', value: 'awaiting_review' },
                  { label: 'Publishing Official Reply', value: 'publishing' },
                  { label: 'Analysis Failed', value: 'analysis_failed' },
                  { label: 'Replied', value: 'replied' },
                ]}
                onChange={(option) => setStatusFilter(option?.value ?? 'all')}
              />
              <Select
                label="Discipline"
                value={{ label: disciplineFilter === 'all' ? 'All disciplines' : disciplineFilter, value: disciplineFilter }}
                options={[
                  { label: 'All disciplines', value: 'all' },
                  { label: 'structural', value: 'structural' },
                  { label: 'mechanical', value: 'mechanical' },
                  { label: 'electrical', value: 'electrical' },
                  { label: 'fire-life-safety', value: 'fire-life-safety' },
                  { label: 'unclassified', value: 'unclassified' },
                ]}
                onChange={(option) => setDisciplineFilter(option?.value ?? 'all')}
              />
              <Select
                label="Contract Clock"
                value={{
                  label: {
                    all: 'All clocks',
                    overdue: 'Overdue',
                    due_soon: 'Due Soon',
                    on_track: 'On Track',
                    paused: 'Paused',
                    closed: 'Closed',
                  }[clockFilter] ?? 'All clocks',
                  value: clockFilter,
                }}
                options={[
                  { label: 'All clocks', value: 'all' },
                  { label: 'Overdue', value: 'overdue' },
                  { label: 'Due Soon', value: 'due_soon' },
                  { label: 'On Track', value: 'on_track' },
                  { label: 'Paused', value: 'paused' },
                  { label: 'Closed', value: 'closed' },
                ]}
                onChange={(option) => setClockFilter(option?.value ?? 'all')}
              />
              <Select
                label="Project"
                value={{ label: projectFilter === 'all' ? 'All projects' : projectFilter, value: projectFilter }}
                options={[
                  { label: 'All projects', value: 'all' },
                  ...distinctProjects.map((key) => ({ label: key, value: key })),
                ]}
                onChange={(option) => setProjectFilter(option?.value ?? 'all')}
              />
              <Select
                label="Sort By"
                value={{
                  label: {
                    default: 'Default order',
                    deadline_asc: 'Deadline (soonest first)',
                    key_asc: 'RFI Key (A → Z)',
                    key_desc: 'RFI Key (Z → A)',
                    status: 'Status',
                  }[sortBy] ?? 'Default order',
                  value: sortBy,
                }}
                options={[
                  { label: 'Default order', value: 'default' },
                  { label: 'Deadline (soonest first)', value: 'deadline_asc' },
                  { label: 'RFI Key (A → Z)', value: 'key_asc' },
                  { label: 'RFI Key (Z → A)', value: 'key_desc' },
                  { label: 'Status', value: 'status' },
                ]}
                onChange={(option) => setSortBy(option?.value ?? 'default')}
              />
              {(searchQuery || statusFilter !== 'all' || disciplineFilter !== 'all' || clockFilter !== 'all' || projectFilter !== 'all' || sortBy !== 'default') ? (
                <Button
                  appearance="subtle"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                    setDisciplineFilter('all');
                    setClockFilter('all');
                    setProjectFilter('all');
                    setSortBy('default');
                  }}
                >
                  Clear Filters
                </Button>
              ) : null}
            </Inline>

            {tableRows.length > 0 ? (
              <Stack space="space.150">
                <DynamicTable
                  head={RFI_TABLE_HEAD}
                  rows={tableRows}
                  rowsPerPage={15}
                  defaultPage={1}
                />
              </Stack>
            ) : (
              <EmptyState
                header="No RFIs match the current filters"
                description="Load the sample project or create an RFI issue in Jira (e.g. [RFI-12] ...) to see it tracked here."
              />
            )}
          </Stack>
        </TabPanel>

        <TabPanel>
          {(() => {
            const statusPalette = [
              { key: 'Replied', value: '#22A06B' },
              { key: 'Awaiting Review', value: '#1D7AFC' },
              { key: 'Awaiting Clarification', value: '#E2B203' },
              { key: 'Evidence Pending', value: '#8590A2' },
              { key: 'Failed', value: '#E34935' },
            ];
            const statusCounts = allRows.reduce((acc, row) => {
              const label = STATUS_LABEL[row.analysisStatus] ?? row.analysisStatus ?? 'Unknown';
              acc[label] = (acc[label] ?? 0) + 1;
              return acc;
            }, {});
            const statusChartData = Object.entries(statusCounts).map(([label, count]) => ({
              label,
              count,
            }));

            const disciplineCounts = allRows.reduce((acc, row) => {
              const label = row.discipline ?? 'unclassified';
              acc[label] = (acc[label] ?? 0) + 1;
              return acc;
            }, {});
            const disciplineChartData = Object.entries(disciplineCounts).map(([label, count]) => ({
              label,
              count,
            }));

            const clockCounts = allRows.reduce((acc, row) => {
              let bucket = 'On Track';
              if (row.analysisStatus === 'replied' || row.clockSummary?.status === 'closed') {
                bucket = 'Closed (Published)';
              } else if (row.clockSummary?.overdue) {
                bucket = 'Overdue';
              } else if (row.clockSummary?.status === 'paused_for_clarification' || row.clockSummary?.status === 'paused') {
                bucket = 'Paused (Missing Info)';
              } else if (
                row.clockSummary
                && Number.isInteger(row.clockSummary.responseDays)
                && Number.isInteger(row.clockSummary.elapsedBusinessDays)
                && (row.clockSummary.responseDays - row.clockSummary.elapsedBusinessDays) <= 1
              ) {
                bucket = 'Due Soon';
              }
              acc[bucket] = (acc[bucket] ?? 0) + 1;
              return acc;
            }, {});
            const clockChartData = Object.entries(clockCounts).map(([label, count]) => ({
              label,
              count,
            }));

            const sectionChartData = Object.values(
              (data.specHotspots ?? []).reduce((acc, spot) => {
                const sec = spot.sectionNumber;
                if (!acc[sec]) {
                  acc[sec] = { section: sec, count: 0 };
                }
                acc[sec].count += Number(spot.count ?? 0);
                return acc;
              }, {}),
            );

            return (
              <Stack space="space.200">
                <Text>
                  Visual breakdown of RFI resolution status, trade disciplines, contract clock health, and specification hotspots.
                </Text>

                {allRows.length > 0 ? (
                  <Box xcss={fullWidthBoxStyle}>
                  <Stack space="space.200">
                    <Inline space="space.200" alignBlock="start" grow="fill">
                      <Box xcss={chartCardStyle}>
                        <DonutChart
                          title="RFI Resolution Status"
                          subtitle="Open vs. approved & published"
                          data={statusChartData}
                          labelAccessor="label"
                          valueAccessor="count"
                          colorAccessor="label"
                          colorPalette={statusPalette}
                          showMarkLabels
                          height={320}
                          hideMenu
                        />
                      </Box>
                      <Box xcss={chartCardStyle}>
                        <PieChart
                          title="RFIs by Discipline"
                          subtitle="Distribution across trades"
                          data={disciplineChartData}
                          labelAccessor="label"
                          valueAccessor="count"
                          colorAccessor="label"
                          colorPalette={['#1D7AFC', '#E34935', '#22A06B', '#8270DB', '#E2B203']}
                          showMarkLabels
                          height={320}
                          hideMenu
                        />
                      </Box>
                    </Inline>

                    <Inline space="space.200" alignBlock="start" grow="fill">
                      <Box xcss={chartCardStyle}>
                        {sectionChartData.length > 0 ? (
                          <BarChart
                            title="RFIs by Specification Section"
                            subtitle="Sections generating the most RFIs"
                            data={sectionChartData}
                            xAccessor="section"
                            yAccessor="count"
                            colorPalette={['#1D7AFC', '#008DA6', '#8270DB', '#22A06B']}
                            height={320}
                            hideMenu
                          />
                        ) : (
                          <EmptyState
                            header="No spec citations yet"
                            description="Analyze an RFI against Confluence specs to populate section counts."
                          />
                        )}
                      </Box>
                      <Box xcss={chartCardStyle}>
                        <HorizontalBarChart
                          title="Contract Clock Health"
                          subtitle="SLA status across tracked RFIs"
                          data={clockChartData}
                          xAccessor="label"
                          yAccessor="count"
                          colorAccessor="label"
                          colorPalette={[
                            { key: 'Closed (Published)', value: '#22A06B' },
                            { key: 'On Track', value: '#1D7AFC' },
                            { key: 'Due Soon', value: '#E2B203' },
                            { key: 'Paused (Missing Info)', value: '#8590A2' },
                            { key: 'Overdue', value: '#E34935' },
                          ]}
                          height={320}
                          hideMenu
                        />
                      </Box>
                    </Inline>
                  </Stack>
                  </Box>
                ) : null}

                {hotspotRows.length > 0 ? (
                  <DynamicTable head={HOTSPOT_TABLE_HEAD} rows={hotspotRows} rowsPerPage={10} />
                ) : (
                  <EmptyState
                    header="No spec citations recorded yet"
                    description="Analyze an RFI against a Confluence specification page to populate spec hotspot analytics."
                  />
                )}
              </Stack>
            );
          })()}
        </TabPanel>

        <TabPanel>
          {(() => {
            const saved = data.settings ?? {};
            const issueTypePool = [...new Set([
              ...projectIssueTypes,
              ...rfiIssueTypes,
              'rfi',
              'request for information',
            ].filter(Boolean))];
            const issueTypeOptions = issueTypePool.map((name) => ({ label: name, value: name }));
            const selectedIssueTypeOptions = rfiIssueTypes.map((name) => ({ label: name, value: name }));

            const groupPool = [...new Set([
              ...(data.availableGroups ?? []),
              coordinatorGroup,
              reviewerGroup,
            ].filter(Boolean))];
            const groupOptions = groupPool.map((name) => ({ label: name, value: name }));

            const isDirty = (
              (targetProjectKey || '') !== (saved.targetProjectKey ?? '')
              || (targetSpaceId || '') !== (saved.targetSpaceId ?? '')
              || JSON.stringify(rfiIssueTypes) !== JSON.stringify(saved.rfiIssueTypes ?? ['rfi', 'request for information'])
              || replyMode !== (saved.replyMode ?? 'auto')
              || String(responseDays) !== String(saved.responseDays ?? 5)
              || JSON.stringify(holidays) !== JSON.stringify(saved.holidays ?? [])
              || llmEnabled !== (saved.llmEnabled === true)
              || syncNativeJiraFields !== (saved.syncNativeJiraFields === true)
              || approvalStatuses !== (saved.approvedStatusNames ?? ['Approved', 'Done']).join(', ')
              || coordinatorGroup.trim() !== (saved.coordinatorGroup ?? '')
              || reviewerGroup.trim() !== (saved.reviewerGroup ?? '')
            );

            const handleProjectChange = async (option) => {
              const nextKey = option?.value ?? '';
              setTargetProjectKey(nextKey);
              if (nextKey) {
                try {
                  const res = await invoke('getProjectIssueTypes', { projectKey: nextKey });
                  setProjectIssueTypes(Array.isArray(res?.issueTypes) ? res.issueTypes : []);
                } catch {
                  setProjectIssueTypes([]);
                }
              } else {
                setProjectIssueTypes([]);
              }
            };

            const handleAddHoliday = (value) => {
              if (!value) {
                return;
              }
              const normalized = String(value).slice(0, 10);
              if (/^\d{4}-\d{2}-\d{2}$/.test(normalized) && !holidays.includes(normalized)) {
                setHolidays((prev) => [...prev, normalized].sort());
              }
              setHolidayPickerValue('');
            };

            return (
              <Stack space="space.200">
                {data.isAdmin === false ? (
                  <SectionMessage appearance="warning">
                    <Text>Read-only view: Jira administrator permission is required to save settings, index specs, or load/remove sample data.</Text>
                  </SectionMessage>
                ) : null}

                <Inline space="space.250" alignBlock="start" grow="fill" shouldWrap>
                  <Box xcss={settingsFormColumnStyle}>
                  <Stack space="space.200">
                    <Box xcss={settingsCardStyle}>
                      <Stack space="space.150">
                        <Heading size="medium">Connected Sources</Heading>
                        <Stack space="space.050">
                          <Label labelFor="target-jira-project">Target Jira Project</Label>
                          <Select
                            id="target-jira-project"
                            isSearchable
                            value={projectOptions.find((option) => option.value === targetProjectKey) ?? projectOptions[0]}
                            options={projectOptions}
                            onChange={handleProjectChange}
                          />
                        </Stack>
                        <Stack space="space.050">
                          <Label labelFor="rfi-issue-types">RFI Issue Types</Label>
                          <Select
                            id="rfi-issue-types"
                            isMulti
                            isSearchable
                            placeholder="Select Jira issue types treated as RFIs..."
                            value={selectedIssueTypeOptions}
                            options={issueTypeOptions}
                            onChange={(selected) => setRfiIssueTypes(
                              Array.isArray(selected) ? selected.map((opt) => opt.value).filter(Boolean) : [],
                            )}
                          />
                          <Text>Populated from the selected Jira project; matching issue types trigger automatic RFI analysis.</Text>
                        </Stack>
                        <Stack space="space.050">
                          <Label labelFor="target-spec-space">Target Confluence Spec Space</Label>
                          <Select
                            id="target-spec-space"
                            isSearchable
                            value={spaceOptions.find((option) => option.value === targetSpaceId) ?? spaceOptions[0]}
                            options={spaceOptions}
                            onChange={(option) => setTargetSpaceId(option?.value ?? '')}
                          />
                        </Stack>
                      </Stack>
                    </Box>

                    <Box xcss={settingsCardStyle}>
                      <Stack space="space.150">
                        <Heading size="medium">Contract Clock & Replies</Heading>
                        <Stack space="space.050">
                          <Label labelFor="official-reply-mode">Official Reply Mode</Label>
                          <Select
                            id="official-reply-mode"
                            value={{ label: replyMode, value: replyMode }}
                            options={[
                              { label: 'auto (JSM public comment or Jira comment)', value: 'auto' },
                              { label: 'jsm_public', value: 'jsm_public' },
                              { label: 'jira_comment', value: 'jira_comment' },
                            ]}
                            onChange={(option) => setReplyMode(option?.value ?? 'auto')}
                          />
                          <Text>{REPLY_MODE_DESCRIPTIONS[replyMode] ?? REPLY_MODE_DESCRIPTIONS.auto}</Text>
                        </Stack>
                        <Stack space="space.050">
                          <Label labelFor="contract-response-days">Default Response Window</Label>
                          <Inline space="space.100" alignBlock="center">
                            <Box xcss={compactNumberBoxStyle}>
                              <Textfield
                                id="contract-response-days"
                                type="number"
                                value={responseDays}
                                onChange={(event) => setResponseDays(event.target.value)}
                              />
                            </Box>
                            <Text>business days</Text>
                          </Inline>
                        </Stack>
                        <Stack space="space.050">
                          <Label labelFor="contract-holidays">Contract Holidays</Label>
                          <DatePicker
                            id="contract-holidays"
                            placeholder="Pick a holiday date to add"
                            dateFormat="YYYY-MM-DD"
                            value={holidayPickerValue || undefined}
                            onChange={handleAddHoliday}
                          />
                          {holidays.length > 0 ? (
                            <TagGroup>
                              {holidays.map((date) => (
                                <Tag
                                  key={date}
                                  text={date}
                                  isRemovable
                                  removeButtonLabel={`Remove ${date}`}
                                  onAfterRemoveAction={() => setHolidays((prev) => prev.filter((item) => item !== date))}
                                />
                              ))}
                            </TagGroup>
                          ) : (
                            <Text>No non-working holidays configured; weekends are excluded automatically.</Text>
                          )}
                        </Stack>
                      </Stack>
                    </Box>

                    <Box xcss={settingsCardStyle}>
                      <Stack space="space.150">
                        <Heading size="medium">Automation & AI</Heading>
                        <Label labelFor="approved-states">Approved change order statuses</Label>
                        <Textfield id="approved-states" value={approvalStatuses} onChange={e => setApprovalStatuses(e.target.value)} />
                        <Text>Enter comma-separated Jira status names that mean approval. Sample setup uses the first available match. It may first move sample issues through In Progress, In Review or Pending.</Text>
                        <Stack space="space.025">
                          <Inline spread="space-between" alignBlock="center">
                            <Label labelFor="forge-llm-mode">Forge LLM Drafting (Claude)</Label>
                            <Toggle
                              id="forge-llm-mode"
                              isChecked={llmEnabled}
                              onChange={(event) => setLlmEnabled(Boolean(event?.target?.checked))}
                            />
                          </Inline>
                          <Text>Daily cap {saved.llmDailyCap ?? 50} calls. Falls back automatically to deterministic cited drafting when disabled or capped.</Text>
                        </Stack>
                        <Stack space="space.025">
                          <Inline spread="space-between" alignBlock="center">
                            <Label labelFor="sync-native-fields">Native Jira Due Date & Priority Sync</Label>
                            <Toggle
                              id="sync-native-fields"
                              isChecked={syncNativeJiraFields}
                              onChange={(event) => setSyncNativeJiraFields(Boolean(event?.target?.checked))}
                            />
                          </Inline>
                          <Text>Opt-in. Syncs SLA deadline to Jira Due date and urgency to Priority; off keeps native Jira fields untouched.</Text>
                        </Stack>
                      </Stack>
                    </Box>

                    <Box xcss={settingsCardStyle}>
                      <Stack space="space.150">
                        <Inline spread="space-between" alignBlock="center">
                          <Heading size="medium">Permissions (Optional)</Heading>
                          <Button appearance="subtle" onClick={() => setShowPermissions((prev) => !prev)}>
                            {showPermissions ? 'Hide' : 'Configure'}
                          </Button>
                        </Inline>
                        {!showPermissions ? (
                          <Text>
                            {coordinatorGroup || reviewerGroup
                              ? `Restricted: Coordinator="${coordinatorGroup || 'any'}", Reviewer="${reviewerGroup || 'open'}"`
                              : 'Open reviewer mode active (using Jira Assign permissions). Click Configure to restrict by Jira group.'}
                          </Text>
                        ) : (
                          <Stack space="space.150">
                            <Stack space="space.050">
                              <Label labelFor="coordinator-group">Coordinator Group</Label>
                              <Select
                                id="coordinator-group"
                                isSearchable
                                isClearable
                                placeholder="Select a Jira group..."
                                value={coordinatorGroup ? { label: coordinatorGroup, value: coordinatorGroup } : null}
                                options={groupOptions}
                                onChange={(option) => setCoordinatorGroup(option?.value ?? '')}
                              />
                              <Text>Leave blank to allow any user with Jira Assign permission to assign reviewers.</Text>
                            </Stack>
                            <Stack space="space.050">
                              <Label labelFor="reviewer-group">Reviewer Group</Label>
                              <Select
                                id="reviewer-group"
                                isSearchable
                                isClearable
                                placeholder="Select a Jira group..."
                                value={reviewerGroup ? { label: reviewerGroup, value: reviewerGroup } : null}
                                options={groupOptions}
                                onChange={(option) => setReviewerGroup(option?.value ?? '')}
                              />
                              <Text>Leave blank for open reviewer mode (any assigned user can approve and publish).</Text>
                            </Stack>
                          </Stack>
                        )}
                      </Stack>
                    </Box>

                    {data.isAdmin !== false ? (
                      <Box xcss={isDirty ? saveBarStyle : settingsCardStyle}>
                        <Inline spread="space-between" alignBlock="center">
                          <Text>{isDirty ? 'You have unsaved configuration changes.' : 'Configuration is up to date.'}</Text>
                          <Button appearance="primary" isDisabled={busy} onClick={handleSaveSettings}>
                            {busy ? 'Saving...' : 'Save Configuration'}
                          </Button>
                        </Inline>
                      </Box>
                    ) : null}
                  </Stack>
                  </Box>

                  <Box xcss={settingsSideColumnStyle}>
                  <Stack space="space.200">
                    <Box xcss={settingsCardStyle}>
                      <Stack space="space.150">
                        <Inline spread="space-between" alignBlock="center" shouldWrap>
                          <Heading size="medium">Site Health Check</Heading>
                          <Inline space="space.100" shouldWrap>
                            <Button isDisabled={busy} onClick={handleHealthCheck}>
                              Run Health Check
                            </Button>
                            {data.isAdmin !== false ? (
                              <Button isDisabled={busy} onClick={handleReindexSpecs}>
                                Re-index Specs
                              </Button>
                            ) : null}
                          </Inline>
                        </Inline>
                        {healthChecks.length > 0 ? (
                          <Stack space="space.075">
                            {healthChecks.map((check) => (
                              <Inline key={check.name} space="space.100" alignBlock="center">
                                <Lozenge appearance={check.ok ? 'success' : 'removed'}>
                                  {check.ok ? 'OK' : 'ISSUE'}
                                </Lozenge>
                                <Text>{check.name}: {check.detail}</Text>
                              </Inline>
                            ))}
                          </Stack>
                        ) : (
                          <Text>Run Health Check to verify Jira project access, Confluence spec indexing, Teamwork Graph, and reply mode.</Text>
                        )}
                      </Stack>
                    </Box>

                    <Box xcss={settingsCardStyle}>
                      <Stack space="space.150">
                        <Heading size="medium">Sample Project Seeder</Heading>
                        <Text>
                          Seeds 10 sample Jira RFIs (with 4 illustrative schematics), Confluence specs, and an approved change order into the selected project/space, indexes specs, and runs a health check. Remove Sample clears all seeded data.
                        </Text>
                        <Text>
                          {data.sampleStatus?.loaded
                            ? `Sample loaded: ${data.sampleStatus.resourceCount} recorded Jira/Confluence resources.`
                            + (data.sampleStatus.orphanedRfiRecordCount > 0
                              ? ` ${data.sampleStatus.orphanedRfiRecordCount} untracked sample analysis record(s) will also be cleared by Remove Sample.`
                              : '')
                            : 'No sample project is currently loaded.'}
                        </Text>
                        {data.isAdmin !== false ? (
                          <Inline space="space.100" shouldWrap>
                            <Button
                              appearance="primary"
                              isDisabled={busy || data.sampleStatus?.loaded}
                              onClick={() => runSampleAction('loadSampleProject')}
                            >
                              {busy ? 'Working...' : 'Load Sample Project'}
                            </Button>
                            <Button
                              appearance="danger"
                              isDisabled={busy || !data.sampleStatus?.loaded}
                              onClick={() => runSampleAction('removeSampleProject')}
                            >
                              Remove Sample
                            </Button>
                          </Inline>
                        ) : null}
                      </Stack>
                    </Box>
                  </Stack>
                  </Box>
                </Inline>
              </Stack>
            );
          })()}
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
