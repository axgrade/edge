// Runs the Netlify edge function on Deno (site.mjs) for the HTTP conformance suite and restarts Deno on reset.
// Test fixture only: never deployed, never published.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Constraint: the fixed gateway and key the conformance CLI prints, as the site's environment variables.
const GATEWAY = 'http://127.0.0.1:4802';
const KEY = `axge_${'a'.repeat(32)}_Y29uZm9ybWFuY2UtYQ`;
const LOOPBACK = '127.0.0.1';
const CONTROL_PORT = 8889;
const RESET_PATH = '/_axgrade/test/reset';

// Constraint: the deno npm package's own launcher API finds the pinned platform binary of its optionalDependencies;
// its install script stays off.
const DENO = createRequire(import.meta.url)(
  'deno/install_api.cjs',
).runInstall();
const SITE = fileURLToPath(new URL('site.mjs', import.meta.url));

async function start() {
  const deno = spawn(
    DENO,
    [
      'run',
      '--no-lock',
      `--allow-net=${LOOPBACK}`,
      '--allow-env=AXGRADE_EDGE_KEY,AXGRADE_EDGE_GATEWAY_URL',
      SITE,
    ],
    {
      env: {
        ...process.env,
        AXGRADE_EDGE_KEY: KEY,
        AXGRADE_EDGE_GATEWAY_URL: GATEWAY,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );

  // site.mjs prints one line once Deno listens.
  await once(deno.stdout, 'data');

  return deno;
}

async function stop(deno) {
  if (deno.kill()) {
    await once(deno, 'exit');
  }
}

let site = await start();

// Constraint: an edge function cannot drop its own isolate, so reset starts a new Deno: no manifest or telemetry survives.
createServer((request, response) => {
  if (request.method !== 'POST' || request.url !== RESET_PATH) {
    response.writeHead(404).end();

    return;
  }

  void stop(site)
    .then(start)
    .then(
      (next) => {
        site = next;
        response.writeHead(204).end();
      },
      () => response.writeHead(500).end(),
    );
}).listen(CONTROL_PORT, LOOPBACK);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    void stop(site).finally(() => process.exit());
  });
}
