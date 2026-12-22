import { NextResponse } from 'next/server.js';
import { describe, expect, it, vi } from 'vitest';
import { hostWith, visit } from './support/fixtures.js';

const ORIGIN_CHECK = { 'x-axgrade-origin-check': '1' };
const MIDDLEWARE_NEXT = 'x-middleware-next';

describe('discovery files without route handlers', () => {
  it('lets its own origin check reach the site with the customer answer, without asking the core', async () => {
    const fetchOrigin = vi.fn();

    const { request, event } = visit('/llms.txt', {
      method: 'HEAD',
      headers: ORIGIN_CHECK,
    });

    const response = await hostWith({ fetchOrigin }).handle(request, event);

    expect(response.headers.get(MIDDLEWARE_NEXT)).toBe('1');
    expect(fetchOrigin).not.toHaveBeenCalled();
  });

  it.each(['/openapi.json', '/robots.txt', '/sitemap.xml', '/AGENTS.md'])(
    'checks the origin before serving %s, a root discovery file of the manifest',
    async (path) => {
      const fetchOrigin = vi.fn(() =>
        Promise.resolve(new Response(null, { status: 200 })),
      );

      const { request, event } = visit(path, { headers: {} });

      await hostWith({ fetchOrigin }).handle(request, event);

      expect(fetchOrigin).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'HEAD' }),
        expect.objectContaining({}),
      );
    },
  );

  it('checks the origin with the query a scanner appended to a discovery file', async () => {
    const fetchOrigin = vi.fn((request: Request) =>
      Promise.resolve(new Response(request.url, { status: 200 })),
    );

    const { request, event } = visit('/llms.txt?x=123', { headers: {} });

    await hostWith({ fetchOrigin }).handle(request, event);

    expect(fetchOrigin).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'HEAD' }),
      expect.objectContaining({}),
    );
  });

  it('continues to the site when the origin check fails', async () => {
    const { request, event } = visit('/llms.txt', { headers: {} });

    const response = await hostWith({
      middleware: () => NextResponse.next(),
    }).handle(request, event);

    expect(response.headers.get(MIDDLEWARE_NEXT)).toBe('1');
    expect(response.status).toBe(200);
  });
});
