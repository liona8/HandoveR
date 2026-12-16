
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateKnowledgeRisk,
  RISK_WEIGHTS,
} from '../src/services/knowledge-risk-service.js';

// Verify that the maximum possible score is 100.
test('risk weights total 100', () => {
  const total = Object.values(RISK_WEIGHTS)
    .reduce((sum, weight) => sum + weight, 0);

  assert.equal(total, 100);
});

// Verify the lowest possible risk score.
test('calculates minimum risk score', () => {
  const result = calculateKnowledgeRisk({
    backupStatus: 'confirmed',
    documentationStatus: 'current',
    workStatus: 'no_open_issues',
    daysUntilDeparture: 30,
  });

  assert.equal(result.score, 0);
  assert.equal(result.riskLevel, 'Low');
  assert.equal(result.assessmentComplete, true);
});

// Verify the highest possible risk score.
test('calculates maximum risk score', () => {
  const result = calculateKnowledgeRisk({
    backupStatus: 'no_backup',
    documentationStatus: 'undocumented',
    workStatus: 'highest_priority_open',
    daysUntilDeparture: 3,
  });

  assert.equal(result.score, 100);
  assert.equal(result.riskLevel, 'Critical');
});

// Verify the fictional payment troubleshooting example.
test('calculates payment troubleshooting risk', () => {
  const result = calculateKnowledgeRisk({
    backupStatus: 'not_confirmed',
    documentationStatus: 'incomplete',
    workStatus: 'highest_priority_open',
    daysUntilDeparture: 4,
  });

  assert.equal(result.score, 80);
  assert.equal(result.riskLevel, 'Critical');
});

// Verify that missing evidence is not treated as safe.
test('handles unknown backup evidence', () => {
  const result = calculateKnowledgeRisk({
    backupStatus: 'unknown',
    documentationStatus: 'current',
    workStatus: 'no_open_issues',
    daysUntilDeparture: 30,
  });

  assert.equal(result.score, null);
  assert.equal(result.knownScore, 0);
  assert.equal(result.maximumPossibleScore, 35);
  assert.equal(result.riskLevel, 'Incomplete');
  assert.equal(result.assessmentComplete, false);
  assert.deepEqual(result.unknownFactors, ['backup']);
});

// Verify that completely missing evidence is handled safely.
test('handles missing input', () => {
  const result = calculateKnowledgeRisk();

  assert.equal(result.score, null);
  assert.equal(result.knownScore, 0);
  assert.equal(result.maximumPossibleScore, 100);
  assert.equal(result.unknownFactors.length, 4);
});

// Verify unsupported evidence values.
test('handles invalid evidence values', () => {
  const result = calculateKnowledgeRisk({
    backupStatus: 'invalid',
    documentationStatus: 'invalid',
    workStatus: 'invalid',
    daysUntilDeparture: 'seven',
  });

  assert.equal(result.score, null);
  assert.equal(result.unknownFactors.length, 4);
});

// Verify departure urgency boundary conditions.
for (const [days, expected] of [
  [-1, 10],
  [0, 10],
  [7, 10],
  [8, 5],
  [14, 5],
  [15, 0],
]) {
  test(`departure urgency at ${days} days`, () => {
    const result = calculateKnowledgeRisk({
      backupStatus: 'confirmed',
      documentationStatus: 'current',
      workStatus: 'no_open_issues',
      daysUntilDeparture: days,
    });

    assert.equal(result.score, expected);
  });
}

// Verify that identical evidence produces identical results.
test('produces deterministic results', () => {
  const input = {
    backupStatus: 'not_confirmed',
    documentationStatus: 'outdated',
    workStatus: 'open_issues',
    daysUntilDeparture: 10,
  };

  assert.deepEqual(
    calculateKnowledgeRisk(input),
    calculateKnowledgeRisk(input)
  );
});

// Verify that human approval remains mandatory.
test('requires human approval', () => {
  const result = calculateKnowledgeRisk();

  assert.equal(result.requiresHumanApproval, true);
});
