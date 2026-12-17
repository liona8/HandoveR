import React, { useState } from 'react';

import ForgeReconciler, {
  Text,
  Heading,
  Stack,
  Inline,
  Box,
  Button,
  Lozenge,
  SectionMessage,
  Spinner,
  Link,
  xcss,
} from '@forge/react';

import { invoke, rovo } from '@forge/bridge';

// ==================================================
// 1. RISK CONFIGURATION
// ==================================================

const RISK_APPEARANCES = {
  Critical: 'removed',
  High: 'moved',
  Medium: 'inprogress',
  Low: 'success',
  Incomplete: 'default',
};

const RISK_COLOURS = {
  Critical: 'color.background.danger.bold',
  High: 'color.background.warning.bold',
  Medium: 'color.background.information.bold',
  Low: 'color.background.success.bold',
};

const RISK_SUMMARY_ITEMS = [
  {
    key: 'critical',
    label: 'Critical',
    appearance: 'removed',
    background: 'color.background.danger',
  },
  {
    key: 'high',
    label: 'High',
    appearance: 'moved',
    background: 'color.background.warning',
  },
  {
    key: 'medium',
    label: 'Medium',
    appearance: 'inprogress',
    background: 'color.background.information',
  },
  {
    key: 'low',
    label: 'Low',
    appearance: 'success',
    background: 'color.background.success',
  },
  {
    key: 'incomplete',
    label: 'Incomplete',
    appearance: 'default',
    background: 'color.background.neutral',
  },
];

const FACTOR_LABELS = {
  backup: 'Backup ownership',
  documentation: 'Documentation quality',
  unresolvedWork: 'Unresolved Jira work',
  departureUrgency: 'Departure urgency',
};

const EVIDENCE_LABELS = {
  confirmed: 'Confirmed',
  not_confirmed: 'Not confirmed',
  no_backup: 'No backup identified',
  current: 'Current',
  outdated: 'Outdated',
  incomplete: 'Incomplete',
  undocumented: 'Undocumented',
  no_open_issues: 'No open issues',
  open_issues: 'Open issues remaining',
  highest_priority_open: 'Highest-priority open issues',
  unknown: 'Unknown',
};

// ==================================================
// 2. DASHBOARD STYLES
// ==================================================

const CARD_STYLE = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
  padding: 'space.200',
});

const HEADER_STYLE = xcss({
  backgroundColor: 'color.background.accent.teal.subtlest',
  borderRadius: 'radius.small',
  padding: 'space.300',
});

const DEPARTURE_STYLE = xcss({
  backgroundColor: 'color.background.warning',
  borderRadius: 'radius.small',
  padding: 'space.200',
});

const NEUTRAL_STYLE = xcss({
  backgroundColor: 'color.background.neutral',
  borderRadius: 'radius.small',
  padding: 'space.200',
});

const DIVIDER_STYLE = xcss({
  backgroundColor: 'color.border',
  height: '1px',
  width: '100%',
});

const PROGRESS_TRACK_STYLE = xcss({
  backgroundColor: 'color.background.neutral',
  borderRadius: 'radius.small',
  height: '8px',
  width: '100%',
  overflow: 'hidden',
});

// ==================================================
// 3. HELPER FUNCTIONS
// ==================================================

// Display the departure countdown from backend data.
const formatDeparture = (days) => {
  if (!Number.isInteger(days)) {
    return 'Departure date unavailable';
  }

  if (days < 0) {
    const overdueDays = Math.abs(days);

    return `${overdueDays} ${
      overdueDays === 1 ? 'day' : 'days'
    } overdue`;
  }

  if (days === 0) {
    return 'Departure today';
  }

  return `${days} ${
    days === 1 ? 'day' : 'days'
  } until departure`;
};

// Display evidence values using readable labels.
const formatEvidence = (value) => {
  if (value === null || value === undefined) {
    return 'Unknown';
  }

  if (Number.isInteger(value)) {
    return formatDeparture(value);
  }

  return EVIDENCE_LABELS[value] ?? String(value);
};

