// Serves the sample Next.js site with `next start` as a customer's host would, for the HTTP conformance suite.
// Test fixture only: never deployed, never published. Expects `next build` done and the environment run.sh sets.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const LOOPBACK = '127.0.0.1';
const SITE_PORT = 8787;
const CONTROL_PORT = 8788;
const RESET_PATH = '/_axgrade/test/reset';

const SITE_DIR = fileURLToPath(new URL('.', import.meta.url));

const next = createRequire(import.meta.url).resolve('next/dist/bin/next');

let site = start();

function start() {
  const child = spawn(
    process.execPath,
    [next, 'start', '--hostname', LOOPBACK, '--port', String(SITE_PORT)],
    { cwd: SITE_DIR, stdio: ['ignore', 'pipe', 'inherit'] },
  );

  child.stdout.pipe(process.stdout);

  // Ready once Next prints its banner, so no request reaches it (or the gateway) before the suite's.
  const ready = new Promise((resolve) => {
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Ready in')) {
        resolve();
      }
    });
  });

  return { child, ready };
}

async function stop({ child }) {
  child.kill('SIGTERM');
  await once(child, 'exit');
}

await site.ready;

// Constraint: Next keeps the manifest, telemetry buffer and caches in process memory, so reset restarts
// `next start` on the same build: no adapter state survives.
createServer((request, response) => {
  if (request.method !== 'POST' || request.url !== RESET_PATH) {
    response.writeHead(404).end();

    return;
  }

  void stop(site)
    .then(() => {
      site = start();

      return site.ready;
    })
    .then(
      () => response.writeHead(204).end(),
      () => response.writeHead(500).end(),
    );
}).listen(CONTROL_PORT, LOOPBACK);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    void stop(site).finally(() => process.exit());
  });
}
