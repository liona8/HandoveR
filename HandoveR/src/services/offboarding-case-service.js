import { kvs } from '@forge/kvs';
import {
  DEFAULT_DEMO_CASE,
  DEMO_CASE_KEY,
  DEMO_MAPPING_SECRET_KEY,
  isValidAccountId,
} from '../config.js';

/**
 * Create the demo case once per installation. Its Jira account mapping is
 * stored separately in KVS Secret Store so the account ID is encrypted.
 */
export const createOffboardingCaseService = ({ store = kvs, environment = process.env } = {}) => {
  const getDemoCase = async () => {
    let record = await store.get(DEMO_CASE_KEY);
    if (!record) {
      record = DEFAULT_DEMO_CASE;
      await store.set(DEMO_CASE_KEY, record, { keyPolicy: 'FAIL_IF_EXISTS' }).catch(async () => {
        // Another simultaneous request may have created the same deterministic case.
        record = await store.get(DEMO_CASE_KEY);
        if (!record) throw new Error('CASE_INITIALIZATION_FAILED');
      });
    }
    return record;
  };

  const getDemoMapping = async () => {
    const configuredAccountId = environment.DEMO_JIRA_ACCOUNT_ID;
    if (!isValidAccountId(configuredAccountId)) {
      await store.deleteSecret(DEMO_MAPPING_SECRET_KEY);
      return null;
    }

    // The environment variable is the source of truth, allowing a changed or
    // removed configuration to take effect without trusting stale KVS data.
    let storedMapping = await store.getSecret(DEMO_MAPPING_SECRET_KEY);
    if (
      !storedMapping
      || storedMapping.jiraAccountId !== configuredAccountId
      || storedMapping.isDemoMapping !== true
    ) {
      storedMapping = { jiraAccountId: configuredAccountId, isDemoMapping: true };
      await store.setSecret(DEMO_MAPPING_SECRET_KEY, storedMapping, { keyPolicy: 'OVERRIDE' });
      storedMapping = await store.getSecret(DEMO_MAPPING_SECRET_KEY);
    }

    if (
      !storedMapping
      || storedMapping.jiraAccountId !== configuredAccountId
      || storedMapping.isDemoMapping !== true
    ) {
      return null;
    }
    return storedMapping;
  };

  return { getDemoCase, getDemoMapping };
};

export const offboardingCaseService = createOffboardingCaseService();
