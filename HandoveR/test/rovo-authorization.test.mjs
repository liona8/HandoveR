
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../src/utils/rovo-authorization.js';

// Use fictional account IDs for testing only.
const AUTHORIZED_ID = 'test-authorized-user';
const UNAUTHORIZED_ID = 'test-unauthorized-user';

// Temporarily configure the requester allowlist.
function withAllowlist(value, callback) {
  const original =
    process.env.AUTHORIZED_REQUESTER_ACCOUNT_IDS;

  try {
    process.env.AUTHORIZED_REQUESTER_ACCOUNT_IDS = value;
    callback();
  } finally {
    if (original === undefined) {
      delete process.env.AUTHORIZED_REQUESTER_ACCOUNT_IDS;
    } else {
      process.env.AUTHORIZED_REQUESTER_ACCOUNT_IDS = original;
    }
  }
}

test('allows an authorised principal account', () => {
  withAllowlist(AUTHORIZED_ID, () => {
    const result = authorizeRovoRequester({
      principal: { accountId: AUTHORIZED_ID },
    });

    assert.equal(result.authorized, true);
    assert.equal(result.requesterAccountId, AUTHORIZED_ID);
  });
});

test('allows an authorised context account', () => {
  withAllowlist(AUTHORIZED_ID, () => {
    const result = authorizeRovoRequester({
      accountId: AUTHORIZED_ID,
    });

    assert.equal(result.authorized, true);
  });
});

test('rejects an unauthorised requester', () => {
  withAllowlist(AUTHORIZED_ID, () => {
    const result = authorizeRovoRequester({
      principal: { accountId: UNAUTHORIZED_ID },
    });

    assert.equal(result.authorized, false);
  });
});

test('rejects missing requester identity', () => {
  withAllowlist(AUTHORIZED_ID, () => {
    assert.equal(
      authorizeRovoRequester(undefined).authorized,
      false
    );
  });
});

test('rejects an empty allowlist', () => {
  withAllowlist('', () => {
    const result = authorizeRovoRequester({
      accountId: AUTHORIZED_ID,
    });

    assert.equal(result.authorized, false);
  });
});

test('rejects conflicting requester identities', () => {
  withAllowlist(AUTHORIZED_ID, () => {
    const result = authorizeRovoRequester({
      principal: { accountId: AUTHORIZED_ID },
      accountId: UNAUTHORIZED_ID,
    });

    assert.equal(result.authorized, false);
  });
});

test('rejects invalid account identifiers', () => {
  withAllowlist(AUTHORIZED_ID, () => {
    const result = authorizeRovoRequester({
      accountId: 'invalid account!',
    });

    assert.equal(result.authorized, false);
  });
});

test('unauthorised response does not expose account IDs', () => {
  const result = rovoUnauthorizedResponse();

  assert.equal(result.success, false);
  assert.equal(result.code, 'UNAUTHORIZED');
  assert.equal('requesterAccountId' in result, false);
  assert.equal('authorizedRequesterAccountIds' in result, false);
});
