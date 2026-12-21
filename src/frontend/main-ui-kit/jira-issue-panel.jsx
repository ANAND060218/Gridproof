import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Frame,
  Heading,
  HorizontalBarChart,
  Image,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strike,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  ProgressBar,
  Text,
  TextArea,
  Textfield,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import sampleDrawing from './s204-slab-schematic.svg';
import gridproofLogo from './gridproof-logo.png';

function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  });
}

const headerBoxStyle = xcss({
  backgroundColor: 'color.background.accent.blue.subtlest',
  borderColor: 'color.border.accent.blue',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.150',
});

const reviewCardStyle = xcss({
  backgroundColor: 'color.background.accent.teal.subtlest',
  borderColor: 'color.border.accent.teal',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});

const itemCardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.100',
  padding: 'space.150',
});

const STATUS_APPEARANCE = {
  awaiting_clarification: 'moved',
  evidence_pending: 'default',
  awaiting_review: 'inprogress',
  publishing: 'inprogress',
  approved: 'success',
  replied: 'success',
  analysis_failed: 'removed',
};

const STATUS_LABEL = {
  awaiting_clarification: 'Awaiting Clarification',
  evidence_pending: 'Evidence Pending',
  awaiting_review: 'Awaiting Human Review',
  publishing: 'Publishing Official Reply',
  approved: 'Approved',
  replied: 'Official Reply Published',
  analysis_failed: 'Analysis Failed',
};

