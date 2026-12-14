import { describe, expect, it } from 'vitest';
import { prefersMarkdown } from '../src/web/accept.js';
import { type RequestPath, requestPathOf } from '../src/web/request-path.js';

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

describe('requestPathOf', () => {
  it.each([
    ['/docs/a', { htmlPath: '/docs/a', isMarkdownTwin: false }],
    ['/docs/a/', { htmlPath: '/docs/a', isMarkdownTwin: false }],
    ['/docs/a.md', { htmlPath: '/docs/a', isMarkdownTwin: true }],
    ['/index.md', { htmlPath: '/', isMarkdownTwin: true }],
    ['/', { htmlPath: '/', isMarkdownTwin: false }],
    ['/.md', { htmlPath: '/.md', isMarkdownTwin: false }],
  ] satisfies [string, RequestPath][])('maps %j', (path, expected) => {
    expect(requestPathOf(new URL(`https://shop.example${path}`))).toEqual(
      expected,
    );
  });
});
