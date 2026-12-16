
import api, { route } from '@forge/api';
import {
  authorizeRovoRequester,
  rovoUnauthorizedResponse,
} from '../utils/rovo-authorization.js';

// MVP: Restrict retrieval to our fictional demo space.
const DEMO_SPACE_ID = '3112965';
const DEMO_SPACE_KEY = 'HDKB';
const MAX_CONTENT_LENGTH = 12000;

// Convert our simple Confluence storage markup into readable text.
// This helper is intended for the controlled demo documents.
function storageToText(storage) {
  return storage
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|h[1-6]|li|div|tr)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Retrieve employee-related Confluence documentation.
// This action is read-only and never modifies pages.
export async function getConfluenceEvidence(payload, context) {
  // Verify requester authorisation before retrieving documents.
  const authorization = authorizeRovoRequester(context);

  if (!authorization.authorized) {
    return rovoUnauthorizedResponse();
  }
  console.log('[HandoveR] Confluence evidence action invoked');

  const input = payload?.employeeName;

  // Validate the employee name.
  if (
    typeof input !== 'string' ||
    input.trim().length === 0 ||
    input.length > 100
  ) {
    return {
      success: false,
      error: 'A valid employee name is required.',
    };
  }

  const employeeName = input.trim();

  // Restrict the current MVP to our fictional employee.
  if (employeeName.toLowerCase() !== 'alex tan') {
    return {
      success: false,
      error: 'Only the fictional demo employee is supported.',
    };
  }

  // Retrieve published pages using the current user's permissions.
  // Authentication errors are allowed to propagate for consent handling.
  const response = await api.asUser().requestConfluence(
    route`/wiki/api/v2/spaces/${DEMO_SPACE_ID}/pages?body-format=storage&limit=25`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    }
  );

  if (!response.ok) {
    console.log(
      '[HandoveR] Confluence request failed:',
      response.status
    );

    return {
      success: false,
      error: 'Unable to retrieve Confluence documentation.',
      status: response.status,
    };
  }

  const data = await response.json();

  // Validate the API response structure.
  if (!Array.isArray(data.results)) {
    return {
      success: false,
      error: 'Unexpected Confluence API response.',
    };
  }

  const pages = [];
  let missingContentCount = 0;

  for (const page of data.results) {
    // Only accept published pages from our demo space.
    if (
      String(page.spaceId) !== DEMO_SPACE_ID ||
      page.status !== 'current'
    ) {
      continue;
    }

    // Exclude the homepage and default templates.
    if (
      String(page.id) === '3113203' ||
      page.title?.startsWith('Template -')
    ) {
      continue;
    }

    const storage = page.body?.storage?.value;

    if (typeof storage !== 'string') {
      missingContentCount++;
      continue;
    }

    const content = storageToText(storage);

    // Match the explicit fictional document owner.
    const ownerMatch = content.match(
      /^Document owner:\s*(.+)$/im
    );

    if (
      !ownerMatch ||
      ownerMatch[1].trim().toLowerCase() !==
        `${employeeName.toLowerCase()} (fictional employee)`
    ) {
      continue;
    }

    // Extract related Jira issue references.
    const relatedJiraIssues = [
      ...new Set(content.match(/\bHDO-[1-9]\d*\b/g) || []),
    ];

    pages.push({
      pageId: String(page.id),
      title: page.title,
      spaceKey: DEMO_SPACE_KEY,
      version: page.version?.number ?? null,
      lastModified: page.version?.createdAt ?? null,
      content: content.slice(0, MAX_CONTENT_LENGTH),
      contentTruncated: content.length > MAX_CONTENT_LENGTH,
      relatedJiraIssues,
      webPath: page._links?.webui ?? null,
    });
  }

  // Detect additional pages without claiming a complete search.
  const hasMorePages =
    Boolean(data._links?.next) ||
    /rel="?next"?/i.test(response.headers.get('link') || '');

  const searchComplete =
    !hasMorePages && missingContentCount === 0;

  console.log(
    '[HandoveR] Confluence evidence retrieved:',
    pages.length
  );

  return {
    success: true,
    source: 'confluence-rest-api',
    spaceKey: DEMO_SPACE_KEY,
    employeeName,
    isFictional: true,
    pageCount: pages.length,
    searchComplete,
    missingContentCount,
    pages,
    warning: searchComplete
      ? null
      : 'Documentation search results may be incomplete.',
    requiresHumanApproval: true,
  };
}
