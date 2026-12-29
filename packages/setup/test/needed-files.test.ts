import { describe, expect, it } from 'vitest';
import { listNeededFiles } from '../src/index.js';

describe('listNeededFiles', () => {
  it('names the files of each site and one route file, and nothing else', () => {
    const needed = [
      'package.json',
      'apps/shop/package.json',
      'apps/shop/next.config.mjs',
      'apps/shop/tsconfig.json',
      'apps/shop/src/middleware.ts',
      'apps/shop/src/app/page.tsx',
    ];

    const tree = [
      ...needed,
      '.env',
      'README.md',
      'apps/shop/.env.local',
      'apps/shop/src/app/cart/page.tsx',
      'apps/shop/src/app/icon.png',
      'apps/shop/src/lib/middleware.ts',
      'node_modules/next/package.json',
    ];

    expect(listNeededFiles(tree)).toEqual(needed);
  });
});
