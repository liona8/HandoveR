
import {
  getRuntimeConfig,
  isValidAccountId,
} from '../config.js';

/**
 * Verify the requester using trusted Forge function context.
 * Never use AI-generated payload values for authorisation.
 */
export function authorizeRovoRequester(context) {
  const principalId = context?.principal?.accountId;
  const contextId = context?.accountId;

  // Reject conflicting identity information.
  if (
    principalId &&
    contextId &&
    principalId !== contextId
  ) {
    return {
      authorized: false,
      code: 'UNAUTHORIZED',
    };
  }

  const requesterAccountId = principalId ?? contextId;

  // Deny access when trusted identity is unavailable.
  if (!isValidAccountId(requesterAccountId)) {
    return {
      authorized: false,
      code: 'UNAUTHORIZED',
    };
  }

  const config = getRuntimeConfig();

  // Reuse the backend's existing requester allowlist.
  if (
    !config.authorizedRequesterAccountIds.includes(
      requesterAccountId
    )
  ) {
    return {
      authorized: false,
      code: 'UNAUTHORIZED',
    };
  }

  // This result is for internal backend use only.
  return {
    authorized: true,
    requesterAccountId,
  };
}

/**
 * Verify that the requester is explicitly authorised to recover
 * failed Jira task creations.
 *
 * Uses trusted Forge function context only.
 * Never use AI-generated payload values for authorisation.
 */
export function authorizeRecoveryRequester(context) {
  const principalId = context?.principal?.accountId;
  const contextId = context?.accountId;

  // Reject conflicting identity information.
  if (
    principalId &&
    contextId &&
    principalId !== contextId
  ) {
    return {
      authorized: false,
      code: 'UNAUTHORIZED',
    };
  }

  const requesterAccountId = principalId ?? contextId;

  // Deny access when trusted identity is unavailable.
  if (!isValidAccountId(requesterAccountId)) {
    return {
      authorized: false,
      code: 'UNAUTHORIZED',
    };
  }

  const config = getRuntimeConfig();

  // Recovery requires a separate, explicit allowlist.
  if (
    !config.authorizedRecoveryAccountIds.includes(
      requesterAccountId
    )
  ) {
    return {
      authorized: false,
      code: 'UNAUTHORIZED',
    };
  }

  return {
    authorized: true,
    requesterAccountId,
  };
}

/**
 * Return a safe error without exposing account identifiers
 * or internal authorisation configuration.
 */
export function rovoUnauthorizedResponse() {
  return {
    success: false,
    code: 'UNAUTHORIZED',
    error: 'You are not authorised to access HandoveR offboarding data.',
  };
}
