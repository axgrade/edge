// Runs the two Workers as the README says (wrangler dev) with a stand-in for the AxGrade gateway, and checks that the
// edge Worker answers markdown for an approved page and MCP, and leaves everything else as the site sent it.
// Run with `pnpm test` in this folder, after building the workspace packages. Local only, not in CI.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const FOLDER = fileURLToPath(new URL('..', import.meta.url));
const SITE = 'http://127.0.0.1:8788';
const EDGE = 'http://127.0.0.1:8787';
const GATEWAY_PORT = 8789;
const READY_ATTEMPTS = 60;
const READY_DELAY_MS = 500;

const PAGE = '/products/summit-down-jacket';
const MARKDOWN = '# Summit Down Jacket\n\nUSD 249.00\n';
const INSTALLATION = 'example-installation';
const GENERATION = 'example-generation';
const MCP_ANSWER = '{"jsonrpc":"2.0","id":1,"result":{}}';
const pageHash = createHash('sha256').update(PAGE).digest('hex');

const MANIFEST = {
  contractVersion: 'edge-manifest/1',
  installationId: INSTALLATION,
  generationId: GENERATION,
  approvedPrefixes: [],
  pathHashes: [pageHash],
  ttlSeconds: 60,
  staleWindowSeconds: 60,
  classifiedAgentOptIn: [],
  operatorDirectoryVersion: 'none',
  files: [],
  mcpUrl: `http://127.0.0.1:${String(GATEWAY_PORT)}/mcp/example`,
  stepAside: { quotaExhausted: false, renewsAt: null },
};

const gateway = createServer((request, response) => {
  const { pathname } = new URL(request.url, SITE);

  if (pathname === '/v1/edge/manifest') {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(MANIFEST));
  } else if (pathname === `/v1/edge/representations/${pageHash}`) {
    response.setHeader('content-type', 'text/markdown; charset=utf-8');
    response.setHeader('x-axgrade-installation', INSTALLATION);
    response.setHeader('x-axgrade-generation', GENERATION);
    response.end(MARKDOWN);
  } else if (pathname === '/mcp/example') {
    response.setHeader('content-type', 'application/json');
    response.end(MCP_ANSWER);
  } else {
    response.writeHead(404).end();
  }
});

const workers = [];

const startWorker = async (script, url, args = []) => {
  // Constraint: pnpm starts wrangler as a child, so each script gets its own process group and is stopped as one.
  const worker = spawn('pnpm', ['run', script, ...args], {
    cwd: FOLDER,
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  workers.push(worker);

  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt += 1) {
    try {
      await fetch(url);

      return;
    } catch {
      await delay(READY_DELAY_MS);
    }
  }
  throw new Error(`wrangler dev did not answer on ${url}`);
};

const read = async (url, init) => {
  const response = await fetch(url, init);

  return { status: response.status, body: await response.text() };
};

before(async () => {
  gateway.listen(GATEWAY_PORT, '127.0.0.1');
  await once(gateway, 'listening');
  await startWorker('dev:site', SITE);
  await startWorker('dev', EDGE, [
    '--var',
    'AXGRADE_EDGE_KEY:example-key-for-the-local-gateway',
    '--var',
    `AXGRADE_EDGE_GATEWAY_URL:http://127.0.0.1:${String(GATEWAY_PORT)}`,
  ]);
});

after(async () => {
  for (const worker of workers) {
    if (worker.exitCode === null) {
      process.kill(-worker.pid, 'SIGTERM');
      await once(worker, 'exit');
    }
  }
  gateway.close();
  gateway.closeAllConnections();
});

describe('the example Worker', () => {
  it('answers markdown for an approved page when it is asked for', async () => {
    const response = await fetch(`${EDGE}${PAGE}`, {
      headers: { accept: 'text/markdown' },
    });

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/markdown/);
    assert.equal(await response.text(), MARKDOWN);
  });

  it('answers markdown at the .md twin', async () => {
    assert.equal((await read(`${EDGE}${PAGE}.md`)).body, MARKDOWN);
  });

  it('keeps the HTML of the approved page and names its twin', async () => {
    const response = await fetch(`${EDGE}${PAGE}`, {
      headers: { accept: 'text/html' },
    });

    assert.match(response.headers.get('link'), /summit-down-jacket\.md/);
    assert.match(await response.text(), /<h1>Summit Down Jacket<\/h1>/);
  });

  it('answers MCP on the site, which refuses every POST itself', async () => {
    const init = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
    };

    assert.equal((await read(`${SITE}/mcp`, init)).status, 405);
    assert.deepEqual(await read(`${EDGE}/mcp`, init), {
      status: 200,
      body: MCP_ANSWER,
    });
  });

  for (const path of ['/', '/about', '/no-such-page']) {
    it(`leaves ${path} as the site sent it`, async () => {
      const init = { headers: { accept: 'text/markdown' } };

      assert.deepEqual(
        await read(`${EDGE}${path}`, init),
        await read(`${SITE}${path}`, init),
      );
    });
  }
});