// ==================================================
// 4. DASHBOARD HEADER
// ==================================================

const DashboardHeader = () => (
  <Box xcss={HEADER_STYLE}>
    <Stack space="space.100">
      <Heading size="xlarge">
        HandoveR
      </Heading>

      <Text>
        People leave. Knowledge stays.
      </Text>

      <Inline>
        <Lozenge appearance="inprogress">
          Knowledge Transfer Intelligence
        </Lozenge>
      </Inline>
    </Stack>
  </Box>
);

// ==================================================
// 5. EMPLOYEE PROFILE CARD
// ==================================================

const EmployeeCard = ({ assessment }) => {
  const days = assessment.daysUntilDeparture;

  const isUrgent =
    Number.isInteger(days) && days <= 7;

  return (
    <Box xcss={CARD_STYLE}>
      <Stack space="space.200">
        <Inline
          space="space.100"
          spread="space-between"
          alignBlock="center"
          shouldWrap
        >
          <Text>EMPLOYEE OFFBOARDING</Text>

          <Lozenge
            appearance={
              assessment.assessmentComplete
                ? 'success'
                : 'moved'
            }
          >
            {assessment.assessmentComplete
              ? 'Complete assessment'
              : 'Incomplete assessment'}
          </Lozenge>
        </Inline>

        <Stack space="space.050">
          <Heading size="large">
            {assessment.employee.name}
          </Heading>

          <Text>
            {assessment.employee.role}
          </Text>

          <Text>
            {assessment.employee.department}
          </Text>
        </Stack>

        <Box
          xcss={
            isUrgent
              ? DEPARTURE_STYLE
              : NEUTRAL_STYLE
          }
        >
          <Stack space="space.100">
            <Heading size="medium">
              {formatDeparture(days)}
            </Heading>

            <Text>
              Last working day: {
                assessment.employee.lastWorkingDay
                ?? 'Unknown'
              }
            </Text>
          </Stack>
        </Box>

        <Box xcss={DIVIDER_STYLE} />

        <Text>
          Assessment date (UTC): {
            assessment.assessmentDate
          }
        </Text>

        <Text>
          Fictional employee demonstration
        </Text>
      </Stack>
    </Box>
  );
};

// ==================================================
// 6. RISK SUMMARY CARDS
// ==================================================

const RiskSummary = ({ summary }) => (
  <Stack space="space.200">
    <Heading size="large">
      Risk Overview
    </Heading>

    <Text>
      Total knowledge areas: {summary.totalAreas}
    </Text>

    <Inline
      space="space.100"
      rowSpace="space.100"
      alignBlock="stretch"
      shouldWrap
    >
      {RISK_SUMMARY_ITEMS.map((item) => (
        <Box
          key={item.key}
          xcss={xcss({
            backgroundColor: item.background,
            borderRadius: 'radius.small',
            padding: 'space.200',
            minWidth: '90px',
            flexGrow: 1,
          })}
        >
          <Stack space="space.100">
            <Heading size="xlarge">
              {summary[item.key]}
            </Heading>

            <Inline>
              <Lozenge appearance={item.appearance}>
                {item.label}
              </Lozenge>
            </Inline>
          </Stack>
        </Box>
      ))}
    </Inline>

    <Text>
      Risk levels represent knowledge transfer risk,
      not verified business impact.
    </Text>
  </Stack>
);

// ==================================================
// 7. RISK SCORE VISUALISATION
// ==================================================

