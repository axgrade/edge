import { describe, expect, it } from 'vitest';
import { emittedImports } from './support/emitted-imports.js';

describe('security', () => {
  it('emits no runtime import of the Netlify SDK, which is used for types only', () => {
    const imports = emittedImports();

    expect(imports).toContain('@axgrade/edge-core');
    expect(imports).not.toContain('@netlify/edge-functions');
  });
});
