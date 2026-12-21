// Serves the Vercel middleware on the Edge Runtime (the `edge-runtime` package of `vercel dev`) as a Vercel project
// would, for the HTTP conformance suite. Test fixture only: never deployed, never published.
import { fork } from 'node:child_process';
import { createServer, request as originRequest } from 'node:http';
import { EdgeRuntime } from 'edge-runtime';
import { rolldown } from 'rolldown';

// Constraint: the fixed origin, gateway and key the conformance CLI prints.
const ORIGIN = 'http://127.0.0.1:4801';
const GATEWAY = 'http://127.0.0.1:4802';
const KEY = `axge_${'a'.repeat(32)}_Y29uZm9ybWFuY2UtYQ`;
const LOOPBACK = '127.0.0.1';
const SITE_PORT = 8787;
const CONTROL_PORT = 8788;
const RESET_PATH = '/_axgrade/test/reset';
const SITE_ROLE = 'site';
const READY = 'ready';

// Constraint: Vercel continues to the deployment when the middleware answers with x-middleware-next (next()).
const CONTINUE_HEADER = 'x-middleware-next';
const MIDDLEWARE_PREFIX = 'x-middleware-';
// Constraint: Vercel never copies these from a continuing middleware answer (vercel dev, server.ts).
const SKIPPED_HEADERS = new Set([
  'content-type',
  'date',
  'connection',
  'content-length',
  'transfer-encoding',
]);
// Constraint: Vercel sets the visitor's address here and overwrites any value sent.
const CLIENT_IP_HEADER = 'x-real-ip';
const BODYLESS_METHODS = new Set(['GET', 'HEAD']);

if (process.argv[2] === SITE_ROLE) {
  await serveSite();
} else {
  await serveControl();
}

// Constraint: the Edge Runtime cannot drop its own context or pending timers, so reset starts a new process:
// no manifest, telemetry buffer, cache or retry survives.
async function serveControl() {
  let site = await startSite();

  createServer((request, response) => {
    if (request.method !== 'POST' || request.url !== RESET_PATH) {
      response.writeHead(404).end();

      return;
    }

    void stopSite(site)
      .then(startSite)
      .then(
        (started) => {
          site = started;
          response.writeHead(204).end();
        },
        () => response.writeHead(500).end(),
      );
  }).listen(CONTROL_PORT, LOOPBACK);

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      void stopSite(site).finally(() => process.exit());
    });
  }
}

function startSite() {
  const site = fork(new URL(import.meta.url), [SITE_ROLE]);

  return new Promise((resolve, reject) => {
    site.once('message', () => resolve(site));
    site.once('exit', reject);
  });
}

function stopSite(site) {
  return new Promise((resolve) => {
    site.once('exit', resolve);
    site.kill();
  });
}

async function serveSite() {
  // Constraint: the site never outlives the control process that resets it.
  process.once('disconnect', () => process.exit());

  // Constraint: Vercel bundles middleware.ts with its imports into one script for the Edge Runtime; the package
  // resolves to its published entry (dist), as in a customer's project.
  const bundle = await rolldown({
    input: new URL('middleware.mjs', import.meta.url).pathname,
    platform: 'browser',
    resolve: {
      conditionNames: ['edge-light', 'worker', 'browser', 'import', 'default'],
    },
  });
  const {
    output: [chunk],
  } = await bundle.generate({
    format: 'iife',
    name: 'middleware',
    exports: 'named',
  });

  await bundle.close();

  const runtime = new EdgeRuntime({
    // Constraint: Vercel exposes the project's environment variables as process.env in the Edge Runtime.
    extend: (context) =>
      Object.assign(context, {
        process: {
          env: { AXGRADE_EDGE_KEY: KEY, AXGRADE_EDGE_GATEWAY_URL: GATEWAY },
        },
      }),
  });

  runtime.evaluate(chunk.code);
  // Constraint: Vercel calls the default export with the request and a context whose waitUntil outlives the answer.
  runtime.evaluate(`addEventListener('fetch', (event) => {
    event.respondWith(middleware.default(event.request, { waitUntil: (work) => event.waitUntil(work) }));
  });`);

  createServer((incoming, outgoing) => {
    void serveVisit(runtime, incoming, outgoing).catch(() => {
      outgoing.destroy();
    });
  }).listen(SITE_PORT, LOOPBACK, () => {
    process.send(READY);
  });
}

async function serveVisit(runtime, incoming, outgoing) {
  const sent = pairsOf(incoming.rawHeaders).filter(
    ([name]) => name.toLowerCase() !== CLIENT_IP_HEADER,
  );
  const headers = [...sent, [CLIENT_IP_HEADER, incoming.socket.remoteAddress]];
  const body = BODYLESS_METHODS.has(incoming.method)
    ? undefined
    : Buffer.concat(await incoming.toArray());

  const answer = await runtime.dispatchFetch(
    `http://${LOOPBACK}:${String(SITE_PORT)}${incoming.url}`,
    { method: incoming.method, headers, body },
  );

  if (!answer.headers.has(CONTINUE_HEADER)) {
    outgoing.writeHead(
      answer.status,
      answer.statusText,
      [...answer.headers].flat(),
    );
    // Constraint: Vercel streams a middleware's own answer (an MCP event stream stays open), never buffers it.
    await streamTo(outgoing, answer.body);

    return;
  }

  serveOrigin(incoming, outgoing, {
    headers,
    body,
    continued: continuedHeaders(answer),
  });
}

// Constraint: models Vercel's continuation (vercel dev, server.ts): every middleware header except the skipped
// ones is set on the request to the deployment and on its response, where the deployment's own headers win.
function continuedHeaders(answer) {
  return [...answer.headers].filter(
    ([name]) =>
      !name.startsWith(MIDDLEWARE_PREFIX) && !SKIPPED_HEADERS.has(name),
  );
}

function serveOrigin(incoming, outgoing, { headers, body, continued }) {
  const continuedNames = new Set(continued.map(([name]) => name));
  const forwarded = [
    ...headers.filter(([name]) => !continuedNames.has(name.toLowerCase())),
    ...continued,
  ];

  // Constraint: the deployment answers as it is, redirects included, streamed byte for byte.
  // Constraint: the request target is origin-form (/path?query); the constant ORIGIN/ prefix pins the host.
  originRequest(
    `${ORIGIN}/${incoming.url.slice(1)}`,
    { method: incoming.method, headers: forwarded.flat() },
    (origin) => {
      const own = new Set(
        pairsOf(origin.rawHeaders).map(([name]) => name.toLowerCase()),
      );
      const added = continued.filter(([name]) => !own.has(name));

      outgoing.writeHead(origin.statusCode, origin.statusMessage, [
        ...origin.rawHeaders,
        ...added.flat(),
      ]);
      origin.pipe(outgoing);
    },
  )
    .once('error', () => outgoing.destroy())
    .end(body);
}

async function streamTo(outgoing, body) {
  const reader = body?.getReader();

  outgoing.once('close', () => {
    void reader?.cancel().catch(() => undefined);
  });

  for (;;) {
    const chunk = await reader?.read();

    if (chunk === undefined || chunk.done) {
      break;
    }

    outgoing.write(chunk.value);
  }

  outgoing.end();
}

function pairsOf(raw) {
  return raw.flatMap((text, index) =>
    index % 2 === 0 ? [[text, raw[index + 1]]] : [],
  );
}