const RiskScoreBar = ({ risk }) => {
  // Incomplete assessments must not display a
  // misleading final score or progress bar.
  if (!risk.assessmentComplete) {
    return (
      <Box xcss={NEUTRAL_STYLE}>
        <Stack space="space.100">
          <Text>Possible risk score</Text>

          <Heading size="large">
            {risk.knownScore}-
            {risk.maximumPossibleScore}/100
          </Heading>

          <Text>
            Additional evidence is required.
          </Text>
        </Stack>
      </Box>
    );
  }

  const score = risk.score;

  // Validate the score before rendering its width.
  if (
    !Number.isFinite(score) ||
    score < 0 ||
    score > 100
  ) {
    return <Text>Risk score unavailable.</Text>;
  }

  const barColour =
    RISK_COLOURS[risk.riskLevel]
    ?? 'color.background.neutral.bold';

  return (
    <Stack space="space.100">
      <Inline
        spread="space-between"
        alignBlock="center"
        shouldWrap
      >
        <Text>Knowledge transfer risk</Text>

        <Heading size="large">
          {score}/100
        </Heading>
      </Inline>

      <Box xcss={PROGRESS_TRACK_STYLE}>
        <Box
          xcss={xcss({
            backgroundColor: barColour,
            height: '8px',
            width: `${score}%`,
            borderRadius: 'radius.small',
          })}
        />
      </Box>
    </Stack>
  );
};

// ==================================================
// 8. RISK FACTOR BREAKDOWN
// ==================================================

const RiskFactorBreakdown = ({ factors }) => {
  if (!Array.isArray(factors) || factors.length === 0) {
    return (
      <Text>
        Risk factor details are unavailable.
      </Text>
    );
  }

  return (
    <Box xcss={NEUTRAL_STYLE}>
      <Stack space="space.200">
        <Heading size="small">
          Risk Factor Breakdown
        </Heading>

        {factors.map((factor) => (
          <Stack
            key={factor.name}
            space="space.050"
          >
            <Inline
              spread="space-between"
              alignBlock="center"
              space="space.100"
              shouldWrap
            >
              <Text>
                {FACTOR_LABELS[factor.name]
                  ?? factor.name}
              </Text>

              <Lozenge
                appearance={
                  factor.score === null ||
                  factor.score === undefined
                    ? 'default'
                    : factor.score > 0
                      ? 'moved'
                      : 'success'
                }
              >
                {factor.score === null ||
                factor.score === undefined
                  ? 'Unknown'
                  : `${factor.score}/${factor.maximum}`}
              </Lozenge>
            </Inline>

            <Text>
              Evidence: {formatEvidence(factor.value)}
            </Text>

            <Box xcss={DIVIDER_STYLE} />
          </Stack>
        ))}

        <Text>
          Scores are calculated by the HandoveR
          Risk Engine using retrieved evidence.
        </Text>
      </Stack>
    </Box>
  );
};

// ==================================================
// 9. KNOWLEDGE AREA CARD
// ==================================================

const KnowledgeAreaCard = ({ area }) => {
  const [showDetails, setShowDetails] =
    useState(false);

  const risk = area.risk;

  const relatedIssues =
    area.evidence.relatedJiraIssues ?? [];

  return (
    <Box xcss={CARD_STYLE}>
      <Stack space="space.200">
        <Stack space="space.100">
          <Inline>
            <Lozenge
              appearance={
                RISK_APPEARANCES[risk.riskLevel]
                ?? 'default'
              }
            >
              {risk.riskLevel}
            </Lozenge>
          </Inline>

          <Heading size="medium">
            {area.knowledgeArea}
          </Heading>
        </Stack>

        <RiskScoreBar risk={risk} />

        <Box xcss={DIVIDER_STYLE} />

<Stack space="space.100">
  <Heading size="small">
    Evidence References
  </Heading>

  <Text>Related Jira issues</Text>

  {relatedIssues.length > 0 ? (
    <Inline
      space="space.200"
      shouldWrap
    >
      {relatedIssues.map((issueKey) => (
        <Text key={issueKey}>
          {/^[A-Z][A-Z0-9]*-[1-9]\d*$/.test(issueKey) ? (
            <Link
              href={`/browse/${issueKey}`}
              openNewTab
            >
              {issueKey}
            </Link>
          ) : (
            'Invalid issue reference'
          )}
        </Text>
      ))}
    </Inline>
  ) : (
    <Text>None identified</Text>
  )}

  <Text>Supporting Confluence document</Text>

  <Text>
    {/^\d+$/.test(
      String(area.evidence.confluencePageId)
    ) ? (
      <Link
        href={`/wiki/pages/viewpage.action?pageId=${area.evidence.confluencePageId}`}
        openNewTab
      >
        {area.knowledgeArea}
      </Link>
    ) : (
      'Document link unavailable'
    )}
  </Text>

  <Text>
    Business impact: {
      area.businessImpact ?? 'Unknown'
    }
  </Text>
</Stack>

        <Button
          appearance="subtle"
          onClick={() =>
            setShowDetails((previous) => !previous)
          }
        >
          {showDetails
            ? 'Hide risk breakdown'
            : 'View risk breakdown'}
        </Button>

        {showDetails && (
          <RiskFactorBreakdown
            factors={risk.factors}
          />
        )}
      </Stack>
    </Box>
  );
};

