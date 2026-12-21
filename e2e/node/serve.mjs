// Serves a site on Node with the AxGrade middleware of one framework, as a customer would mount it, for the
// HTTP conformance suite. Usage: node serve.mjs express|koa|fastify. Test fixture only: never deployed, never published.
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { pipeline } from 'node:stream';
import { finished } from 'node:stream/promises';
import { axgrade, axgradeFastify, axgradeKoa } from '@axgrade/edge-node';
import express from 'express';
import Fastify from 'fastify';
import Koa from 'koa';

// Constraint: the fixed origin, gateway and key the conformance CLI prints.
const ORIGIN = 'http://127.0.0.1:4801';
const GATEWAY = 'http://127.0.0.1:4802';
const KEY = `axge_${'a'.repeat(32)}_Y29uZm9ybWFuY2UtYQ`;
const LOOPBACK = '127.0.0.1';
const SITE_PORT = 8787;
const CONTROL_PORT = 8788;
const RESET_PATH = '/_axgrade/test/reset';
const CATCH_ALL = '/*';
const ANY_CONTENT_TYPE = '*';
const IGNORE_FAILURE = () => undefined;

const options = { gatewayUrl: GATEWAY, key: KEY };

// The site's own answer: relays what the origin sent, redirects included, as a reverse proxy to the origin does.
function origin(incoming, native) {
  // Constraint: the request target is origin-form (/path?query); the constant ORIGIN/ prefix pins the host.
  const upstream = request(
    `${ORIGIN}/${String(incoming.url).slice(1)}`,
    { method: incoming.method, headers: incoming.headers },
    (answer) => {
      for (const [name, header] of Object.entries(answer.headers)) {
        native.setHeader(name, header);
      }

      native.writeHead(answer.statusCode);
      pipeline(answer, native, IGNORE_FAILURE);
    },
  );

  pipeline(incoming, upstream, IGNORE_FAILURE);
}

async function listening(server) {
  server.listen(SITE_PORT, LOOPBACK);
  await once(server, 'listening');

  return {
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

// Constraint: each framework trusts the proxy setting the README names, so the client IP is the one the suite sends.
const STARTERS = {
  express: () => {
    const app = express();

    app.disable('x-powered-by');
    app.set('trust proxy', true);
    app.use(axgrade(options));
    app.use((request, response) => origin(request, response));

    return listening(createServer(app));
  },
  koa: () => {
    const app = new Koa();

    app.proxy = true;
    app.use(axgradeKoa(options));
    app.use((context) => {
      // Order: Koa starts every response at 404; an app writing to the raw response sets its status first.
      context.status = 200;
      origin(context.req, context.res);

      return finished(context.res);
    });

    return listening(createServer(app.callback()));
  },
  fastify: async () => {
    const app = Fastify({ trustProxy: true });

    // Order: no body parser, so uploads reach the origin as the untouched stream.
    app.removeAllContentTypeParsers();
    app.addContentTypeParser(ANY_CONTENT_TYPE, () => Promise.resolve());
    await app.register(axgradeFastify(options));
    app.all(CATCH_ALL, (request, reply) => {
      reply.hijack();
      origin(request.raw, reply.raw);
    });
    await app.listen({ port: SITE_PORT, host: LOOPBACK });

    return { close: () => app.close() };
  },
};

const start = STARTERS[process.argv[2]];

if (!start) {
  throw new Error('Usage: node serve.mjs express|koa|fastify');
}

let site = await start();

// Constraint: a new server runs a new middleware: no manifest, telemetry buffer or cached representation survives.
createServer((incoming, response) => {
  if (incoming.method !== 'POST' || incoming.url !== RESET_PATH) {
    response.writeHead(404).end();

    return;
  }

  void site
    .close()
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
    void site.close().finally(() => process.exit());
  });
}
