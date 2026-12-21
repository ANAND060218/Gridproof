import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  Image,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import gridproofLogo from './gridproof-logo.png';

function ConfluenceBylineApp() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = () => invoke('getConfluenceSpecBylineData')
    .then(setData)
    .catch((err) => setError(err.message));

  useEffect(() => {
    loadData();
  }, []);

  const handleRecheck = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await invoke('recheckAffectedRfis');
      setNotice(
        res.queuedCount > 0
          ? `Queued re-analysis for ${res.queuedCount} RFI(s): ${res.queuedKeys.join(', ')}.`
          : `No RFIs were re-queued (${res.skippedCount ?? 0} already published or locked).`,
      );
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <SectionMessage appearance="error" title="gridproof Spec Check">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!data) {
    return <Spinner size="medium" />;
  }

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Image src={gridproofLogo} alt="gridproof logo" width="24px" height="24px" />
        <Heading size="small">gridproof — Specification Citations</Heading>
      </Inline>
      {notice ? (
        <SectionMessage appearance="success">
          <Text>{notice}</Text>
        </SectionMessage>
      ) : null}
      <Inline space="space.100">
        <Lozenge appearance="inprogress">
          {data.citationCount} RFI(s) cite this page
        </Lozenge>
        <Lozenge appearance={data.staleRulingCount > 0 ? 'moved' : 'success'}>
          {data.rulingCount} ruling(s) ({data.staleRulingCount} affected by newer version)
        </Lozenge>
        {data.currentVersion ? (
          <Lozenge appearance="default">v{data.currentVersion}</Lozenge>
        ) : null}
      </Inline>

      {data.staleRulingCount > 0 ? (
        <SectionMessage appearance="warning" title="Rulings may need re-review">
          <Text>
            {data.staleRulingCount} approved RFI ruling(s) cite an older version of this specification page.
          </Text>
        </SectionMessage>
      ) : null}

      {(data.impacts ?? []).map((impact, i) => (
        <Stack key={impact.issueKey + '-' + i} space="space.025">
          <Link href={'/browse/' + impact.issueKey}>{impact.issueKey} · v{impact.version} → v{data.currentVersion}</Link>
          <Text>{impact.reason}</Text>
        </Stack>
      ))}
      <Text>Checks up to 100 stored citation records and 50 approved rulings. Confirm changes with the reviewer.</Text>
      {data.restrictedRfiCount > 0 ? (
        <SectionMessage appearance="information" title="Restricted Jira RFIs hidden">
          <Text>
            {data.restrictedRfiCount} additional citing RFI(s) are in Jira projects you do not have permission to view{data.accessCheckIncomplete ? ' (access check incomplete)' : ''}.
          </Text>
        </SectionMessage>
      ) : null}

      {data.citingRfiKeys?.length > 0 ? (
        <Stack space="space.100">
          <Text>Cited by Jira RFIs:</Text>
          {data.citingRfiKeys.map((key) => (
            <Link key={key} href={`/browse/${key}`}>
              {key}
            </Link>
          ))}
          <Button appearance="primary" isDisabled={busy} onClick={handleRecheck}>
            {busy ? 'Queuing re-check...' : 'Re-check Affected RFIs'}
          </Button>
        </Stack>
      ) : (
        <Text>No accessible analyzed Jira RFIs currently cite this Confluence page.</Text>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <ConfluenceBylineApp />
  </React.StrictMode>,
);