// ==================================================
// 10. EVIDENCE COMPLETENESS
// ==================================================

const EvidenceCompleteness = ({ assessment }) => {
  const evidence = assessment.evidenceCompleteness;

  if (!evidence) {
    return null;
  }

  const unlinkedIssues =
    evidence.unlinkedJiraIssues ?? [];

  return (
    <Box xcss={CARD_STYLE}>
      <Stack space="space.100">
        <Heading size="medium">
          Evidence Coverage
        </Heading>

        <Inline
          spread="space-between"
          shouldWrap
        >
          <Text>Jira retrieval</Text>

          <Lozenge
            appearance={
              evidence.jiraComplete
                ? 'success'
                : 'moved'
            }
          >
            {evidence.jiraComplete
              ? 'Complete'
              : 'Incomplete'}
          </Lozenge>
        </Inline>

        <Inline
          spread="space-between"
          shouldWrap
        >
          <Text>Confluence retrieval</Text>

          <Lozenge
            appearance={
              evidence.confluenceComplete
                ? 'success'
                : 'moved'
            }
          >
            {evidence.confluenceComplete
              ? 'Complete'
              : 'Incomplete'}
          </Lozenge>
        </Inline>

        <Text>
          Invalid document records: {
            evidence.invalidPageCount ?? 'Unknown'
          }
        </Text>

        <Text>
          Unlinked Jira issues: {
            unlinkedIssues.length
          }
        </Text>

        {unlinkedIssues.length > 0 && (
          <SectionMessage
            title="Unlinked Jira evidence"
            appearance="warning"
          >
            <Text>
              {unlinkedIssues.join(', ')}
            </Text>
          </SectionMessage>
        )}
      </Stack>
    </Box>
  );
};
// ==================================================
// ROVO AI KNOWLEDGE TRANSFER ASSISTANT
// ==================================================

