import api, { route } from '@forge/api';
import { logger } from '../utils/logger.js';
import { buildIssueDocumentCql, isValidIssueKey } from './confluence-query-builder.js';

export const MAX_CONFLUENCE_DOCUMENTS = 50;
const PAGE_SIZE = 25;
const MAX_RETRIES = 2;
const MAX_RETRY_DELAY_MS = 2000;
const MAX_CONCURRENT_ISSUE_SEARCHES = 3;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const getRetryDelay = (response, retryNumber) => {
  const retryAfterHeader = response.headers.get('retry-after');
  if (retryAfterHeader !== null) {
    const retryAfterSeconds = Number(retryAfterHeader);
    if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0) {
      return Math.min(retryAfterSeconds * 1000, MAX_RETRY_DELAY_MS);
    }
    const retryAt = Date.parse(retryAfterHeader);
    if (Number.isFinite(retryAt)) {
      return Math.min(Math.max(0, retryAt - Date.now()), MAX_RETRY_DELAY_MS);
    }
  }
  return Math.min(250 * (2 ** retryNumber), MAX_RETRY_DELAY_MS);
};

const getCursor = (nextLink) => {
  if (typeof nextLink !== 'string' || !nextLink) return null;
  try {
    const parsed = new URL(nextLink, 'https://confluence.invalid');
    return parsed.searchParams.get('cursor');
  } catch {
    return null;
  }
};

const buildDocumentUrl = (rawUrl, linksBase) => {
  if (typeof rawUrl !== 'string' || typeof linksBase !== 'string') return null;
  try {
    const baseUrl = new URL(linksBase);
    let documentUrl;
    if (/^https:\/\//i.test(rawUrl)) {
      documentUrl = new URL(rawUrl);
    } else if (rawUrl.startsWith('/')) {
      const contextPath = baseUrl.pathname.replace(/\/$/, '');
      const absolutePath = rawUrl.startsWith(`${contextPath}/`) || rawUrl === contextPath
        ? rawUrl
        : `${contextPath}${rawUrl}`;
      documentUrl = new URL(absolutePath, baseUrl.origin);
    } else {
      const basePath = `${baseUrl.pathname.replace(/\/$/, '')}/`;
      documentUrl = new URL(rawUrl, `${baseUrl.origin}${basePath}`);
    }

    if (documentUrl.protocol !== 'https:' || documentUrl.origin !== baseUrl.origin) return null;
    return documentUrl.toString();
  } catch {
    return null;
  }
};

const normalizeDocument = (searchResult, linksBase, issueKey) => {
  const content = searchResult?.content;
  if (!content || typeof content.id !== 'string') return null;

  const rawUrl = typeof searchResult.url === 'string'
    ? searchResult.url
    : content._links?.webui;
  const url = buildDocumentUrl(rawUrl, linksBase);

  return {
    id: content.id,
    title: typeof searchResult.title === 'string'
      ? searchResult.title
      : (typeof content.title === 'string' ? content.title : ''),
    type: typeof content.type === 'string'
      ? content.type
      : (typeof searchResult.entityType === 'string' ? searchResult.entityType : null),
    status: typeof content.status === 'string' ? content.status : null,
    space: {
      key: typeof searchResult.space?.key === 'string' ? searchResult.space.key : null,
      name: typeof searchResult.space?.name === 'string' ? searchResult.space.name : null,
    },
    lastUpdated: typeof searchResult.lastModified === 'string'
      ? searchResult.lastModified
      : (typeof content.version?.when === 'string' ? content.version.when : null),
    url,
    relatedIssueKeys: [issueKey],
  };
};

const addRelatedIssue = (document, issueKey) => {
  if (!document.relatedIssueKeys.includes(issueKey)) document.relatedIssueKeys.push(issueKey);
};

