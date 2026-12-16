const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]*-[0-9]+$/;

export const isValidIssueKey = (issueKey) =>
  typeof issueKey === 'string' && ISSUE_KEY_PATTERN.test(issueKey);

export const buildIssueDocumentCql = (issueKey) => {
  if (!isValidIssueKey(issueKey)) {
    throw new Error('INVALID_ISSUE_KEY');
  }

  // CQL uses an escaped quoted phrase so a key is matched as one phrase.
  const exactPhrase = `\\"${issueKey}\\"`;
  return `type IN (page, blogpost) AND text ~ "${exactPhrase}"`;
};