const RovoAssistant = ({ assessment }) => {
  const [opening, setOpening] = useState(false);
  const [rovoError, setRovoError] = useState(null);

  // Launch the existing HandoveR Forge Agent.
  const openKnowledgeAgent = async () => {
    if (opening) {
      return;
    }

    setOpening(true);
    setRovoError(null);

    try {
      // Check whether Rovo is available.
      const enabled = await rovo.isEnabled();

      if (!enabled) {
        setRovoError(
          'Rovo is not enabled on this Atlassian site.'
        );
        return;
      }

      // Pass minimal employee context.
      // The agent retrieves authorised evidence itself.
      const employeeName = assessment.employee.name;

      const prompt = [
        `Perform a full knowledge transfer analysis for ${employeeName}.`,
        'Retrieve the latest authorised employee, Jira and Confluence evidence.',
        'Use the HandoveR Risk Engine for all risk scores.',
        'Generate a personalised knowledge transfer interview guide.',
        'Recommend prioritised handover tasks with supporting evidence.',
        'Clearly identify missing or incomplete information.',
        'Keep all recommended tasks pending human approval.',
        'Do not create or modify Jira issues or Confluence pages.',
      ].join(' ');

      await rovo.open({
        type: 'forge',
        agentName: 'HandoveR Risk Agent DEV',
        agentKey: 'handover-knowledge-agent',
        prompt,
      });
    } catch {
      setRovoError(
        'Unable to open the HandoveR Knowledge Agent. Please try again.'
      );
    } finally {
      setOpening(false);
    }
  };

  return (
    <Box xcss={HEADER_STYLE}>
      <Stack space="space.200">

        <Heading size="large">
          AI Knowledge Transfer Assistant
        </Heading>

        <Inline>
          <Lozenge appearance="inprogress">
            Powered by Atlassian Rovo
          </Lozenge>
        </Inline>

        <Text>
          Generate personalised knowledge transfer
          recommendations for {assessment.employee.name}.
        </Text>

        <Box xcss={CARD_STYLE}>
          <Stack space="space.100">
            <Heading size="small">
              What the AI assistant provides
            </Heading>

            <Text>
              • Prioritised knowledge gaps
            </Text>

            <Text>
              • Personalised interview questions
            </Text>

            <Text>
              • Recommended handover tasks
            </Text>

            <Text>
              • Supporting evidence references
            </Text>

            <Text>
              • Missing information and uncertainties
            </Text>
          </Stack>
        </Box>

        {!assessment.assessmentComplete && (
          <SectionMessage
            title="Incomplete assessment"
            appearance="warning"
          >
            <Text>
              Some evidence is incomplete. Review
              AI recommendations carefully.
            </Text>
          </SectionMessage>
        )}

        <Button
          appearance="primary"
          onClick={openKnowledgeAgent}
          isDisabled={opening}
        >
          {opening
            ? 'Opening Rovo...'
            : 'Open Rovo Knowledge Agent'}
        </Button>

        {opening && <Spinner />}

        {rovoError && (
          <SectionMessage
            title="Rovo unavailable"
            appearance="error"
          >
            <Text>{rovoError}</Text>
          </SectionMessage>
        )}

        <Text>
          AI-generated recommendations require
          human review and approval.
        </Text>

      </Stack>
    </Box>
  );
};

// ==================================================
// HANDOVER TASK REVIEW
// ==================================================

