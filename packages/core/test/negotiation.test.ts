import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { namesMarkdown, prefersMarkdown } from '../src/web/accept.js';
import { type RequestPath, requestPathOf } from '../src/web/request-path.js';

// Constraint: enough slashes that a backtracking trailing-slash regex outlasts the test timeout.
const MANY_SLASHES = '/'.repeat(100_000);

describe('prefersMarkdown', () => {
  it.each([
    'text/markdown',
    'text/markdown, text/html;q=0.9',
    'text/html;q=0.5, text/markdown',
    'text/markdown;q=0.9, */*;q=0.1',
    'text/*, text/html;q=0.1',
  ])('is true for %j', (accept) => {
    expect(prefersMarkdown(accept)).toBe(true);
  });

  it.each([
    '',
    '*/*',
    'text/html',
    'text/html, text/markdown',
    'text/markdown;q=0.5, text/html',
    'text/markdown;q=0',
    'text/html, application/xhtml+xml, */*;q=0.8',
  ])('is false for %j', (accept) => {
    expect(prefersMarkdown(accept)).toBe(false);
  });
});

describe('namesMarkdown', () => {
  it.each(['text/markdown', 'text/html, text/markdown;q=0.1', 'TEXT/MARKDOWN'])(
    'is true for %j',
    (accept) => {
      expect(namesMarkdown(accept)).toBe(true);
    },
  );

  it.each(['', '*/*', 'text/*', 'text/html, */*;q=0.8', 'text/markdown;q=0'])(
    'is false for %j',
    (accept) => {
      expect(namesMarkdown(accept)).toBe(false);
    },
  );
});

describe('requestPathOf', () => {
  it.each([
    ['/docs/a', { htmlPath: '/docs/a', isMarkdownTwin: false }],
    ['/docs/a/', { htmlPath: '/docs/a', isMarkdownTwin: false }],
    ['/docs/a///', { htmlPath: '/docs/a', isMarkdownTwin: false }],
    ['///', { htmlPath: '/', isMarkdownTwin: false }],
    ['/docs/a.md', { htmlPath: '/docs/a', isMarkdownTwin: true }],
    ['/index.md', { htmlPath: '/', isMarkdownTwin: true }],
    ['/', { htmlPath: '/', isMarkdownTwin: false }],
    ['/.md', { htmlPath: '/.md', isMarkdownTwin: false }],
  ] satisfies [string, RequestPath][])('maps %j', (path, expected) => {
    expect(requestPathOf(new URL(`https://shop.example${path}`))).toEqual(
      expected,
    );
  });

  it('maps any URL path to an HTML path that starts with / and has no trailing slash', () => {
    fc.assert(
      fc.property(fc.webPath(), (path) => {
        const { htmlPath } = requestPathOf(
          new URL(`https://shop.example${path}`),
        );

        expect(htmlPath.startsWith('/')).toBe(true);
        expect(htmlPath === '/' || !htmlPath.endsWith('/')).toBe(true);
      }),
    );
  });

  it('maps a path of many inner slashes in linear time', () => {
    const path = `${MANY_SLASHES}docs`;

    const requestPath = requestPathOf(new URL(`https://shop.example${path}`));

    expect(requestPath).toEqual({
      htmlPath: path,
      isMarkdownTwin: false,
    } satisfies RequestPath);
  });
});
