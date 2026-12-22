import { describe, expect, it, vi } from 'vitest';
import { checkOrigin, type FetchOrigin } from '../src/origin-check.js';

describe('origin check timeout', () => {
  // Constraint: Node's Request holds its signal weakly, so a timeout set on the Request is lost once it is collected.
  it('gives fetch itself the timeout, so a silent site never holds the visitor', async () => {
    const fetchOrigin = vi.fn<FetchOrigin>(() =>
      Promise.resolve(new Response(null, { status: 404 })),
    );

    await checkOrigin(
      new Request('https://shop.example.test/llms.txt'),
      fetchOrigin,
    );

    const [init] = fetchOrigin.mock.calls.map(([, options]) => options);

    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
});
