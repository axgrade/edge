import { describe, expect, it } from 'vitest';
import { pathTemplateOf } from '../src/web/path-template.js';

const TEMPLATE_SYNTAX = /^\/[^\s?#]{0,511}$/;

describe('path template', () => {
  it('keeps a path of words as it is', () => {
    expect(pathTemplateOf('/docs/getting-started')).toBe(
      '/docs/getting-started',
    );
  });

  it('turns an all-digit segment into :n', () => {
    expect(pathTemplateOf('/orders/12345/items/7')).toBe('/orders/:n/items/:n');
  });

  it('turns a UUID or 16 or more hex characters into :id', () => {
    expect(
      pathTemplateOf(
        '/users/3F2504E0-4F89-11D3-9A0C-0305E82C3301/files/0123456789abcdef',
      ),
    ).toBe('/users/:id/files/:id');
  });

  it('keeps short hex and mixed segments', () => {
    expect(pathTemplateOf('/colors/beef/v2')).toBe('/colors/beef/v2');
  });

  it('caps the template at 512 characters and matches the collector syntax', () => {
    const template = pathTemplateOf(`/${'x'.repeat(600)}`);

    expect(template).toHaveLength(512);
    expect(template).toMatch(TEMPLATE_SYNTAX);
  });
});
