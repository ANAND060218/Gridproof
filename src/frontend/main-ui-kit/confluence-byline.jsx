import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

function ConfluenceBylineApp() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    invoke('getConfluenceSpecBylineData')
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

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
      <Heading size="small">gridproof — Specification Citations</Heading>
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

      {data.citingRfiKeys?.length > 0 ? (
        <Stack space="space.050">
          <Text>Cited by Jira RFIs:</Text>
          {data.citingRfiKeys.map((key) => (
            <Link key={key} href={`/browse/${key}`}>
              {key}
            </Link>
          ))}
        </Stack>
      ) : (
        <Text>No analyzed Jira RFIs currently cite this Confluence page.</Text>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <ConfluenceBylineApp />
  </React.StrictMode>,
);