const App = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingAction, setPendingAction] = useState(null);
  const busy = pendingAction !== null;
  const [clarification, setClarification] = useState('');
  const [draftEdit, setDraftEdit] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [dismissedPrecedents, setDismissedPrecedents] = useState([]);
  const [verifyPreview, setVerifyPreview] = useState(null);

  const refresh = async () => {
    const nextData = await invoke('getRfiPanelData');
    setData(nextData);
    if (nextData?.record?.analysis?.pendingOfficialReply || nextData?.record?.analysis?.draft) {
      setVerifyPreview(null);
      setOverrideReason('');
      setDraftEdit(
        nextData.record.analysis.pendingOfficialReply ?? nextData.record.analysis.draft,
      );
    }
  };

  useEffect(() => {
    refresh().catch((loadError) => setError(loadError.message));
  }, []);

  useEffect(() => {
    const status = data?.record?.status;
    if (status !== 'analyzing' && status !== 'publishing' && status !== 'evidence_pending') {
      return undefined;
    }
    const timer = setInterval(() => {
      refresh().catch((loadError) => setError(loadError.message));
    }, 4000);
    return () => clearInterval(timer);
  }, [data?.record?.status]);

  const queueAnalysis = async (tagAsRfi = false) => {
    setPendingAction(tagAsRfi ? 'tag' : 'analyze');
    setError('');
    setNotice('');
    try {
      const result = await invoke('enqueueRfiAnalysis', { tagAsRfi });
      await refresh();
      setNotice(
        result.queued
          ? 'Analysis queued. Click Refresh shortly for the updated result.'
          : `Analysis is already ${result.status}.`,
      );
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setPendingAction(null);
    }
  };

  const submitClarification = async () => {
    setPendingAction('clarify');
    setError('');
    setNotice('');
    try {
      const result = await invoke('submitRfiClarification', { clarification });
      setClarification('');
      await refresh();
      setNotice(
        result.queued
          ? 'Clarification saved, contract clock resumed, and evidence analysis queued.'
          : `Clarification saved; analysis is ${result.status}.`,
      );
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleSuggestReviewer = async () => {
    setPendingAction('suggest');
    setError('');
    setNotice('');
    try {
      const result = await invoke('suggestRfiReviewer');
      await refresh();
      setNotice(
        result.suggestedReviewer
          ? `Suggested reviewer: ${result.suggestedReviewer.displayName}.`
          : (result.note ?? 'No reviewer suggestion available.'),
      );
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleAssignReviewer = async () => {
    setPendingAction('assign');
    setError('');
    setNotice('');
    try {
      await invoke('assignRfiReviewer', {});
      await refresh();
      setNotice('Jira issue assigned to the suggested reviewer.');
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleApproveAndPublish = async () => {
    setPendingAction('publish');
    setError('');
    setNotice('');
    try {
      const result = await invoke('approveAndPublishRfi', {
        officialReply: draftEdit,
        ...(overrideReason.trim() ? { overrideReason: overrideReason.trim() } : {}),
      });
      await refresh();
      setNotice(
        `Official reply published to ${result.issueKey}. Contract clock closed and ruling saved as precedent.`,
      );
    } catch (actionError) {
      setError(actionError.message);
      await refresh().catch((loadError) => setError(loadError.message));
    } finally {
      setPendingAction(null);
    }
  };

  const handleVerifyEditNow = async () => {
    setPendingAction('verify');
    setError('');
    try {
      const res = await invoke('verifyDraftPreview', { officialReply: draftEdit });
      setVerifyPreview({ ...res, checkedText: draftEdit });
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setPendingAction(null);
    }
  };

  const handlePublishToConfluence = async () => {
    setPendingAction('log');
    setError('');
    setNotice('');
    try {
      const res = await invoke('publishRulingToConfluence');
      await refresh();
      setNotice(
        res.alreadyLogged
          ? `Ruling already logged to ${res.title}.`
          : `Logged verified ruling to Confluence "${res.title}".`,
      );
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleProceedWithoutClarification = async () => {
    setPendingAction('proceed');
    setError('');
    setNotice('');
    try {
      const result = await invoke('proceedWithoutClarification');
      await refresh();
      setNotice(
        result.queued
          ? 'Proceeding without missing fields; evidence analysis queued.'
          : `Analysis is ${result.status}.`,
      );
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleCitePrecedent = (precedent) => {
    const snippet = `${String(precedent.answer ?? '').trim().replace(/[.!?]+$/, '')} [${precedent.issueKey}].`;
    setDraftEdit((prev) => (prev?.trim() ? `${prev.trim()} ${snippet}` : snippet));
    setVerifyPreview(null);
    setNotice(`Cited ${precedent.issueKey} in draft. Click "Verify Edit Now" to check citations.`);
  };

  const record = data?.record;
  const analysis = record?.analysis;
  const status = record?.status;
  const needsClarification = status === 'awaiting_clarification';
  const awaitingReview = status === 'awaiting_review';
  const publishing = status === 'publishing';
  const isReplied = status === 'replied';
  const clockSummary = data?.clockSummary;
  const clockProgress = clockSummary
    ? Math.min(clockSummary.elapsedBusinessDays / clockSummary.responseDays, 1)
    : 0;
  const clockLabel = !clockSummary
    ? null
    : clockSummary.status === 'closed'
      ? 'Closed'
      : clockSummary.status === 'paused_for_clarification'
        ? 'Paused'
        : clockSummary.overdue
          ? 'Overdue'
          : clockSummary.responseDays - clockSummary.elapsedBusinessDays <= 1
            ? 'Due Soon'
            : 'On Track';
  const clockAppearance = clockLabel === 'Overdue'
    ? 'error'
    : clockLabel === 'Paused'
      ? 'warning'
      : clockLabel === 'Closed'
        ? 'success'
        : 'information';

  return (
    <Stack space="space.200">
      <Box xcss={headerBoxStyle}>
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <Image src={gridproofLogo} alt="gridproof logo" width="28px" height="28px" />
            <Heading size="medium">gridproof — RFI Sign-Off Desk</Heading>
          </Inline>
          {status ? (
            <Lozenge appearance={STATUS_APPEARANCE[status] ?? 'default'}>
              {STATUS_LABEL[status] ?? status}
            </Lozenge>
          ) : null}
        </Inline>
      </Box>

      {!data ? <Spinner size="small" /> : null}
      {error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : null}
      {notice ? <SectionMessage appearance="information"><Text>{notice}</Text></SectionMessage> : null}
      {status === 'analysis_failed' ? (
        <SectionMessage appearance="error" title="Analysis failed">
          <Text>{analysis?.error ?? 'The analysis job failed without a recorded error detail.'} Click Analyze RFI to retry.</Text>
        </SectionMessage>
      ) : null}

      {record ? (
        <Stack space="space.150">
          <Inline space="space.100">
            {analysis?.discipline ? (
              <Lozenge appearance="default">{analysis.discipline}</Lozenge>
            ) : null}
            {analysis?.urgency ? (
              <Lozenge appearance={analysis.urgency === 'high' ? 'removed' : 'default'}>
                urgency: {analysis.urgency}
              </Lozenge>
            ) : null}
            {analysis?.impactFlags?.costImpact ? (
              <Lozenge appearance="moved">Cost Impact</Lozenge>
            ) : null}
            {analysis?.impactFlags?.scheduleImpact ? (
              <Lozenge appearance="moved">Schedule Impact</Lozenge>
            ) : null}
            {analysis?.overrideUsed ? (
              <Lozenge appearance="removed">UNVERIFIED OVERRIDE</Lozenge>
            ) : null}
          </Inline>

          {(() => {
            const rows = analysis?.discrepancy?.rows ?? [];
            const leaders = rows.filter(r => r.governing ?? r.isGoverning);
            const decision = leaders.length === 1 ? leaders[0] : null;
            const steps = [...new Map(rows.map(row => [row.value, row])).values()]
              .map(row => leaders.find(r => r.value === row.value) ?? rows.find(r => r.value === row.value && r.pageId) ?? row)
              .sort((a, b) => Number(a.governing) - Number(b.governing) || Number(!!a.pageId) - Number(!!b.pageId));
            const nextAction = needsClarification
              ? 'Submit Clarification or Proceed'
              : awaitingReview
                ? (data?.canApprove ? 'Verify & Publish Reply' : 'Assign Reviewer')
                : isReplied
                  ? 'Published (Closed)'
                  : 'Refresh';
            return (
              <Box xcss={itemCardStyle}>
                <Stack space="space.100">
                  <Text>{data.issueKey} · {data.issueSummary}</Text>
                  <Heading size="medium">{decision ? decision.value + ' · ' + decision.attribute : rows.length ? 'Engineering review required' : analysis?.governingSource ?? 'Awaiting evidence'}</Heading>
                  {decision ? <Text>{decision.reference}</Text> : null}
                  {analysis?.precedenceReason ? <Text>{analysis.precedenceReason}</Text> : null}
                  {decision ? (
                    <Inline space="space.100" shouldWrap>
                      {steps.map(row => (
                        <Stack key={row.value} space="space.025">
                          <Lozenge appearance={row.governing ? 'success' : 'default'}>
                            {row.value} · {row.governing ? 'Governs' : rows.some(r => r.role === 'previous' && r.value === row.value) ? 'Superseded' : 'Conflicts'}
                          </Lozenge>
                          {row.issueKey ? <Link href={'/browse/' + row.issueKey}>{row.issueKey}</Link>
                            : row.pageId ? <Link href={'/wiki/pages/viewpage.action?pageId=' + row.pageId}>Spec {row.versionOrDate}</Link>
                            : <Text>{row.source}</Text>}
                        </Stack>
                      ))}
                    </Inline>
                  ) : null}
                  {(analysis?.pdfParseSummary?.scannedFiles ?? []).map(name => (
                    <Text key={name}>{name} is image-based. Confirm dimensions manually before sign-off.</Text>
                  ))}
                  {(analysis?.pdfParseSummary?.skippedFiles ?? []).map(name => (
                    <Text key={name}>Manual check required · {name}</Text>
                  ))}
                  {analysis?.evidenceComplete === false ? <Text>Incomplete evidence · manual confirmation required</Text> : null}
                  {analysis?.evidenceNote ? <Text>{analysis.evidenceNote}</Text> : null}
                  <Text>Reviewer · {analysis?.approvedByName ?? data.reviewerName ?? analysis?.assignedReviewer?.displayName ?? 'Unassigned'} | Due · {clockSummary?.deadlineDate ?? 'Pending'} | {nextAction}</Text>
                </Stack>
              </Box>
            );
          })()}

          {clockSummary ? (
            <SectionMessage
              appearance={clockAppearance}
            >
              <Stack space="space.050">
                <Text>
                  Contract Clock: {clockLabel} | Deadline: {clockSummary.deadlineDate}
                </Text>
                <Text>
                  Elapsed business days: {clockSummary.elapsedBusinessDays} of {clockSummary.responseDays}
                  {clockSummary.pausedBusinessDays > 0
                    ? ` | Paused business days: ${clockSummary.pausedBusinessDays}`
                    : ''}
                </Text>
                <ProgressBar
                  ariaLabel={`Contract response window: ${clockSummary.elapsedBusinessDays} of ${clockSummary.responseDays} business days elapsed`}
                  value={clockSummary.status === 'closed' ? 1 : clockProgress}
                  appearance={clockSummary.status === 'closed' ? 'success' : 'default'}
                />
              </Stack>
            </SectionMessage>
          ) : null}

          {needsClarification ? (
            <SectionMessage appearance="warning" title="Clarification Required">
              <Stack space="space.100">
                {analysis?.missingInformation?.length ? (
                  <Text>Missing: {analysis.missingInformation.join(', ')}</Text>
                ) : null}
                {analysis?.clarificationQuestion ? (
                  <Text>{analysis.clarificationQuestion}</Text>
                ) : null}
                <Textfield
                  label="Provide missing location or drawing details"
                  value={clarification}
                  onChange={(event) => setClarification(event.target.value)}
                />
                <ButtonGroup>
                  <Button
                    appearance="primary"
                    isDisabled={busy || !clarification.trim()}
                    onClick={submitClarification}
                  >
                    {pendingAction === 'clarify' ? 'Submitting...' : 'Submit Clarification'}
                  </Button>
                  <Button
                    appearance="subtle"
                    isDisabled={busy}
                    onClick={handleProceedWithoutClarification}
                  >
                    Proceed Without Missing Fields
                  </Button>
                </ButtonGroup>
              </Stack>
            </SectionMessage>
          ) : null}

          {awaitingReview ? (
            <SectionMessage appearance="information" title="Clarification Details">
              <Stack space="space.100">
                {analysis?.clarifications?.length ? (
                  <Text>
                    Submitted: {analysis.clarifications.map((c) => c.text).join(' | ')}
                  </Text>
                ) : null}
                <Textfield
                  label="Add or correct location / drawing clarification (e.g. Level 3 Server Room, Grid B4)"
                  value={clarification}
                  onChange={(event) => setClarification(event.target.value)}
                />
                <Button
                  appearance="subtle"
                  isDisabled={busy || !clarification.trim()}
                  onClick={submitClarification}
                >
                  {pendingAction === 'clarify' ? 'Re-analyzing...' : 'Update Clarification & Re-analyze'}
                </Button>
              </Stack>
            </SectionMessage>
          ) : null}

          <Tabs id="rfi-panel-tabs">
            <TabList>
              <Tab>Sign-Off & Draft</Tab>
              <Tab>Evidence & Chart</Tab>
              <Tab>Context & Routing</Tab>
            </TabList>

            <TabPanel>
              <Stack space="space.150">
                {analysis?.evidenceRows?.length ? (
                  <Text>Review the source versions and links in Evidence &amp; Chart before signing.</Text>
                ) : null}

                {(awaitingReview || publishing) && (analysis?.draft || analysis?.pendingOfficialReply) ? (
                  <Box xcss={reviewCardStyle}>
                    <Stack space="space.100">
                      <Inline spread="space-between">
                        <Heading size="small">Human Review & Official Reply</Heading>
                        {analysis?.draftMode ? (
                          <Lozenge appearance={analysis.draftMode === 'llm-cited' ? 'success' : 'default'}>
                            {analysis.draftMode === 'llm-cited'
                              ? `Forge LLM draft (${analysis.tokensUsed ?? 0} tok)`
                              : analysis.draftMode === 'cached'
                                ? 'Cached draft'
                                : 'Extractive draft'}
                          </Lozenge>
                        ) : null}
                      </Inline>
                      <Text>Check the cited instructions and location. Publishing runs verification again.</Text>
                      <Text>Verification Scope: numeric measurements, fire ratings, standard codes & spec sections.</Text>
                      {data?.unrestrictedApprovalMode ? (
                        <SectionMessage appearance="warning" title="Open Reviewer Mode">
                          <Text>No coordinatorGroup or reviewerGroup is configured in Settings; any user with Jira Assign permission can self-assign and approve.</Text>
                        </SectionMessage>
                      ) : null}
                      <TextArea
                        label={publishing ? 'Saved official reply (resume publishing)' : 'Draft for human review'}
                        value={draftEdit}
                        isDisabled={publishing || busy}
                        onChange={(event) => {
                          setDraftEdit(event.target.value);
                          setVerifyPreview(null);
                        }}
                        minimumRows={4}
                      />
                      {verifyPreview && verifyPreview.checkedText === draftEdit ? (
                        <SectionMessage appearance={verifyPreview.verified ? 'success' : 'error'}>
                          <Stack space="space.050">
                            <Text>{verifyPreview.summary}</Text>
                            {verifyPreview.measurements?.length ? <Text>Measurements checked · {verifyPreview.measurements.join(', ')}</Text> : null}
                          </Stack>
                        </SectionMessage>
                      ) : null}
                      {!publishing && (verifyPreview?.verified === false || !analysis?.evidenceComplete || draftEdit.trim() !== analysis?.draft?.trim()) ? (
                        <Textfield
                          label="Human override reason (minimum 10 characters if verification fails)"
                          value={overrideReason}
                          onChange={(event) => setOverrideReason(event.target.value)}
                          placeholder="Explain why an edited measurement differs from cited text..."
                        />
                      ) : null}
                      <ButtonGroup>
                        {!publishing ? (
                          <Button isDisabled={busy || !draftEdit.trim()} onClick={handleVerifyEditNow}>
                            {pendingAction === 'verify' ? 'Verifying...' : 'Verify Edit Now'}
                          </Button>
                        ) : null}
                        <Button
                          appearance="primary"
                          isDisabled={busy || !draftEdit.trim() || data?.canApprove !== true}
                          onClick={handleApproveAndPublish}
                        >
                          {pendingAction === 'publish' ? 'Publishing...' : publishing ? 'Resume Publish' : 'Approve & Publish Official Reply'}
                        </Button>
                      </ButtonGroup>
                      {data?.canApprove !== true ? (
                        <Text>Only the assigned reviewer can publish this official reply.</Text>
                      ) : null}
                    </Stack>
                  </Box>
                ) : null}

                {isReplied && analysis?.officialReply ? (
                  <SectionMessage appearance="success" title="Published Official Reply">
                    <Stack space="space.100">
                      <Text>{analysis.officialReply}</Text>
                      {analysis.approvedAt ? (
                        <Text>Approved and published on {formatTimestamp(analysis.approvedAt)}</Text>
                      ) : null}
                      <Inline space="space.100" alignBlock="center">
                        {analysis.decisionLogPageUrl ? (
                          <Link href={analysis.decisionLogPageUrl}>
                            View in Confluence Decision Register
                          </Link>
                        ) : (
                          <Button isDisabled={busy} onClick={handlePublishToConfluence}>
                            {pendingAction === 'log' ? 'Logging...' : 'Log Ruling to Confluence'}
                          </Button>
                        )}
                      </Inline>
                      <Frame resource="rfi-report-frame" />
                    </Stack>
                  </SectionMessage>
                ) : null}
              </Stack>
            </TabPanel>

            <TabPanel>
              <Stack space="space.150">
                {analysis?.note ? (
                  <SectionMessage appearance="information">
                    <Text>{analysis.note}</Text>
                  </SectionMessage>
                ) : null}
                {analysis?.incompleteNotices?.length ? (
                  <SectionMessage appearance="warning" title="Some analysis may be incomplete">
                    <Stack space="space.050">
                      {analysis.incompleteNotices.map((notice, index) => (
                        <Text key={`${notice}-${index}`}>{notice}</Text>
                      ))}
                    </Stack>
                  </SectionMessage>
                ) : null}
                {analysis?.evidenceNote ? (
                  <SectionMessage appearance="information">
                    <Text>{analysis.evidenceNote}</Text>
                  </SectionMessage>
                ) : null}
                {data.drawingPreview ? (
                  <SectionMessage appearance="information" title="Illustrative Section Schematic (Sample Scenario)">
                    <Stack space="space.050">
                      <Image
                        src={sampleDrawing}
                        alt="Illustrative Section Schematic (Sample Scenario)"
                        width="100%"
                      />
                      <Text>{data.drawingPreview.filename} — Illustrative Section Schematic (Sample Scenario).</Text>
                    </Stack>
                  </SectionMessage>
                ) : null}

                {data.imageAttachments?.length ? (
                  <SectionMessage appearance="information" title="Attached RFI Drawings & Photos">
                    <Stack space="space.100">
                      {data.imageAttachments.map((att) => (
                        <Stack key={att.id ?? att.filename} space="space.050">
                          {att.dataUrl ? (
                            <Image src={att.dataUrl} alt={att.filename} width="100%" />
                          ) : null}
                          <Text>{att.note ?? att.filename}</Text>
                        </Stack>
                      ))}
                    </Stack>
                  </SectionMessage>
                ) : null}

                {(analysis?.unverifiedDrawings?.length || analysis?.pdfParseSummary) ? (
                  <SectionMessage appearance="warning" title="Verification Scope">
                    <Stack space="space.050">
                      {(analysis?.pdfParseSummary?.parsedFiles ?? []).length > 0 ? (
                        <Text>
                          Parsed vector PDF text from: {analysis.pdfParseSummary.parsedFiles.join(', ')}. Non-text CAD/raster drawings are not parsed.
                        </Text>
                      ) : null}
                      {(analysis?.pdfParseSummary?.scannedFiles ?? []).length > 0 ? (
                        <Text>
                          Attached PDF(s) {analysis.pdfParseSummary.scannedFiles.join(', ')} contain no extractable text (scanned/raster); verify manually.
                        </Text>
                      ) : null}
                      {(analysis?.unverifiedDrawings ?? []).map((item) => (
                        <Text key={item.drawing}>{item.note}</Text>
                      ))}
                    </Stack>
                  </SectionMessage>
                ) : null}

                {analysis?.evidenceRows?.length ? (
                  <SectionMessage appearance="information" title="Evidence Stack">
                    <Stack space="space.100">
                      <DynamicTable
                        head={{
                          cells: [
                            { key: 'type', content: 'Type' },
                            { key: 'ref', content: 'Reference' },
                            { key: 'ver', content: 'Version' },
                            { key: 'val', content: 'Extracted Value' },
                            { key: 'status', content: 'Authority' },
                          ],
                        }}
                        rows={analysis.evidenceRows.map((row, idx) => ({
                          key: row.marker + '-' + idx,
                          cells: [
                            { key: 'type', content: <Text>{row.type}</Text> },
                            {
                              key: 'ref',
                              content: row.restricted ? (
                                <Text>restricted source</Text>
                              ) : row.href ? (
                                <Link href={row.href}>
                                  {row.isOverridden ? <Strike>{row.reference}</Strike> : row.reference}
                                </Link>
                              ) : (
                                <Text>{row.isOverridden ? <Strike>{row.reference}</Strike> : row.reference}</Text>
                              ),
                            },
                            { key: 'ver', content: <Text>{row.versionOrDate}</Text> },
                            {
                              key: 'val',
                              content: <Text>{row.isOverridden ? <Strike>{row.extractedValue}</Strike> : row.extractedValue}</Text>,
                            },
                            {
                              key: 'status',
                              content: row.restricted ? (
                                <Lozenge appearance="removed">Restricted Source</Lozenge>
                              ) : row.isGoverning ? (
                                <Lozenge appearance="success">Governing</Lozenge>
                              ) : (
                                <Lozenge appearance="default">{row.isOverridden ? 'Superseded' : 'Review'}</Lozenge>
                              ),
                            },
                          ],
                        }))}
                      />
                      {analysis.precedenceReason ? <Text>{analysis.precedenceReason}</Text> : null}
                    </Stack>
                  </SectionMessage>
                ) : analysis?.governingSource ? (
                  <SectionMessage appearance="information" title="Governing Authority & Citations">
                    <Stack space="space.050">
                      <Text>Governing: {analysis.governingSource}</Text>
                      {analysis.precedenceReason ? <Text>{analysis.precedenceReason}</Text> : null}
                      {analysis.overriddenSources?.length ? (
                        <Text>Superseded: {analysis.overriddenSources.join(', ')}</Text>
                      ) : null}
                      {analysis.verifiedCitations?.map((citation) => (
                        <Text key={citation.marker}>
                          [{citation.marker}] {citation.title} ({citation.sourceType === 'jira'
                            ? `Jira ${citation.issueKey}`
                            : `Confluence v${citation.versionNumber}`})
                        </Text>
                      ))}
                    </Stack>
                  </SectionMessage>
                ) : null}

                {analysis?.discrepancy?.hasEquivalence && analysis.discrepancy.summary ? (
                  <SectionMessage appearance="information" title="Unit Equivalence">
                    <Text>{analysis.discrepancy.summary}</Text>
                  </SectionMessage>
                ) : null}

                {analysis?.discrepancy?.hasDiscrepancy && analysis.discrepancy.rows?.length ? (
                  <SectionMessage appearance="warning" title="Detected Value Discrepancy">
                    <Stack space="space.100">
                      <DynamicTable
                        head={{
                          cells: [
                            { key: 'source', content: 'Source' },
                            { key: 'value', content: 'Value' },
                            { key: 'ver', content: 'Version/Ref' },
                            { key: 'gov', content: 'Governing?' },
                          ],
                        }}
                        rows={analysis.discrepancy.rows.map((row, idx) => ({
                          key: `${row.reference}-${idx}`,
                          cells: [
                            { key: 'source', content: <Text>{row.reference}</Text> },
                            {
                              key: 'value',
                              content: <Text>{row.convertedValue ? `${row.value} (${row.convertedValue})` : row.value}</Text>,
                            },
                            { key: 'ver', content: <Text>{row.versionOrDate}</Text> },
                            {
                              key: 'gov',
                              content: row.governing
                                ? <Lozenge appearance="success">Governing</Lozenge>
                                : <Text>{row.role === 'previous' ? 'Superseded' : row.role === 'corroborating' ? 'Matches' : 'Conflicts'}</Text>,
                            },
                          ],
                        }))}
                      />
                      <HorizontalBarChart
                        title="Extracted Values to Scale"
                        data={analysis.discrepancy.rows.map((row) => ({
                          label: `${row.reference} (${row.value})`,
                          value: row.normalized,
                          role: row.governing ? 'Governing' : row.role === 'previous' ? 'Superseded' : row.role === 'corroborating' ? 'Matches' : 'Conflicting',
                        }))}
                        xAccessor="label"
                        yAccessor="value"
                        colorAccessor="role"
                        height={220}
                        hideMenu
                      />
                      {analysis.discrepancy.summary ? <Text>{analysis.discrepancy.summary}</Text> : null}
                    </Stack>
                  </SectionMessage>
                ) : null}
              </Stack>
            </TabPanel>

            <TabPanel>
              <Stack space="space.150">
                <SectionMessage appearance="information" title="Provenance & Decision Chain">
                  <Stack space="space.075">
                    <Inline space="space.050" alignBlock="center" shouldWrap>
                      <Lozenge appearance="inprogress">{data.issueKey}</Lozenge>
                      <Text>→</Text>
                      <Lozenge appearance={analysis?.governingSource ? 'success' : 'default'}>
                        {analysis?.governingSource ? `${analysis.governingSource} (Confluence/Jira)` : 'Evidence Pending'}
                      </Lozenge>
                      <Text>→</Text>
                      <Lozenge appearance="default">
                        {analysis?.assignedReviewer?.displayName
                          ? `Reviewer: ${analysis.assignedReviewer.displayName}`
                          : analysis?.suggestedReviewer?.displayName
                            ? `Suggested: ${analysis.suggestedReviewer.displayName}`
                            : 'Unassigned'}
                      </Lozenge>
                      {analysis?.matchedPrecedents?.length ? (
                        <>
                          <Text>→</Text>
                          <Lozenge appearance="new">
                            {analysis.matchedPrecedents.length} Prior Ruling(s) (SQL)
                          </Lozenge>
                        </>
                      ) : null}
                    </Inline>
                  </Stack>
                </SectionMessage>

                {data?.relatedWork && (data.relatedWork.relatedIssues?.length || data.relatedWork.relatedPages?.length || data.relatedWork.contributors?.length || data.relatedWork.twgActiveWork?.length) ? (
                  <SectionMessage appearance="information" title="Contributor Active Work (Teamwork Graph) & Links">
                    <Stack space="space.100">
                      <Text>{data.relatedWork.note}</Text>
                      {data.relatedWork.contributors?.length ? (
                        <Inline space="space.050" shouldWrap>
                          {data.relatedWork.contributors.map((person) => (
                            <Lozenge key={`${person.accountId}-${person.role}`} appearance="default">
                              {person.role}: {person.displayName}
                            </Lozenge>
                          ))}
                        </Inline>
                      ) : null}
                      {(data.relatedWork.twgActiveWork?.length || data.relatedWork.relatedIssues?.length) ? (
                        <DynamicTable
                          head={{
                            cells: [
                              { key: 'src', content: 'Graph Edge' },
                              { key: 'item', content: 'Connected Work' },
                              { key: 'status', content: 'Status' },
                            ],
                          }}
                          rows={[
                            ...(data.relatedWork.twgActiveWork ?? []).map((item) => ({
                              key: `twg-${item.key}`,
                              cells: [
                                { key: 'src', content: <Lozenge appearance="inprogress">Teamwork Graph</Lozenge> },
                                {
                                  key: 'item',
                                  content: (
                                    <Text>
                                      <Link href={`/browse/${item.key}`}>{item.key}</Link> — {item.summary}
                                    </Text>
                                  ),
                                },
                                {
                                  key: 'status',
                                  content: (
                                    <Lozenge appearance={/^(done|closed|resolved|approved)$/i.test(item.status) ? 'success' : 'moved'}>
                                      {item.status}
                                    </Lozenge>
                                  ),
                                },
                              ],
                            })),
                            ...(data.relatedWork.relatedIssues ?? []).map((item) => ({
                              key: `jira-${item.key}`,
                              cells: [
                                { key: 'src', content: <Lozenge appearance="default">Jira Link</Lozenge> },
                                {
                                  key: 'item',
                                  content: (
                                    <Text>
                                      <Link href={`/browse/${item.key}`}>{item.key}</Link> — {item.summary}
                                    </Text>
                                  ),
                                },
                                {
                                  key: 'status',
                                  content: (
                                    <Lozenge appearance={/^(done|closed|resolved|approved)$/i.test(item.status) ? 'success' : 'default'}>
                                      {item.status}
                                    </Lozenge>
                                  ),
                                },
                              ],
                            })),
                          ]}
                        />
                      ) : null}
                      {(data.relatedWork.relatedPages ?? []).map((page) => (
                        <Text key={page.url}>
                          [Jira Remote Link] <Link href={page.url}>{page.title}</Link>
                        </Text>
                      ))}
                    </Stack>
                  </SectionMessage>
                ) : null}

                {analysis?.suggestedReviewer ? (
                  <SectionMessage appearance="information" title="Suggested Reviewer">
                    <Stack space="space.100">
                      <Text>
                        Reviewer: {analysis.suggestedReviewer.displayName} (
                        {analysis.suggestedReviewer.source === 'teamwork-graph'
                          ? 'Teamwork Graph'
                          : 'Jira history (graph returned no data)'}
                        )
                      </Text>
                      {analysis.suggestedReviewer.reasons?.map((reason, index) => (
                        <Text key={index}>• {reason}</Text>
                      ))}
                      {!isReplied && !publishing ? (
                        <ButtonGroup>
                          <Button isDisabled={busy} onClick={handleAssignReviewer}>
                            {analysis.assignedReviewer?.accountId === analysis.suggestedReviewer.accountId
                              ? 'Assigned to Reviewer'
                              : 'Assign Reviewer'}
                          </Button>
                          <Button appearance="subtle" isDisabled={busy} onClick={handleSuggestReviewer}>
                            Re-check Routing
                          </Button>
                        </ButtonGroup>
                      ) : null}
                    </Stack>
                  </SectionMessage>
                ) : awaitingReview ? (
                  <Button isDisabled={busy} onClick={handleSuggestReviewer}>
                    {pendingAction === 'suggest' ? 'Routing...' : 'Suggest Reviewer'}
                  </Button>
                ) : null}

                {analysis?.matchedPrecedents?.filter((p) => !dismissedPrecedents.includes(p.issueKey)).length ? (
                  <SectionMessage appearance="discovery" title="Similar Approved Rulings (Review Before Reusing)">
                    <Stack space="space.100">
                      {analysis.matchedPrecedents
                        .filter((p) => !dismissedPrecedents.includes(p.issueKey))
                        .map((precedent) => (
                          <Box key={precedent.issueKey} xcss={itemCardStyle}>
                            <Stack space="space.075">
                              <Inline spread="space-between" alignBlock="center">
                                <Link href={`/browse/${precedent.issueKey}`}>{precedent.issueKey}</Link>
                                <Lozenge appearance={precedent.stale ? 'moved' : 'success'}>
                                  {precedent.stale ? 'Stale — Spec Updated' : 'Fresh Precedent'}
                                </Lozenge>
                              </Inline>
                              <Text>{precedent.answer}</Text>
                              <Text>
                                Approved by {precedent.approvedBy ?? 'Reviewer'} • {formatTimestamp(precedent.approvedAt)}
                              </Text>
                              <Text>{precedent.reviewNote}</Text>
                              <ButtonGroup>
                                {!precedent.stale && awaitingReview ? (
                                  <Button
                                    isDisabled={busy}
                                    onClick={() => handleCitePrecedent(precedent)}
                                  >
                                    Cite Precedent in Draft
                                  </Button>
                                ) : null}
                                <Button
                                  appearance="subtle"
                                  onClick={() => setDismissedPrecedents((prev) => [...prev, precedent.issueKey])}
                                >
                                  Dismiss
                                </Button>
                              </ButtonGroup>
                            </Stack>
                          </Box>
                        ))}
                    </Stack>
                  </SectionMessage>
                ) : null}

                {data?.clockEvents?.length ? (
                  <SectionMessage appearance="information" title="Contract Clock Timeline">
                    <Stack space="space.050">
                      {data.clockEvents.map((ev, idx) => (
                        <Text key={`${ev.type}-${idx}`}>
                          • {ev.type} at {ev.at}{ev.details?.reason ? ` (${ev.details.reason})` : ''}
                        </Text>
                      ))}
                    </Stack>
                  </SectionMessage>
                ) : null}
              </Stack>
            </TabPanel>
          </Tabs>
        </Stack>
      ) : data ? (
        <Text>{data.note ?? 'Not yet analyzed — run Analyze RFI.'}</Text>
      ) : null}

      {data && data.matchesRfiRules === false && !isReplied && !publishing ? (
        <SectionMessage appearance="warning" title="Not tagged as an RFI">
          <Stack space="space.050">
            <Text>This issue does not match your RFI issue type, label, or summary rules — results may be limited.</Text>
            {!record ? (
              <ButtonGroup>
                <Button appearance="primary" isDisabled={busy} onClick={() => queueAnalysis(true)}>
                  {pendingAction === 'tag' ? 'Working...' : 'Tag as RFI & Analyze'}
                </Button>
                <Button isDisabled={busy} onClick={() => queueAnalysis(false)}>
                  Analyze Anyway
                </Button>
              </ButtonGroup>
            ) : null}
          </Stack>
        </SectionMessage>
      ) : null}

      <ButtonGroup>
        {!isReplied && !publishing && (record || data?.matchesRfiRules !== false) ? (
          <Button appearance={record ? 'default' : 'primary'} isDisabled={busy || !data} onClick={() => queueAnalysis(false)}>
            {pendingAction === 'analyze' ? 'Working...' : data?.matchesRfiRules === false ? 'Analyze Anyway' : 'Analyze RFI'}
          </Button>
        ) : null}
        <Button
          isDisabled={busy || !data}
          onClick={() => {
            setNotice('');
            refresh().catch((loadError) => setError(loadError.message));
          }}
        >
          Refresh
        </Button>
      </ButtonGroup>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
