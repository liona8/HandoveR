import Resolver from '@forge/resolver';

const resolver = new Resolver();

// Preserve the existing UI functionality without
// logging potentially sensitive employee information.
resolver.define('getText', () => {
  return 'Hello, world!';
});

export const handler = resolver.getDefinitions();
