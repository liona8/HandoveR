import React, { useState, useRef, useEffect } from "react";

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
} from "@forge/react";

import { invoke, rovo } from "@forge/bridge";

// ==================================================
// 1. RISK CONFIGURATION
// ==================================================

const RISK_APPEARANCES = {
  Critical: "removed",
  High: "moved",
  Medium: "inprogress",
  Low: "success",
  Incomplete: "default",
};

const RISK_COLOURS = {
  Critical: "color.background.danger.bold",
  High: "color.background.warning.bold",
  Medium: "color.background.information.bold",
  Low: "color.background.success.bold",
};

const RISK_SUMMARY_ITEMS = [
  {
    key: "critical",
    label: "Critical",
    appearance: "removed",
    background: "color.background.danger",
  },
  {
    key: "high",
    label: "High",
    appearance: "moved",
    background: "color.background.warning",
  },
  {
    key: "medium",
    label: "Medium",
    appearance: "inprogress",
    background: "color.background.information",
  },
  {
    key: "low",
    label: "Low",
    appearance: "success",
    background: "color.background.success",
  },
  {
    key: "incomplete",
    label: "Incomplete",
    appearance: "default",
    background: "color.background.neutral",
  },
];

const FACTOR_LABELS = {
  backup: "Backup ownership",
  documentation: "Documentation quality",
  unresolvedWork: "Unresolved Jira work",
  departureUrgency: "Departure urgency",
};

const EVIDENCE_LABELS = {
  confirmed: "Confirmed",
  not_confirmed: "Not confirmed",
  no_backup: "No backup identified",
  current: "Current",
  outdated: "Outdated",
  incomplete: "Incomplete",
  undocumented: "Undocumented",
  no_open_issues: "No open issues",
  open_issues: "Open issues remaining",
  highest_priority_open: "Highest-priority open issues",
  unknown: "Unknown",
};

// ==================================================
// 2. DASHBOARD STYLES
// ==================================================

const CARD_STYLE = xcss({
  backgroundColor: "elevation.surface.raised",
  borderColor: "color.border",
  borderWidth: "border.width",
  borderStyle: "solid",
  borderRadius: "radius.medium",
  padding: "space.300",
});

const HEADER_STYLE = xcss({
  backgroundColor: "color.background.accent.blue.subtlest",
  borderColor: "color.border.accent.blue",
  borderWidth: "border.width",
  borderStyle: "solid",
  borderRadius: "radius.medium",
  padding: "space.300",
});

const DEPARTURE_STYLE = xcss({
  backgroundColor: "color.background.warning",
  borderRadius: "radius.small",
  padding: "space.200",
});

const NEUTRAL_STYLE = xcss({
  backgroundColor: "color.background.neutral",
  borderRadius: "radius.small",
  padding: "space.200",
});

const DIVIDER_STYLE = xcss({
  backgroundColor: "color.border",
  height: "1px",
  width: "100%",
});

const PROGRESS_TRACK_STYLE = xcss({
  backgroundColor: "color.background.neutral",
  borderRadius: "radius.small",
  height: "8px",
  width: "100%",
  overflow: "hidden",
});

// ==================================================
// 3. HELPER FUNCTIONS
// ==================================================

// Display the departure countdown from backend data.
const formatDeparture = (days) => {
  if (!Number.isInteger(days)) {
    return "Departure date unavailable";
  }

  if (days < 0) {
    const overdueDays = Math.abs(days);

    return `${overdueDays} ${overdueDays === 1 ? "day" : "days"} overdue`;
  }

  if (days === 0) {
    return "Departure today";
  }

  return `${days} ${days === 1 ? "day" : "days"} until departure`;
};

