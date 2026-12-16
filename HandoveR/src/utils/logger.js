/**
 * Emit one structured log record per backend event. Callers pass only the
 * non-sensitive fields that are useful for tracing the retrieval flow.
 */
export const logger = {
  info(event, details = {}) {
    console.info(JSON.stringify({ level: 'info', event, ...details }));
  },
  warn(event, details = {}) {
    console.warn(JSON.stringify({ level: 'warn', event, ...details }));
  },
  error(event, details = {}) {
    console.error(JSON.stringify({ level: 'error', event, ...details }));
  },
};
