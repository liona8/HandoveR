import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, { Button, CodeBlock, Heading, Spinner, Stack, Text } from '@forge/react';

const prettyJson = (value) => JSON.stringify(value, null, 2);

const App = () => {
  const [caseResponse, setCaseResponse] = useState(null);
  const [caseLoading, setCaseLoading] = useState(true);
  const [caseError, setCaseError] = useState(null);
  const [retrievalResponse, setRetrievalResponse] = useState(null);
  const [retrievingCaseId, setRetrievingCaseId] = useState(null);

  useEffect(() => {
    let active = true;
    invoke('getAvailableOffboardingCases')
      .then((response) => {
        if (active) setCaseResponse(response);
      })
      .catch(() => {
        if (active) setCaseError({ status: 'error', errors: [{ code: 'RESOLVER_INVOCATION_FAILED' }] });
      })
      .finally(() => {
        if (active) setCaseLoading(false);
      });
    return () => { active = false; };
  }, []);

  const retrieveCase = async (caseId) => {
    setRetrievingCaseId(caseId);
    setRetrievalResponse(null);
    try {
      // Only the resolver-issued caseId is sent. The backend resolves Jira account IDs.
      const response = await invoke('retrieveEmployeeJiraIssues', { caseId });
      setRetrievalResponse(response);
    } catch {
      setRetrievalResponse({ status: 'error', errors: [{ code: 'RESOLVER_INVOCATION_FAILED' }] });
    } finally {
      setRetrievingCaseId(null);
    }
  };

  const cases = Array.isArray(caseResponse?.cases) ? caseResponse.cases : [];

  return (
    <Stack space="space.200">
      <Heading size="large">Temporary Jira admin diagnostics</Heading>
      <Text>This page invokes the existing authorized case-list and issue-retrieval resolvers.</Text>

      <Heading size="medium">Case-list resolver response</Heading>
      {caseLoading ? <Spinner /> : null}
      {caseError ? <CodeBlock language="json" text={prettyJson(caseError)} shouldWrapLongLines /> : null}
      {caseResponse ? <CodeBlock language="json" text={prettyJson(caseResponse)} shouldWrapLongLines /> : null}

      <Heading size="medium">Retrieve issues for a listed case</Heading>
      {cases.length ? cases.map((item) => (
        <Stack key={item.caseId} space="space.100">
          <Text>{item.employee?.name || 'Unnamed case'} — caseId: {item.caseId}</Text>
          <Button
            appearance="primary"
            isDisabled={retrievingCaseId !== null}
            onClick={() => retrieveCase(item.caseId)}
          >
            {retrievingCaseId === item.caseId ? 'Retrieving…' : `Retrieve ${item.caseId}`}
          </Button>
        </Stack>
      )) : <Text>No caseId was returned by the case-list resolver.</Text>}

      {retrievingCaseId ? <Spinner /> : null}
      {retrievalResponse ? (
        <>
          <Heading size="medium">Issue-retrieval resolver response</Heading>
          <CodeBlock language="json" text={prettyJson(retrievalResponse)} shouldWrapLongLines />
        </>
      ) : null}
    </Stack>
  );
};

ForgeReconciler.render(<App />);
