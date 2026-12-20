import { kvs, Filter, FilterConditions } from '@forge/kvs';

export const KNOWLEDGE_ASSESSMENT_VERSION = '1.0.0';
export const KNOWLEDGE_ASSESSMENT_ENTITY = 'knowledge-assessment-snapshots';

export const knowledgeAssessmentKey = (caseId, version = KNOWLEDGE_ASSESSMENT_VERSION) =>
  `knowledge-assessment:${caseId}:v${version}`;

export const createKnowledgeAssessmentStorageService = ({
  store = kvs.entity(KNOWLEDGE_ASSESSMENT_ENTITY),
  transact = () => kvs.transact(),
} = {}) => {
  const readSnapshot = async (caseId, version = KNOWLEDGE_ASSESSMENT_VERSION) => {
    const record = await store.get(knowledgeAssessmentKey(caseId, version));
    if (!record) return null;

    let snapshot;
    try {
      snapshot = JSON.parse(record.snapshot);
    } catch {
      throw new Error('ASSESSMENT_RECORD_INVALID');
    }

    if (
      record.caseId !== caseId
      || record.version !== version
      || !Number.isInteger(Number(record.revision))
      || !snapshot?.assessment
      || !snapshot?.sourceMetadata
    ) {
      throw new Error('ASSESSMENT_RECORD_INVALID');
    }

    return {
      assessment: snapshot.assessment,
      evidenceSnapshot: snapshot.evidenceSnapshot,
      sourceMetadata: snapshot.sourceMetadata,
      assessmentVersion: record.version,
      revision: Number(record.revision),
      generatedAt: record.generatedAt,
    };
  };

  const writeSnapshot = async (caseId, snapshot, expectedRevision, version = KNOWLEDGE_ASSESSMENT_VERSION) => {
    const key = knowledgeAssessmentKey(caseId, version);
    const revision = expectedRevision + 1;
    const record = {
      caseId,
      version,
      revision: String(revision),
      generatedAt: snapshot.generatedAt,
      snapshot: JSON.stringify({
        assessment: snapshot.assessment,
        evidenceSnapshot: snapshot.evidenceSnapshot,
        sourceMetadata: snapshot.sourceMetadata,
      }),
    };
    const conditions = new Filter().and(
      'revision',
      expectedRevision === 0
        ? FilterConditions.notExists()
        : FilterConditions.equalTo(String(expectedRevision)),
    );

    try {
      await transact()
        .set(
          key,
          record,
          { entityName: KNOWLEDGE_ASSESSMENT_ENTITY, conditions },
          { keyPolicy: 'OVERRIDE' },
        )
        .execute();
      return { written: true, snapshot: { ...snapshot, revision } };
    } catch {
      // Distinguish a revision race from a storage failure without overwriting either.
      const current = await readSnapshot(caseId, version).catch(() => null);
      if (current && current.revision !== expectedRevision) {
        return { written: false, conflict: true, snapshot: current };
      }
      throw new Error('ASSESSMENT_PERSISTENCE_FAILED');
    }
  };

  return { readSnapshot, writeSnapshot };
};

export const knowledgeAssessmentStorageService =
  createKnowledgeAssessmentStorageService();