export const createConfluenceService = ({
  getConfluenceClient = () => api.asUser(),
  sleep = wait,
  log = logger,
  maxDocuments = MAX_CONFLUENCE_DOCUMENTS,
  concurrency = MAX_CONCURRENT_ISSUE_SEARCHES,
} = {}) => {
  const requestPage = async (cql, cursor) => {
    const params = new URLSearchParams({ cql, limit: String(PAGE_SIZE) });
    if (cursor) params.set('cursor', cursor);

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      log.info('CONFLUENCE_API_REQUEST', { pageSize: PAGE_SIZE, attempt: attempt + 1 });
      let response;
      try {
        response = await getConfluenceClient().requestConfluence(
          route`/wiki/rest/api/search?${params}`,
          { headers: { Accept: 'application/json' } },
        );
      } catch {
        if (attempt < MAX_RETRIES) {
          const delayMs = Math.min(250 * (2 ** attempt), MAX_RETRY_DELAY_MS);
          log.warn('CONFLUENCE_API_RETRY', { attempt: attempt + 1, delayMs, reason: 'network' });
          await sleep(delayMs);
          continue;
        }
        const error = new Error('CONFLUENCE_API_FAILED');
        error.code = 'CONFLUENCE_API_FAILED';
        throw error;
      }

      if (response.ok) return response.json();

      if ((response.status === 429 || response.status >= 500) && attempt < MAX_RETRIES) {
        const delayMs = getRetryDelay(response, attempt);
        log.warn('CONFLUENCE_API_RETRY', { status: response.status, attempt: attempt + 1, delayMs });
        await sleep(delayMs);
        continue;
      }

      const errorCode = response.status === 429
        ? 'CONFLUENCE_RATE_LIMITED'
        : (response.status === 401 || response.status === 403
          ? 'CONFLUENCE_NOT_AUTHORIZED'
          : 'CONFLUENCE_API_FAILED');
      const error = new Error(errorCode);
      error.code = errorCode;
      throw error;
    }
    throw new Error('CONFLUENCE_API_FAILED');
  };

  const retrieveDocuments = async (issueKeys) => {
    const validIssueKeys = [];
    const documentsById = new Map();
    const errors = [];
    let hasMore = false;
    let malformedData = false;
    let nextIssueIndex = 0;

    for (const issueKey of new Set(issueKeys)) {
      if (isValidIssueKey(issueKey)) validIssueKeys.push(issueKey);
      else errors.push({ code: 'CONFLUENCE_INVALID_ISSUE_KEY' });
    }

    const searchIssue = async (issueKey) => {
      let cursor;
      const seenCursors = new Set();
      do {
        let page;
        try {
          const cql = buildIssueDocumentCql(issueKey);
          page = await requestPage(cql, cursor);
        } catch (error) {
          errors.push({ code: error.code || 'CONFLUENCE_API_FAILED', issueKey });
          return;
        }

        if (!Array.isArray(page.results)) {
          errors.push({ code: 'CONFLUENCE_MALFORMED_RESPONSE', issueKey });
          return;
        }

        for (const searchResult of page.results) {
          const document = normalizeDocument(searchResult, page._links?.base, issueKey);
          if (!document) {
            malformedData = true;
            continue;
          }

          const existingDocument = documentsById.get(document.id);
          if (existingDocument) {
            addRelatedIssue(existingDocument, issueKey);
          } else if (documentsById.size < maxDocuments) {
            documentsById.set(document.id, document);
          } else {
            hasMore = true;
          }
        }

        const nextLink = page._links?.next;
        const nextCursor = getCursor(nextLink);
        if (nextLink && !nextCursor) {
          errors.push({ code: 'CONFLUENCE_PAGINATION_INVALID', issueKey });
          return;
        }
        if (nextCursor && seenCursors.has(nextCursor)) {
          errors.push({ code: 'CONFLUENCE_PAGINATION_INVALID', issueKey });
          hasMore = true;
          return;
        }
        if (nextCursor) seenCursors.add(nextCursor);

        cursor = nextCursor || undefined;
        if (cursor && documentsById.size >= maxDocuments) {
          hasMore = true;
          return;
        }
      } while (cursor);
    };

    const worker = async () => {
      while (nextIssueIndex < validIssueKeys.length && documentsById.size < maxDocuments) {
        const issueKey = validIssueKeys[nextIssueIndex];
        nextIssueIndex += 1;
        await searchIssue(issueKey);
      }
      if (nextIssueIndex < validIssueKeys.length) hasMore = true;
    };

    const workerCount = Math.min(Math.max(1, concurrency), validIssueKeys.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    if (malformedData) errors.push({ code: 'CONFLUENCE_MALFORMED_RESULT' });
    const documents = [...documentsById.values()]
      .map((document) => ({
        ...document,
        relatedIssueKeys: document.relatedIssueKeys.sort(),
      }))
      .sort((left, right) => left.title.localeCompare(right.title));
    const partial = errors.length > 0 || hasMore;

    log.info('CONFLUENCE_RETRIEVAL_COMPLETED', {
      totalRetrieved: documents.length,
      hasMore,
      partial,
      errorCount: errors.length,
    });
    return { documents, hasMore, partial, errors };
  };

  return { retrieveDocuments };
};

export { buildDocumentUrl, getCursor, normalizeDocument };
export const confluenceService = createConfluenceService();
