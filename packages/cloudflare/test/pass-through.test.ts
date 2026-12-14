import { describe, expect, it } from 'vitest';
import { DOCS_PATH } from './support/fixtures.js';
import {
  createWorkerHarness,
  markdownRequest,
  siteRequest,
} from './support/worker-harness.js';

const GZIP_BYTES = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0x01, 0x02, 0x03]);

function streamedOrigin(): Promise<Response> {
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(GZIP_BYTES);
      controller.close();
    },
  });

  return Promise.resolve(
    new Response(body, {
      headers: {
        'content-type': 'text/html',
        'content-length': String(GZIP_BYTES.byteLength),
        'content-encoding': 'gzip',
      },
    }),
  );
}

describe('pass-through and HEAD', () => {
  it('answers a HEAD markdown request with no body and the headers of GET', async () => {
    const harness = createWorkerHarness();

    const get = await harness.serve(markdownRequest(DOCS_PATH));

    const head = await harness.serve(
      siteRequest(DOCS_PATH, {
        method: 'HEAD',
        headers: { accept: 'text/markdown' },
      }),
    );

    expect(await head.text()).toBe('');
    expect([...head.headers]).toEqual([...get.headers]);
  });

  it.each(['/shop/cart', DOCS_PATH])(
    'keeps Content-Length, Content-Encoding and the bytes of a streamed origin body on %s',
    async (path) => {
      const harness = createWorkerHarness();

      harness.network.answerFromOrigin(streamedOrigin);

      const response = await harness.serve(siteRequest(path));

      expect(response.headers.get('content-length')).toBe('7');
      expect(response.headers.get('content-encoding')).toBe('gzip');
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(GZIP_BYTES);
    },
  );
});