const HandoverTaskReview = () => {
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);

  // Retrieve saved drafts through the authorised resolver.
  const loadDrafts = async (cursor) => {
    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);

    // A refresh starts a new retrieval.
    if (cursor === undefined) {
      setDrafts([]);
      setLoaded(false);
      setNextCursor(null);
    }

    try {
      const result = await invoke(
        'listHandoverDrafts',
        {
          caseId: 'alex-tan-demo-2026',
          ...(cursor !== undefined ? { cursor } : {}),
        }
      );

      if (
        result?.success !== true ||
        !Array.isArray(result.drafts)
      ) {
        setError(
          result?.error ??
          'Unable to retrieve handover drafts.'
        );

        return;
      }

      // Append additional pages without duplicate drafts.
      setDrafts((previous) => {
        const combined = cursor === undefined
          ? result.drafts
          : [...previous, ...result.drafts];

        return Array.from(
          new Map(
            combined.map((draft) => [
              draft.draftId,
              draft,
            ])
          ).values()
        );
      });

      setNextCursor(
        result.hasMore
          ? result.nextCursor
          : null
      );

      setLoaded(true);

    } catch {
      setError(
        'Unable to load handover drafts. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Calculate counts from the retrieved drafts.
  const tasks = drafts.flatMap(
    (draft) => draft.tasks
  );

  const pendingCount = tasks.filter(
    (task) => task.status === 'pending_approval'
  ).length;

  const approvedCount = tasks.filter(
    (task) => task.status === 'approved'
  ).length;

  const rejectedCount = tasks.filter(
    (task) => task.status === 'rejected'
  ).length;

  const summaryItems = [
    {
      label: 'Pending',
      count: pendingCount,
      appearance: 'moved',
      background: 'color.background.warning',
    },
    {
      label: 'Approved',
      count: approvedCount,
      appearance: 'success',
      background: 'color.background.success',
    },
    {
      label: 'Rejected',
      count: rejectedCount,
      appearance: 'removed',
      background: 'color.background.danger',
    },
  ];

  const statusLabels = {
    pending_approval: 'Pending approval',
    approved: 'Approved',
    rejected: 'Rejected',
    created: 'Jira issue created',
  };

  const statusAppearances = {
    pending_approval: 'moved',
    approved: 'success',
    rejected: 'removed',
    created: 'success',
  };

  const priorityAppearances = {
    High: 'removed',
    Medium: 'moved',
    Low: 'default',
  };

  return (
    <Box xcss={CARD_STYLE}>
      <Stack space="space.200">

        {/* Review section header */}
        <Box xcss={HEADER_STYLE}>
          <Stack space="space.100">
            <Heading size="large">
              Handover Task Review
            </Heading>

            <Inline>
              <Lozenge appearance="inprogress">
                Human Approval Workflow
              </Lozenge>
            </Inline>

            <Text>
              Review AI-generated handover recommendations
              before creating Jira tasks.
            </Text>

            <Text>
              Alex Tan - Fictional employee demo
            </Text>
          </Stack>
        </Box>

        {/* Retrieve or refresh saved recommendations */}
        <Button
          appearance="primary"
          onClick={() => loadDrafts()}
          isDisabled={loading}
        >
          {loading
            ? 'Loading handover drafts...'
            : loaded
              ? 'Refresh Handover Drafts'
              : 'Load Handover Drafts'}
        </Button>

        {loading && <Spinner />}

        {/* Safe retrieval error */}
        {error && (
          <SectionMessage
            title="Draft retrieval unavailable"
            appearance="error"
          >
            <Text>{error}</Text>
          </SectionMessage>
        )}

        {/* Initial state */}
        {!loaded && !loading && !error && (
          <Box xcss={NEUTRAL_STYLE}>
            <Stack space="space.100">
              <Heading size="small">
                Ready for human review
              </Heading>

              <Text>
                Generate recommendations using the
                Rovo Knowledge Agent and confirm
                saving them as pending drafts.
              </Text>

              <Text>
                Then load or refresh this section
                to review the saved recommendations.
              </Text>
            </Stack>
          </Box>
        )}

        {/* Retrieved draft summary */}
        {loaded && (
          <Stack space="space.200">

            <Heading size="medium">
              Review Overview
            </Heading>

            <Text>
              Loaded draft batches: {drafts.length}
            </Text>

            <Text>
              Loaded handover tasks: {tasks.length}
            </Text>

            <Inline
              space="space.100"
              rowSpace="space.100"
              shouldWrap
            >
              {summaryItems.map((item) => (
                <Box
                  key={item.label}
                  xcss={xcss({
                    backgroundColor: item.background,
                    borderRadius: 'radius.small',
                    padding: 'space.200',
                    minWidth: '90px',
                    flexGrow: 1,
                  })}
                >
                  <Stack space="space.100">
                    <Heading size="xlarge">
                      {item.count}
                    </Heading>

                    <Inline>
                      <Lozenge
                        appearance={item.appearance}
                      >
                        {item.label}
                      </Lozenge>
                    </Inline>
                  </Stack>
                </Box>
              ))}
            </Inline>

            {nextCursor && (
              <Text>
                Additional drafts are available.
                Counts represent loaded records only.
              </Text>
            )}

            {/* Empty state */}
            {drafts.length === 0 && (
              <SectionMessage
                title="No saved handover drafts"
                appearance="information"
              >
                <Text>
                  Use the Rovo Knowledge Agent to
                  generate and save recommendations.
                </Text>
              </SectionMessage>
            )}

            {/* Display each saved draft batch */}
            {drafts.map((draft) => (
              <Stack
                key={draft.draftId}
                space="space.200"
              >
                <Box xcss={DIVIDER_STYLE} />

                <Heading size="medium">
                  Handover Recommendations
                </Heading>

                <Text>
                  Source: {
                    draft.source === 'rovo'
                      ? 'Atlassian Rovo'
                      : 'Unknown'
                  }
                </Text>

                <Text>
                  Saved at (UTC): {draft.createdAt}
                </Text>

                <Text>
                  Draft ID: {draft.draftId}
                </Text>

                {/* Individual task cards */}
                {draft.tasks.map((task) => (
                  <Box
                    key={task.taskId}
                    xcss={CARD_STYLE}
                  >
                    <Stack space="space.200">

                      <Inline
                        space="space.100"
                        shouldWrap
                      >
                        <Lozenge
                          appearance={
                            priorityAppearances[
                              task.priority
                            ] ?? 'default'
                          }
                        >
                          {task.priority} priority
                        </Lozenge>

                        <Lozenge
                          appearance={
                            statusAppearances[
                              task.status
                            ] ?? 'default'
                          }
                        >
                          {statusLabels[task.status]
                            ?? 'Unknown status'}
                        </Lozenge>
                      </Inline>

                      <Heading size="medium">
                        {task.title}
                      </Heading>

                      <Box xcss={DIVIDER_STYLE} />

                      <Heading size="small">
                        Reason
                      </Heading>

                      <Text>{task.reason}</Text>

                      <Heading size="small">
                        Expected Deliverable
                      </Heading>

                      <Text>
                        {task.expectedDeliverable}
                      </Text>

                      <Heading size="small">
                        Supporting Evidence
                      </Heading>

                      <Box xcss={NEUTRAL_STYLE}>
                        <Text>
                          {task.supportingEvidence}
                        </Text>
                      </Box>

                      <Text>
                        Jira issue: {
                          task.jiraIssueKey
                            ?? 'Not created'
                        }
                      </Text>

                      {/* Approval controls are not active yet */}
                      {task.status ===
                        'pending_approval' && (
                        <Inline
                          space="space.100"
                          shouldWrap
                        >
                          <Button
                            appearance="primary"
                            isDisabled
                          >
                            Approve
                          </Button>

                          <Button
                            appearance="default"
                            isDisabled
                          >
                            Reject
                          </Button>
                        </Inline>
                      )}

                    </Stack>
                  </Box>
                ))}
              </Stack>
            ))}

            {/* Pagination */}
            {nextCursor && (
              <Button
                appearance="default"
                onClick={() =>
                  loadDrafts(nextCursor)
                }
                isDisabled={loading}
              >
                Load More Drafts
              </Button>
            )}

          </Stack>
        )}

        {/* Mandatory human oversight */}
        <SectionMessage
          title="Human approval required"
          appearance="information"
        >
          <Text>
            This review section is currently read-only.
            Approval and rejection controls will be
            enabled after secure approval operations
            are implemented.
          </Text>

          <Text>
            No Jira issues are created by loading
            or reviewing handover drafts.
          </Text>
        </SectionMessage>

      </Stack>
    </Box>
  );
};

// ==================================================
// 11. MAIN APPLICATION
// ==================================================

const App = () => {
  const [assessment, setAssessment] =
    useState(null);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState(null);

  // Retrieve the assessment through the authorised
  // Forge backend resolver.
  const loadAssessment = async () => {
    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);
    setAssessment(null);

    try {
      const result = await invoke(
        'getKnowledgeRiskAssessment',
        {
          employeeName: 'Alex Tan',
        }
      );

      if (result?.success !== true) {
        setError(
          result?.error ??
          'Unable to retrieve the assessment.'
        );

        return;
      }

      setAssessment(result);
    } catch {
      // Do not expose sensitive internal errors.
      setError(
        'Unable to load the knowledge risk assessment.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack space="space.300">

      {/* HandoveR branding */}
      <DashboardHeader />

      {/* Dashboard introduction */}
      <Stack space="space.100">
        <Heading size="large">
          Knowledge Risk Dashboard
        </Heading>

        <Text>
          Identify knowledge gaps before an employee
          leaves the organisation.
        </Text>

        <Inline>
          <Lozenge appearance="default">
            Fictional employee demo
          </Lozenge>
        </Inline>
      </Stack>

      {/* Assessment action */}
      <Button
        appearance="primary"
        onClick={loadAssessment}
        isDisabled={loading}
      >
        {loading
          ? 'Analysing knowledge risk...'
          : assessment
            ? 'Refresh Risk Assessment'
            : 'Run Knowledge Risk Assessment'}
      </Button>

      {/* Initial empty state */}
      {!assessment && !loading && !error && (
        <Box xcss={NEUTRAL_STYLE}>
          <Stack space="space.100">
            <Heading size="medium">
              Ready to analyse
            </Heading>

            <Text>
              Run an assessment to retrieve employee
              information, Jira work and Confluence
              documentation.
            </Text>

            <Text>
              HandoveR will identify knowledge transfer
              risks using the available evidence.
            </Text>
          </Stack>
        </Box>
      )}

      {/* Loading state */}
      {loading && (
        <Box xcss={CARD_STYLE}>
          <Stack space="space.100">
            <Inline
              space="space.100"
              alignBlock="center"
            >
              <Spinner />

              <Heading size="small">
                Analysing knowledge risk
              </Heading>
            </Inline>

            <Text>
              Retrieving employee, Jira and
              Confluence evidence...
            </Text>
          </Stack>
        </Box>
      )}

      {/* Error state */}
      {error && (
        <SectionMessage
          title="Assessment unavailable"
          appearance="error"
        >
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {/* Assessment results */}
      {assessment && (
        <Stack space="space.300">

          <EmployeeCard
            assessment={assessment}
          />

          {/* Preserve incomplete evidence warning */}
          {!assessment.assessmentComplete && (
            <SectionMessage
              title="Incomplete evidence"
              appearance="warning"
            >
              <Text>
                Some evidence is missing or incomplete.
                Review the results before making
                knowledge transfer decisions.
              </Text>
            </SectionMessage>
          )}

          <RiskSummary
            summary={assessment.summary}
          />

          <EvidenceCompleteness
            assessment={assessment}
          />
          <RovoAssistant
            assessment={assessment}
          />

<HandoverTaskReview />
          {/* Knowledge area results */}
          <Stack space="space.100">
            <Heading size="large">
              Knowledge Areas
            </Heading>

            <Text>
              Review each knowledge area and its
              supporting risk factors.
            </Text>
          </Stack>

          {assessment.assessments.length === 0 && (
            <SectionMessage
              title="No knowledge areas identified"
              appearance="warning"
            >
              <Text>
                No assessable knowledge areas were
                found in the retrieved evidence.
              </Text>
            </SectionMessage>
          )}

          {assessment.assessments.map((area) => (
            <KnowledgeAreaCard
              key={area.evidence.confluencePageId}
              area={area}
            />
          ))}

          {/* Mandatory human oversight */}
          <SectionMessage
            title="Human approval required"
            appearance="information"
          >
            <Text>
              Risk scores support knowledge transfer
              decisions. Handover tasks require human
              approval before creation.
            </Text>
          </SectionMessage>

          {/* Assessment methodology */}
          <Box xcss={NEUTRAL_STYLE}>
            <Stack space="space.100">
              <Text>
                Powered by the HandoveR Risk Engine
              </Text>

              <Text>
                Scoring version: {
                  assessment.scoringVersion
                  ?? 'Unknown'
                }
              </Text>

              <Text>
                Evidence-based assessment.
                Human-led decisions.
              </Text>
            </Stack>
          </Box>

        </Stack>
      )}

    </Stack>
  );
};

// ==================================================
// 12. RENDER APPLICATION
// ==================================================

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);