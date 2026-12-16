// Serves the Worker release bundle on workerd (through Miniflare, the engine of `wrangler dev`) as a zone
// would, for the HTTP conformance suite. Test fixture only: never deployed, never published.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fetch, Miniflare, Request } from 'miniflare';

// Constraint: the fixed origin, gateway and key the conformance CLI prints.
const ORIGIN = 'http://127.0.0.1:4801';
const GATEWAY = 'http://127.0.0.1:4802';
const KEY = `axge_${'a'.repeat(32)}_Y29uZm9ybWFuY2UtYQ`;
const LOOPBACK = '127.0.0.1';
const SITE_PORT = 8787;
const CONTROL_PORT = 8788;
const RESET_PATH = '/_axgrade/test/reset';

// Constraint: the bundle customers download from the release, built by `pnpm build`.
const BUNDLE = readFileSync(
  new URL(
    '../../packages/cloudflare/dist/bundle/axgrade-worker.js',
    import.meta.url,
  ),
  'utf8',
);

const options = {
  host: LOOPBACK,
  port: SITE_PORT,
  workers: [
    {
      config: {
        name: 'axgrade-edge',
        compatibilityDate: '2026-12-01',
        manifest: {
          mainModule: 'axgrade-worker.js',
          modules: { 'axgrade-worker.js': { type: 'esm', contents: BUNDLE } },
        },
        env: {
          AXGRADE_EDGE_KEY: { type: 'text', value: KEY },
          AXGRADE_EDGE_GATEWAY_URL: { type: 'text', value: GATEWAY },
        },
      },
      dev: {
        cacheAPI: true,
        // Constraint: on a zone, the Worker's fetch(request) to its own host goes on to the origin, which relays
        // redirects instead of following them (Node's fetch follows by default); anything else leaves as is.
        outboundService: {
          type: 'fetcher',
          handler: (request) => {
            const url = new URL(request.url);

            return url.host === `${LOOPBACK}:${String(SITE_PORT)}`
              ? fetch(
                  new Request(`${ORIGIN}${url.pathname}${url.search}`, request),
                  {
                    redirect: 'manual',
                  },
                )
              : fetch(request);
          },
        },
      },
    },
  ],
};

let worker = new Miniflare(options);

await worker.ready;

// Constraint: a Worker cannot drop its own isolate, so reset starts a new workerd: no manifest, telemetry or cache survives.
createServer((request, response) => {
  if (request.method !== 'POST' || request.url !== RESET_PATH) {
    response.writeHead(404).end();

    return;
  }

  void worker
    .dispose()
    .then(() => {
      worker = new Miniflare(options);

      return worker.ready;
    })
    .then(
      () => response.writeHead(204).end(),
      () => response.writeHead(500).end(),
    );
}).listen(CONTROL_PORT, LOOPBACK);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    void worker.dispose().finally(() => process.exit());
  });
}