// Display evidence values using readable labels.
const formatEvidence = (value) => {
  if (value === null || value === undefined) {
    return "Unknown";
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
    <Stack space="space.150">
      <Text size="small">
        KNOWLEDGE TRANSFER WORKSPACE
      </Text>

      <Heading size="xlarge">HandoveR</Heading>

      <Text weight="medium">
        People leave. Knowledge stays.
      </Text>

      <Box xcss={DIVIDER_STYLE} />

      <Text>
        Identify risks. Preserve knowledge. Enable continuity.
      </Text>
    </Stack>
  </Box>
);

// ==================================================
// 5. EMPLOYEE PROFILE CARD
// ==================================================

const EmployeeCard = ({ assessment }) => {
  const days = assessment.daysUntilDeparture;
  const isUrgent = Number.isInteger(days) && days <= 7;

  return (
    <Box xcss={CARD_STYLE}>
      <Stack space="space.200">
        <Inline
          space="space.100"
          spread="space-between"
          alignBlock="center"
          shouldWrap
        >
          <Heading size="medium">Assessment Status</Heading>

          <Lozenge
            appearance={
              assessment.assessmentComplete ? "success" : "moved"
            }
          >
            {assessment.assessmentComplete
              ? "Complete assessment"
              : "Incomplete assessment"}
          </Lozenge>
        </Inline>

        <Box xcss={isUrgent ? DEPARTURE_STYLE : NEUTRAL_STYLE}>
          <Stack space="space.100">
            <Text size="small">DEPARTURE COUNTDOWN</Text>

            <Heading size="large">
              {formatDeparture(days)}
            </Heading>

            <Text>
              Last working day:{" "}
              {assessment.employee.lastWorkingDay ?? "Unknown"}
            </Text>
          </Stack>
        </Box>

        <Text size="small">
          Assessment date (UTC): {assessment.assessmentDate}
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
    <Heading size="large">02. Knowledge Risk Overview</Heading>

    <Text>Total knowledge areas: {summary.totalAreas}</Text>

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
            borderRadius: "radius.small",
            padding: "space.200",
            minWidth: "90px",
            flexGrow: 1,
          })}
        >
          <Stack space="space.100">
            <Heading size="xlarge">{summary[item.key]}</Heading>

            <Inline>
              <Lozenge appearance={item.appearance}>{item.label}</Lozenge>
            </Inline>
          </Stack>
        </Box>
      ))}
    </Inline>

    <Text>
      Risk levels represent knowledge transfer risk, not verified business
      impact.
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
            {risk.knownScore}-{risk.maximumPossibleScore}/100
          </Heading>

          <Text>Additional evidence is required.</Text>
        </Stack>
      </Box>
    );
  }

  const score = risk.score;

  // Validate the score before rendering its width.
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    return <Text>Risk score unavailable.</Text>;
  }

  const barColour =
    RISK_COLOURS[risk.riskLevel] ?? "color.background.neutral.bold";

  return (
    <Stack space="space.100">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Text>Knowledge transfer risk</Text>

        <Heading size="large">{score}/100</Heading>
      </Inline>

      <Box xcss={PROGRESS_TRACK_STYLE}>
        <Box
          xcss={xcss({
            backgroundColor: barColour,
            height: "8px",
            width: `${score}%`,
            borderRadius: "radius.small",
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
    return <Text>Risk factor details are unavailable.</Text>;
  }

  return (
    <Box xcss={NEUTRAL_STYLE}>
      <Stack space="space.200">
        <Heading size="small">Risk Factor Breakdown</Heading>

        {factors.map((factor) => (
          <Stack key={factor.name} space="space.050">
            <Inline
              spread="space-between"
              alignBlock="center"
              space="space.100"
              shouldWrap
            >
              <Text>{FACTOR_LABELS[factor.name] ?? factor.name}</Text>

              <Lozenge
                appearance={
                  factor.score === null || factor.score === undefined
                    ? "default"
                    : factor.score > 0
                      ? "moved"
                      : "success"
                }
              >
                {factor.score === null || factor.score === undefined
                  ? "Unknown"
                  : `${factor.score}/${factor.maximum}`}
              </Lozenge>
            </Inline>

            <Text>Evidence: {formatEvidence(factor.value)}</Text>

            <Box xcss={DIVIDER_STYLE} />
          </Stack>
        ))}

        <Text>
          Scores are calculated by the HandoveR Risk Engine using retrieved
          evidence.
        </Text>
      </Stack>
    </Box>
  );
};

// ==================================================
// 9. KNOWLEDGE AREA CARD
// ==================================================

const KnowledgeAreaCard = ({ area }) => {
  const [showDetails, setShowDetails] = useState(false);

  const risk = area.risk;

  const relatedIssues = area.evidence.relatedJiraIssues ?? [];

  return (
    <Box xcss={CARD_STYLE}>
      <Stack space="space.200">
        <Stack space="space.100">
          <Inline>
            <Lozenge appearance={RISK_APPEARANCES[risk.riskLevel] ?? "default"}>
              {risk.riskLevel}
            </Lozenge>
          </Inline>

          <Heading size="medium">{area.knowledgeArea}</Heading>
        </Stack>

        <RiskScoreBar risk={risk} />

        <Box xcss={DIVIDER_STYLE} />

        <Stack space="space.100">
          <Heading size="small">Evidence References</Heading>

          <Text>Related Jira issues</Text>

          {relatedIssues.length > 0 ? (
            <Inline space="space.200" shouldWrap>
              {relatedIssues.map((issueKey) => (
                <Text key={issueKey}>
                  {/^[A-Z][A-Z0-9]*-[1-9]\d*$/.test(issueKey) ? (
                    <Link href={`/browse/${issueKey}`} openNewTab>
                      {issueKey}
                    </Link>
                  ) : (
                    "Invalid issue reference"
                  )}
                </Text>
              ))}
            </Inline>
          ) : (
            <Text>None identified</Text>
          )}

          <Text>Supporting Confluence document</Text>

          <Text>
            {/^\d+$/.test(String(area.evidence.confluencePageId)) ? (
              <Link
                href={`/wiki/pages/viewpage.action?pageId=${area.evidence.confluencePageId}`}
                openNewTab
              >
                {area.knowledgeArea}
              </Link>
            ) : (
              "Document link unavailable"
            )}
          </Text>

          <Text>Business impact: {area.businessImpact ?? "Unknown"}</Text>
        </Stack>

        <Button
          appearance="subtle"
          onClick={() => setShowDetails((previous) => !previous)}
        >
          {showDetails ? "Hide risk breakdown" : "View risk breakdown"}
        </Button>

        {showDetails && <RiskFactorBreakdown factors={risk.factors} />}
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

  const unlinkedIssues = evidence.unlinkedJiraIssues ?? [];

  return (
    <Box xcss={CARD_STYLE}>
      <Stack space="space.100">
        <Heading size="medium">Evidence Coverage</Heading>

        <Inline spread="space-between" shouldWrap>
          <Text>Jira retrieval</Text>

          <Lozenge appearance={evidence.jiraComplete ? "success" : "moved"}>
            {evidence.jiraComplete ? "Complete" : "Incomplete"}
          </Lozenge>
        </Inline>

        <Inline spread="space-between" shouldWrap>
          <Text>Confluence retrieval</Text>

          <Lozenge
            appearance={evidence.confluenceComplete ? "success" : "moved"}
          >
            {evidence.confluenceComplete ? "Complete" : "Incomplete"}
          </Lozenge>
        </Inline>

        <Text>
          Invalid document records: {evidence.invalidPageCount ?? "Unknown"}
        </Text>

        <Text>Unlinked Jira issues: {unlinkedIssues.length}</Text>

        {unlinkedIssues.length > 0 && (
          <SectionMessage title="Unlinked Jira evidence" appearance="warning">
            <Text>{unlinkedIssues.join(", ")}</Text>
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
        setRovoError("Rovo is not enabled on this Atlassian site.");
        return;
      }

      // Pass minimal employee context.
      // The agent retrieves authorised evidence itself.
      const employeeName = assessment.employee.name;

      const prompt = [
        `Perform a full knowledge transfer analysis for ${employeeName}.`,
        "Retrieve the latest authorised employee, Jira and Confluence evidence.",
        "Use the HandoveR Risk Engine for all risk scores.",
        "Generate a personalised knowledge transfer interview guide.",
        "Recommend prioritised handover tasks with supporting evidence.",
        "Clearly identify missing or incomplete information.",
        "Keep all recommended tasks pending human approval.",
        "Do not create or modify Jira issues or Confluence pages.",
      ].join(" ");

      await rovo.open({
        type: "forge",
        agentName: "HandoveR Risk Agent DEV",
        agentKey: "handover-knowledge-agent",
        prompt,
      });
    } catch {
      setRovoError(
        "Unable to open the HandoveR Knowledge Agent. Please try again.",
      );
    } finally {
      setOpening(false);
    }
  };

  return (
    <Box xcss={HEADER_STYLE}>
      <Stack space="space.200">
        <Heading size="large">04. AI Knowledge Transfer Assistant</Heading>

        <Inline>
          <Lozenge appearance="inprogress">Powered by Atlassian Rovo</Lozenge>
        </Inline>

        <Text>
          Generate personalised knowledge transfer recommendations for{" "}
          {assessment.employee.name}.
        </Text>

        <Box xcss={CARD_STYLE}>
          <Stack space="space.100">
            <Heading size="small">Your knowledge transfer plan</Heading>

            <Text>• Prioritised knowledge gaps</Text>

            <Text>• Personalised interview questions</Text>

            <Text>• Recommended handover tasks</Text>

            <Text>• Supporting evidence references</Text>

            <Text>• Missing information and uncertainties</Text>
          </Stack>
        </Box>

        {!assessment.assessmentComplete && (
          <SectionMessage title="Incomplete assessment" appearance="warning">
            <Text>
              Some evidence is incomplete. Review AI recommendations carefully.
            </Text>
          </SectionMessage>
        )}

        <Button
          appearance="primary"
          onClick={openKnowledgeAgent}
          isDisabled={opening}
        >
          {opening ? "Opening Rovo..." : "Generate AI Recommendations"}
        </Button>

        {opening && <Spinner />}

        {rovoError && (
          <SectionMessage title="Rovo unavailable" appearance="error">
            <Text>{rovoError}</Text>
          </SectionMessage>
        )}

        <Text>
          AI-generated recommendations require human review and approval.
        </Text>
      </Stack>
    </Box>
  );
};

// ==================================================
// HANDOVER TASK REVIEW
// ==================================================

const HandoverTaskReview = ({ selectedCase }) => {
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [selectedReview, setSelectedReview] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState(null);
  const [reviewSuccess, setReviewSuccess] = useState(null);
  const [reviewNeedsRefresh, setReviewNeedsRefresh] = useState(false);

  const [selectedCreation, setSelectedCreation] = useState(null);
  const [creating, setCreating] = useState(false);
  const [creationError, setCreationError] = useState(null);
  const [creationSuccess, setCreationSuccess] = useState(null);
  const creationLock = useRef(false);
  const draftLoadingRef = useRef(false);
  const draftRequestIdRef = useRef(0);
  const draftMountedRef = useRef(false);
  const draftReviewingRef = useRef(false);
  const draftCreatingRef = useRef(false);
  const draftMutationVersionRef = useRef(0);
  const draftLoadFinishedRef = useRef(Promise.resolve());
  const validIssueKey = (key) =>
    typeof key === "string" && /^HDO-[1-9]\d*$/.test(key);

  const confirmCreation = async () => {
    if (!selectedCreation || loading || reviewing || creationLock.current)
      return;
    const { caseId, draftId, taskId } = selectedCreation;
    creationLock.current = true;
    draftCreatingRef.current = true;
    draftMutationVersionRef.current += 1;
    setCreating(true);
    setCreationError(null);
    setCreationSuccess(null);
    try {
      const result = await invoke("createApprovedJiraTask", {
        caseId,
        draftId,
        taskId,
      });
      if (
        result?.success !== true ||
        result.status !== "created" ||
        !validIssueKey(result.issueKey)
      ) {
        setCreationError(
          result?.error ?? "Creation outcome could not be verified.",
        );
        return;
      }
      setDrafts((previous) =>
        previous.map((draft) =>
          draft.draftId === draftId && draft.caseId === caseId
            ? {
                ...draft,
                tasks: draft.tasks.map((task) =>
                  task.taskId === taskId
                    ? { ...task, jiraIssueKey: result.issueKey }
                    : task,
                ),
              }
            : draft,
        ),
      );
      setCreationSuccess(`Jira issue ${result.issueKey} confirmed.`);
      await draftLoadFinishedRef.current;
      await loadDrafts(undefined, { allowDuringCreation: true });
    } catch {
      setCreationError(
        "Creation outcome unknown. Refresh drafts and check Jira before another manual request.",
      );
    } finally {
      draftCreatingRef.current = false;
      creationLock.current = false;
      setCreating(false);
      setSelectedCreation(null);
    }
  };

  // Retrieve saved drafts through the authorised resolver.
  const loadDrafts = async (
    cursor,
    {
      background = false,
      allowDuringReview = false,
      allowDuringCreation = false,
    } = {},
  ) => {
    if (
      draftLoadingRef.current ||
      (draftReviewingRef.current && !allowDuringReview) ||
      (draftCreatingRef.current && !allowDuringCreation) ||
      (reviewing && !allowDuringReview) ||
      (selectedReview && !allowDuringReview && !allowDuringCreation) ||
      (creating && !allowDuringCreation) ||
      (selectedCreation && !allowDuringCreation)
    ) {
      return;
    }

    draftLoadingRef.current = true;
    const requestId = ++draftRequestIdRef.current;
    const mutationVersion = draftMutationVersionRef.current;
    let finishRequest;
    draftLoadFinishedRef.current = new Promise((resolve) => {
      finishRequest = resolve;
    });
    setLoading(true);
    if (!background) setError(null);

    if (!background && cursor === undefined) setReviewSuccess(null);

    try {
      const result = await invoke("listHandoverDrafts", {
        caseId: selectedCase.caseId,
        ...(cursor !== undefined ? { cursor } : {}),
      });

      if (
        !draftMountedRef.current ||
        requestId !== draftRequestIdRef.current ||
        mutationVersion !== draftMutationVersionRef.current
      )
        return;

      if (result?.success !== true || !Array.isArray(result.drafts)) {
        if (!background) {
          setError(result?.error ?? "Unable to retrieve handover drafts.");
        }

        return;
      }

      // Append additional pages without duplicate drafts.
      setDrafts((previous) => {
        const combined =
          cursor === undefined
            ? result.drafts
            : [...previous, ...result.drafts];

        return Array.from(
          new Map(combined.map((draft) => [draft.draftId, draft])).values(),
        );
      });

      setNextCursor(result.hasMore ? result.nextCursor : null);

      setLoaded(true);

      if (cursor === undefined && !background) {
        setReviewNeedsRefresh(false);
        setReviewError(null);
      }
    } catch {
      if (
        !background &&
        draftMountedRef.current &&
        requestId === draftRequestIdRef.current
      ) {
        setError("Unable to load handover drafts. Please try again.");
      }
    } finally {
      if (requestId === draftRequestIdRef.current) {
        draftLoadingRef.current = false;
        if (draftMountedRef.current) setLoading(false);
      }
      finishRequest();
    }
  };

  useEffect(() => {
    draftMountedRef.current = true;

    // Automatically retrieve saved handover drafts.
    const initialLoadId = setTimeout(() => {
      void loadDrafts();
    }, 0);

    return () => {
      draftMountedRef.current = false;
      draftRequestIdRef.current += 1;
      draftLoadingRef.current = false;
      clearTimeout(initialLoadId);
    };
  }, []);

  // Prepare an explicit human decision.
  const selectReview = (draft, task, decision) => {
    if (
      loading ||
      reviewing ||
      selectedReview ||
      creating ||
      selectedCreation ||
      reviewNeedsRefresh ||
      task.status !== "pending_approval"
    ) {
      return;
    }

    setReviewError(null);
    setReviewSuccess(null);

    setSelectedReview({
      caseId: draft.caseId,
      draftId: draft.draftId,
      taskId: task.taskId,
      title: task.title,
      decision,
    });
  };

  // Cancel without changing stored data.
  const cancelReview = () => {
    if (!reviewing) {
      setSelectedReview(null);
    }
  };

  // Submit the confirmed decision to the backend.
  const confirmReview = async () => {
    if (!selectedReview || reviewing || loading) {
      return;
    }

    const review = selectedReview;

    draftReviewingRef.current = true;
    draftMutationVersionRef.current += 1;
    setReviewing(true);
    setReviewError(null);
    setReviewSuccess(null);

    try {
      const result = await invoke("reviewHandoverTask", {
        caseId: review.caseId,
        draftId: review.draftId,
        taskId: review.taskId,
        decision: review.decision,
      });

      const expectedStatus =
        review.decision === "approve" ? "approved" : "rejected";

      // Validate the backend response before updating UI.
      if (
        result?.success !== true ||
        result.caseId !== review.caseId ||
        result.draftId !== review.draftId ||
        result.taskId !== review.taskId ||
        result.status !== expectedStatus
      ) {
        setReviewError(result?.error ?? "Unable to verify the review outcome.");

        setReviewNeedsRefresh(true);
        return;
      }

      // Update only the confirmed task using the
      // authoritative response from the backend.
      setDrafts((previous) =>
        previous.map((draft) =>
          draft.draftId === review.draftId
            ? {
                ...draft,
                tasks: draft.tasks.map((task) =>
                  task.taskId === review.taskId
                    ? {
                        ...task,
                        status: result.status,
                        jiraIssueKey: result.jiraIssueKey,
                      }
                    : task,
                ),
              }
            : draft,
        ),
      );

      setReviewSuccess(
        expectedStatus === "approved"
          ? "Handover task approved successfully."
          : "Handover task rejected successfully.",
      );

      // Re-read the shared record so this view reflects the persisted decision.
      await draftLoadFinishedRef.current;
      await loadDrafts(undefined, { allowDuringReview: true });
    } catch {
      // A failed connection does not prove that
      // the backend decision was not saved.
      setReviewError(
        "Unable to verify the review outcome. " +
          "Refresh the drafts before trying again.",
      );

      setReviewNeedsRefresh(true);
    } finally {
      draftReviewingRef.current = false;
      setReviewing(false);
      setSelectedReview(null);
    }
  };

  // Calculate counts from the retrieved drafts.
  const tasks = drafts.flatMap((draft) => draft.tasks);

  const pendingCount = tasks.filter(
    (task) => task.status === "pending_approval",
  ).length;

  const approvedCount = tasks.filter(
    (task) => task.status === "approved" && !validIssueKey(task.jiraIssueKey),
  ).length;

  const rejectedCount = tasks.filter(
    (task) => task.status === "rejected",
  ).length;

  const summaryItems = [
    {
      label: "Created",
      count: tasks.filter((task) => validIssueKey(task.jiraIssueKey)).length,
      appearance: "success",
      background: "color.background.success",
    },
    {
      label: "Pending",
      count: pendingCount,
      appearance: "moved",
      background: "color.background.warning",
    },
    {
      label: "Approved",
      count: approvedCount,
      appearance: "success",
      background: "color.background.success",
    },
    {
      label: "Rejected",
      count: rejectedCount,
      appearance: "removed",
      background: "color.background.danger",
    },
  ];

  const statusLabels = {
    pending_approval: "Pending approval",
    approved: "Approved",
    rejected: "Rejected",
    created: "Jira issue created",
  };

  const statusAppearances = {
    pending_approval: "moved",
    approved: "success",
    rejected: "removed",
    created: "success",
  };

  const priorityAppearances = {
    High: "removed",
    Medium: "moved",
    Low: "default",
  };

  return (
    <Box xcss={CARD_STYLE}>
      <Stack space="space.200">
        {/* Review section header */}
        <Box xcss={HEADER_STYLE}>
          <Stack space="space.100">
            <Heading size="large">05. Review and Approve Handover Tasks</Heading>

            <Inline>
              <Lozenge appearance="inprogress">Human Approval Workflow</Lozenge>
            </Inline>

            <Text>
              Review AI-generated handover recommendations before creating Jira
              tasks.
            </Text>

            <Text>Refresh drafts to see the latest shared decisions.</Text>
          </Stack>
        </Box>

        {/* Retrieve or refresh saved recommendations */}
        <Button
          appearance="primary"
          onClick={() => loadDrafts()}
          isDisabled={
            loading ||
            reviewing ||
            Boolean(selectedReview) ||
            creating ||
            Boolean(selectedCreation)
          }
        >
          {loading
            ? "Loading handover drafts..."
            : loaded
              ? "Refresh Handover Drafts"
              : "Load Handover Drafts"}
        </Button>

        {loading && <Spinner />}
        {creationSuccess && (
          <SectionMessage title="Jira task confirmed" appearance="success">
            <Text>{creationSuccess}</Text>
          </SectionMessage>
        )}
        {creationError && (
          <SectionMessage
            title="Jira creation requires attention"
            appearance="error"
          >
            <Text>{creationError}</Text>
            <Text>
              No automatic retry. Check Jira and refresh drafts before
              requesting creation or reconciliation again.
            </Text>
          </SectionMessage>
        )}

        {reviewSuccess && (
          <SectionMessage title="Decision saved" appearance="success">
            <Text>{reviewSuccess}</Text>
          </SectionMessage>
        )}

        {reviewError && (
          <SectionMessage title="Review requires attention" appearance="error">
            <Stack space="space.100">
              <Text>{reviewError}</Text>
              {reviewNeedsRefresh && (
                <Text>
                  Refresh Handover Drafts before submitting another decision.
                </Text>
              )}
            </Stack>
          </SectionMessage>
        )}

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
              <Heading size="small">Ready for human review</Heading>

              <Text>
                Generate recommendations using the Rovo Knowledge Agent and
                confirm saving them as pending drafts.
              </Text>

              <Text>
                Then load or refresh this section to review the saved
                recommendations.
              </Text>
            </Stack>
          </Box>
        )}

        {/* Retrieved draft summary */}
        {loaded && (
          <Stack space="space.200">
            <Heading size="medium">Review Overview</Heading>

            <Text>Loaded draft batches: {drafts.length}</Text>

            <Text>Loaded handover tasks: {tasks.length}</Text>

            <Inline space="space.100" rowSpace="space.100" shouldWrap>
              {summaryItems.map((item) => (
                <Box
                  key={item.label}
                  xcss={xcss({
                    backgroundColor: item.background,
                    borderRadius: "radius.small",
                    padding: "space.200",
                    minWidth: "90px",
                    flexGrow: 1,
                  })}
                >
                  <Stack space="space.100">
                    <Heading size="xlarge">{item.count}</Heading>

                    <Inline>
                      <Lozenge appearance={item.appearance}>
                        {item.label}
                      </Lozenge>
                    </Inline>
                  </Stack>
                </Box>
              ))}
            </Inline>

            {nextCursor && (
              <Text>
                Additional drafts are available. Counts represent loaded records
                only.
              </Text>
            )}

            {/* Empty state */}
            {drafts.length === 0 && (
              <SectionMessage
                title="No saved handover drafts"
                appearance="information"
              >
                <Text>
                  Use the Rovo Knowledge Agent to generate and save
                  recommendations.
                </Text>
              </SectionMessage>
            )}

            {/* Display each saved draft batch */}
            {drafts.map((draft) => (
              <Stack key={draft.draftId} space="space.200">
                <Box xcss={DIVIDER_STYLE} />

                <Heading size="medium">Handover Recommendations</Heading>

                <Text>
                  Source:{" "}
                  {draft.source === "rovo" ? "Atlassian Rovo" : "Unknown"}
                </Text>

                <Text>Saved at (UTC): {draft.createdAt}</Text>

                <Text>Draft ID: {draft.draftId}</Text>

                {/* Individual task cards */}
                {draft.tasks.map((task) => (
                  <Box key={task.taskId} xcss={CARD_STYLE}>
                    <Stack space="space.200">
                      <Inline space="space.100" shouldWrap>
                        <Lozenge
                          appearance={
                            priorityAppearances[task.priority] ?? "default"
                          }
                        >
                          {task.priority} priority
                        </Lozenge>

                        <Lozenge
                          appearance={
                            statusAppearances[
                              validIssueKey(task.jiraIssueKey)
                                ? "created"
                                : task.status
                            ] ?? "default"
                          }
                        >
                          {statusLabels[
                            validIssueKey(task.jiraIssueKey)
                              ? "created"
                              : task.status
                          ] ?? "Unknown status"}
                        </Lozenge>
                      </Inline>

                      {task.reviewedAt && (
                        <Text>Decision recorded (UTC): {task.reviewedAt}</Text>
                      )}

                      <Heading size="medium">{task.title}</Heading>

                      <Box xcss={DIVIDER_STYLE} />

                      <Heading size="small">Reason</Heading>

                      <Text>{task.reason}</Text>

                      <Heading size="small">Expected Deliverable</Heading>

                      <Text>{task.expectedDeliverable}</Text>

                      <Heading size="small">Supporting Evidence</Heading>

                      <Box xcss={NEUTRAL_STYLE}>
                        <Text>{task.supportingEvidence}</Text>
                      </Box>

                      <Text>
                        Jira issue:{" "}
                        {validIssueKey(task.jiraIssueKey) ? (
                          <Link
                            href={`/browse/${task.jiraIssueKey}`}
                            openNewTab
                          >
                            {task.jiraIssueKey}
                          </Link>
                        ) : (
                          "Not confirmed"
                        )}
                      </Text>
                      {task.status === "approved" && !task.jiraIssueKey && (
                        <Stack space="space.100">
                          <Button
                            appearance="primary"
                            isDisabled={
                              loading ||
                              reviewing ||
                              Boolean(selectedReview) ||
                              creating ||
                              Boolean(selectedCreation) ||
                              reviewNeedsRefresh
                            }
                            onClick={() => {
                              setCreationError(null);
                              setCreationSuccess(null);
                              setSelectedCreation({
                                caseId: draft.caseId,
                                draftId: draft.draftId,
                                taskId: task.taskId,
                              });
                            }}
                          >
                            Create Jira Task / Check Existing
                          </Button>
                          {selectedCreation?.draftId === draft.draftId &&
                            selectedCreation?.taskId === task.taskId && (
                              <SectionMessage
                                title="Confirm Jira task creation"
                                appearance="warning"
                              >
                                <Stack space="space.100">
                                  <Text>
                                    This may create a real Jira Task in HDO
                                    using the approved recommendation. Existing
                                    creation attempts are checked by the
                                    backend.
                                  </Text>
                                  <Inline space="space.100" shouldWrap>
                                    <Button
                                      appearance="primary"
                                      onClick={confirmCreation}
                                      isDisabled={creating}
                                    >
                                      {creating
                                        ? "Checking Jira..."
                                        : "Confirm creation"}
                                    </Button>
                                    <Button
                                      appearance="subtle"
                                      onClick={() => setSelectedCreation(null)}
                                      isDisabled={creating}
                                    >
                                      Cancel
                                    </Button>
                                  </Inline>
                                  {creating && <Spinner />}
                                </Stack>
                              </SectionMessage>
                            )}
                        </Stack>
                      )}

                      {/* Human approval controls */}
                      {task.status === "pending_approval" && (
                        <Stack space="space.100">
                          <Inline space="space.100" shouldWrap>
                            <Button
                              appearance="primary"
                              onClick={() =>
                                selectReview(draft, task, "approve")
                              }
                              isDisabled={
                                loading ||
                                reviewing ||
                                Boolean(selectedReview) ||
                                creating ||
                                Boolean(selectedCreation) ||
                                reviewNeedsRefresh
                              }
                            >
                              Approve
                            </Button>

                            <Button
                              appearance="default"
                              onClick={() =>
                                selectReview(draft, task, "reject")
                              }
                              isDisabled={
                                loading ||
                                reviewing ||
                                Boolean(selectedReview) ||
                                creating ||
                                Boolean(selectedCreation) ||
                                reviewNeedsRefresh
                              }
                            >
                              Reject
                            </Button>
                          </Inline>

                          {/* Explicit human confirmation */}
                          {selectedReview?.draftId === draft.draftId &&
                            selectedReview?.taskId === task.taskId && (
                              <SectionMessage
                                title={
                                  selectedReview.decision === "approve"
                                    ? "Confirm approval"
                                    : "Confirm rejection"
                                }
                                appearance={
                                  selectedReview.decision === "approve"
                                    ? "information"
                                    : "warning"
                                }
                              >
                                <Stack space="space.100">
                                  <Text>{selectedReview.title}</Text>

                                  <Text>
                                    {selectedReview.decision === "approve"
                                      ? "Approve this handover recommendation?"
                                      : "Reject this handover recommendation?"}
                                  </Text>

                                  <Text>
                                    Your decision will be recorded. This action
                                    cannot be reversed through the dashboard.
                                  </Text>

                                  <Text>
                                    No Jira issue will be created at this stage.
                                  </Text>

                                  <Inline space="space.100" shouldWrap>
                                    <Button
                                      appearance="primary"
                                      onClick={confirmReview}
                                      isDisabled={reviewing}
                                    >
                                      {reviewing
                                        ? "Saving decision..."
                                        : selectedReview.decision === "approve"
                                          ? "Confirm approval"
                                          : "Confirm rejection"}
                                    </Button>

                                    <Button
                                      appearance="subtle"
                                      onClick={cancelReview}
                                      isDisabled={reviewing}
                                    >
                                      Cancel
                                    </Button>
                                  </Inline>

                                  {reviewing && <Spinner />}
                                </Stack>
                              </SectionMessage>
                            )}
                        </Stack>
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
                onClick={() => loadDrafts(nextCursor)}
                isDisabled={
                  loading ||
                  reviewing ||
                  Boolean(selectedReview) ||
                  creating ||
                  Boolean(selectedCreation)
                }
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
            Review the recommendation and supporting evidence before approving
            or rejecting a handover task. Decisions require explicit human
            confirmation and are recorded by the backend.
          </Text>

          <Text>
            No Jira issues are created by loading or reviewing handover drafts.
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
  // Authorised offboarding case selection.
  const [selectedCase, setSelectedCase] = useState(null);
  const [caseLoading, setCaseLoading] = useState(false);
  const [caseError, setCaseError] = useState(null);
  const [casesLoaded, setCasesLoaded] = useState(false);

  const [assessment, setAssessment] = useState(null);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState(null);
  const caseRequestLock = useRef(false);
  const assessmentRequestLock = useRef(false);
  // Retrieve the supported case from the authorised backend.
  const loadOffboardingCases = async () => {
    if (
      caseLoading ||
      loading ||
      caseRequestLock.current ||
      assessmentRequestLock.current
    ) {
      return;
    }

    caseRequestLock.current = true;
    setCaseLoading(true);
    setCaseError(null);
    setSelectedCase(null);
    setCasesLoaded(false);
    setAssessment(null);
    setError(null);

    try {
      const result = await invoke("getAvailableOffboardingCases");

      if (result?.status !== "success" || !Array.isArray(result.cases)) {
        setCaseError(
          result?.errors?.some((item) => item.code === "UNAUTHORIZED")
            ? "You are not authorised to access offboarding cases."
            : "Unable to retrieve offboarding cases.",
        );
        return;
      }

      if (result.cases.length === 0) {
        setCasesLoaded(true);
        return;
      }

      // The current backend supports one fictional demo case.
      const record = result.cases[0];

      if (
        result.cases.length !== 1 ||
        typeof record?.caseId !== "string" ||
        !record.caseId.trim() ||
        record.employee?.isDemoMapping !== true ||
        !["name", "role", "department", "lastWorkingDay"].every(
          (field) =>
            typeof record.employee[field] === "string" &&
            record.employee[field].trim().length > 0,
        )
      ) {
        setCaseError(
          "The available offboarding case is unsupported or incomplete.",
        );
        return;
      }

      setSelectedCase(record);
      setCasesLoaded(true);

      // Load the shared assessment for the authorised case.
      await loadAssessment(false, record);
    } catch {
      setCaseError("Unable to load the offboarding case.");
    } finally {
      caseRequestLock.current = false;
      setCaseLoading(false);
    }
  };

  // Retrieve the assessment for the authorised employee case.
  const loadAssessment = async (
    refresh = false,
    employeeCase = selectedCase,
  ) => {
    if (
      loading ||
      assessmentRequestLock.current ||
      !employeeCase?.caseId ||
      !employeeCase?.employee?.name
    ) {
      return;
    }

    assessmentRequestLock.current = true;
    setLoading(true);
    setError(null);

    try {
      const result = await invoke("getKnowledgeRiskAssessment", {
        employeeName: employeeCase.employee.name,
        refresh,
      });

      if (result?.success !== true) {
        // Fail closed when access to the assessment is denied.
        if (
          result?.code === "ASSESSMENT_ACCESS_DENIED" ||
          result?.code === "UNAUTHORIZED"
        ) {
          setAssessment(null);
        } else if (refresh && assessment) {
          setAssessment({
            ...assessment,
            refreshWarning:
              result?.error ??
              "Refresh failed. The saved assessment remains available.",
          });
          return;
        }

        setError(result?.error ?? "Unable to retrieve the assessment.");
        return;
      }

      setAssessment(result);
    } catch {
      if (refresh && assessment) {
        setAssessment({
          ...assessment,
          refreshWarning:
            "Refresh failed. The saved assessment remains available.",
        });
        return;
      }

      setError("Unable to load the knowledge risk assessment.");
    } finally {
      assessmentRequestLock.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOffboardingCases();
  }, []);

  return (
    <Stack space="space.300">
      {/* HandoveR branding */}
      <DashboardHeader />

      {/* Dashboard introduction */}
      <Stack space="space.100">
        <Heading size="large">Knowledge Risk Dashboard</Heading>

        <Text>
          Identify knowledge gaps before an employee leaves the organisation.
        </Text>

      </Stack>
      {/* Authorised offboarding case */}
      <Box xcss={CARD_STYLE}>
        <Stack space="space.200">
          <Heading size="medium">01. Offboarding Case</Heading>

          <Text>
            Load an authorised employee case before running the knowledge risk
            assessment.
          </Text>

          {!selectedCase && (
            <Button
              appearance="primary"
              onClick={loadOffboardingCases}
              isDisabled={caseLoading || loading}
            >
              {caseLoading
                ? "Loading offboarding case..."
                : "Load Offboarding Case"}
            </Button>
          )}

          {caseLoading && <Spinner />}

          {caseError && (
            <SectionMessage
              title="Offboarding case unavailable"
              appearance="error"
            >
              <Text>{caseError}</Text>
            </SectionMessage>
          )}

          {casesLoaded && !selectedCase && !caseError && (
            <SectionMessage
              title="No active offboarding cases"
              appearance="information"
            >
              <Text>No authorised active cases are currently available.</Text>
            </SectionMessage>
          )}

          {selectedCase && (
            <Stack space="space.100">
              <Inline space="space.100" shouldWrap>
                <Lozenge appearance="success">Active case</Lozenge>

                <Lozenge appearance="default">Fictional employee demo</Lozenge>
              </Inline>

              <Heading size="large">{selectedCase.employee.name}</Heading>

              <Text>Role: {selectedCase.employee.role}</Text>

              <Text>Department: {selectedCase.employee.department}</Text>

              <Text>
                Last working day: {selectedCase.employee.lastWorkingDay}
              </Text>
            </Stack>
          )}
        </Stack>
      </Box>

      {/* Assessment action */}
      <Button
        appearance="primary"
        onClick={() => loadAssessment(true)}
        isDisabled={loading || caseLoading || !selectedCase}
      >
        {loading
          ? "Analysing knowledge risk..."
          : assessment
            ? "Refresh Risk Assessment"
            : "Run Risk Assessment"}
      </Button>

      {assessment?.generatedAt && (
        <Text>Last updated (UTC): {assessment.generatedAt}</Text>
      )}

      {assessment?.refreshWarning && (
        <SectionMessage title="Refresh not completed" appearance="warning">
          <Text>{assessment.refreshWarning}</Text>
        </SectionMessage>
      )}

      {/* Initial empty state */}
      {selectedCase && !assessment && !loading && !caseLoading && !error && (
        <Box xcss={NEUTRAL_STYLE}>
          <Stack space="space.100">
            <Heading size="medium">Ready to analyse</Heading>

            <Text>
              Run an assessment to retrieve employee information, Jira work and
              Confluence documentation.
            </Text>

            <Text>
              HandoveR will identify knowledge transfer risks using the
              available evidence.
            </Text>
          </Stack>
        </Box>
      )}

      {/* Loading state */}
      {loading && (
        <Box xcss={CARD_STYLE}>
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center">
              <Spinner />

              <Heading size="small">Analysing knowledge risk</Heading>
            </Inline>

            <Text>Retrieving employee, Jira and Confluence evidence...</Text>
          </Stack>
        </Box>
      )}

      {/* Error state */}
      {error && (
        <SectionMessage title="Assessment unavailable" appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {/* Assessment results */}
      {assessment && selectedCase && (
        <Stack space="space.300">
          <EmployeeCard assessment={assessment} />

          {/* Preserve incomplete evidence warning */}
          {!assessment.assessmentComplete && (
            <SectionMessage title="Incomplete evidence" appearance="warning">
              <Text>
                Some evidence is missing or incomplete. Review the results
                before making knowledge transfer decisions.
              </Text>
            </SectionMessage>
          )}

          <RiskSummary summary={assessment.summary} />

          <EvidenceCompleteness assessment={assessment} />

          {/* Knowledge area results */}
          <Stack space="space.100">
            <Heading size="large">03. Knowledge Areas</Heading>

            <Text>
              Review each knowledge area and its supporting risk factors.
            </Text>
          </Stack>

          {assessment.assessments.length === 0 && (
            <SectionMessage
              title="No knowledge areas identified"
              appearance="warning"
            >
              <Text>
                No assessable knowledge areas were found in the retrieved
                evidence.
              </Text>
            </SectionMessage>
          )}

          {assessment.assessments.map((area) => (
            <KnowledgeAreaCard
              key={area.evidence.confluencePageId}
              area={area}
            />
          ))}

          {/* AI knowledge transfer assistant */}
          <RovoAssistant assessment={assessment} />

          {/* Human review and task creation */}
          <HandoverTaskReview
            key={selectedCase.caseId}
            selectedCase={selectedCase}
          />

          {/* Mandatory human oversight */}
          <SectionMessage
            title="Human approval required"
            appearance="information"
          >
            <Text>
              Risk scores support knowledge transfer decisions. Handover tasks
              require human approval before creation.
            </Text>
          </SectionMessage>

          {/* Assessment methodology */}
          <Box xcss={NEUTRAL_STYLE}>
            <Stack space="space.100">
              <Text>Powered by the HandoveR Risk Engine</Text>

              <Text>
                Scoring version: {assessment.scoringVersion ?? "Unknown"}
              </Text>

              <Text>Evidence-based assessment. Human-led decisions.</Text>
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
  </React.StrictMode>,
);
