import { describe, expect, it } from 'vitest';
import { emittedImports } from './support/emitted-imports.js';

describe('security', () => {
  it('imports only the middleware entry of the Vercel SDK, not its root with OIDC and exec helpers', () => {
    const vercelImports = emittedImports().filter((name) =>
      name.startsWith('@vercel/'),
    );

    expect(vercelImports).toEqual(['@vercel/functions/middleware']);
  });
});
