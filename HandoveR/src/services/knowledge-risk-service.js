
/**
 * HandoveR Knowledge Risk Engine
 *
 * Deterministic risk scoring for employee knowledge transfer.
 * This service does not call external APIs or modify data.
 */

export const RISK_WEIGHTS = Object.freeze({
  backup: 35,
  documentation: 30,
  unresolvedWork: 25,
  departureUrgency: 10,
});

const BACKUP_SCORES = Object.freeze({
  confirmed: 0,
  not_confirmed: 20,
  no_backup: 35,
});

const DOCUMENTATION_SCORES = Object.freeze({
  current: 0,
  outdated: 20,
  incomplete: 25,
  undocumented: 30,
});

const WORK_SCORES = Object.freeze({
  no_open_issues: 0,
  open_issues: 15,
  highest_priority_open: 25,
});

/**
 * Return a score only for a recognised evidence value.
 * Missing or unsupported values remain unknown.
 */
function getFactorScore(scores, value) {
  return Object.hasOwn(scores, value)
    ? scores[value]
    : null;
}

/**
 * Calculate departure urgency using calendar days.
 * Negative values represent overdue departures.
 */
function getDepartureScore(daysUntilDeparture) {
  if (!Number.isInteger(daysUntilDeparture)) {
    return null;
  }

  if (daysUntilDeparture <= 7) {
    return 10;
  }

  if (daysUntilDeparture <= 14) {
    return 5;
  }

  return 0;
}

/**
 * Convert a complete score into a risk level.
 */
function getRiskLevel(score) {
  if (score >= 80) return 'Critical';
  if (score >= 60) return 'High';
  if (score >= 30) return 'Medium';

  return 'Low';
}

/**
 * Calculate knowledge transfer risk from structured evidence.
 *
 * Unknown factors prevent a final risk classification.
 * The known score remains available for transparency.
 */
export function calculateKnowledgeRisk(input = {}) {
  const evidence = input ?? {};

  const factors = [
    {
      name: 'backup',
      value: evidence.backupStatus ?? 'unknown',
      score: getFactorScore(
        BACKUP_SCORES,
        evidence.backupStatus
      ),
      maximum: RISK_WEIGHTS.backup,
    },
    {
      name: 'documentation',
      value: evidence.documentationStatus ?? 'unknown',
      score: getFactorScore(
        DOCUMENTATION_SCORES,
        evidence.documentationStatus
      ),
      maximum: RISK_WEIGHTS.documentation,
    },
    {
      name: 'unresolvedWork',
      value: evidence.workStatus ?? 'unknown',
      score: getFactorScore(
        WORK_SCORES,
        evidence.workStatus
      ),
      maximum: RISK_WEIGHTS.unresolvedWork,
    },
    {
      name: 'departureUrgency',
      value: evidence.daysUntilDeparture ?? 'unknown',
      score: getDepartureScore(
        evidence.daysUntilDeparture
      ),
      maximum: RISK_WEIGHTS.departureUrgency,
    },
  ];

  // Calculate points supported by available evidence.
  const knownScore = factors.reduce(
    (total, factor) => total + (factor.score ?? 0),
    0
  );

  // Identify factors without sufficient evidence.
  const unknownFactors = factors
    .filter((factor) => factor.score === null)
    .map((factor) => factor.name);

  const assessmentComplete = unknownFactors.length === 0;

  // Calculate the maximum possible score if evidence is missing.
  const maximumPossibleScore = knownScore + factors
    .filter((factor) => factor.score === null)
    .reduce((total, factor) => total + factor.maximum, 0);

  return {
    scoringVersion: '1.0.0',
    score: assessmentComplete ? knownScore : null,
    knownScore,
    maximumPossibleScore,
    maximumScore: 100,
    riskLevel: assessmentComplete
      ? getRiskLevel(knownScore)
      : 'Incomplete',
    assessmentComplete,
    unknownFactors,
    factors,
    requiresHumanApproval: true,
  };
}
