import { finished } from 'node:stream/promises';
import express from 'express';
import Fastify from 'fastify';
import Koa from 'koa';
import {
  axgrade,
  axgradeFastify,
  axgradeKoa,
  type NodeEdgeOptions,
} from '../../src/index.js';
import { LOOPBACK } from './fixtures.js';
import { runningHost, type RunningHost } from './host-server.js';
import { type OriginHandler } from './origin.js';

export interface HostSetup {
  options: NodeEdgeOptions;
  origin: OriginHandler;
  trustProxy?: boolean;
  logs?: string[];
}

export type HostStarter = (setup: HostSetup) => Promise<RunningHost>;

const CATCH_ALL = '/*';
const ANY_CONTENT_TYPE = '*';

export const startExpress: HostStarter = ({
  options,
  origin,
  trustProxy = true,
}) => {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.use(axgrade(options));

  app.use((request, response) => {
    origin({ incoming: request, native: response });
  });

  return runningHost(app.listen(0, LOOPBACK));
};

export const startKoa: HostStarter = ({
  options,
  origin,
  trustProxy = true,
}) => {
  const app = new Koa();

  app.proxy = trustProxy;
  app.use(axgradeKoa(options));

  app.use((context) => {
    // Order: Koa starts every response at 404; an app writing to the raw response sets its status first.
    Object.assign(context, { status: 200 });
    origin({ incoming: context.req, native: context.res });

    return finished(context.res);
  });

  return runningHost(app.listen(0, LOOPBACK));
};

export const startFastify: HostStarter = async ({
  options,
  origin,
  trustProxy = true,
  logs = [],
}) => {
  const app = Fastify({
    trustProxy,
    logger: {
      level: 'warn',
      stream: {
        write: (line: string) => {
          logs.push(line);
        },
      },
    },
  });

  // Order: no body parser, so uploads reach the origin as the untouched stream.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(ANY_CONTENT_TYPE, () => Promise.resolve());
  await app.register(axgradeFastify(options));

  app.all(CATCH_ALL, (request, reply) => {
    reply.hijack();
    origin({ incoming: request.raw, native: reply.raw });
  });

  const url = await app.listen({ port: 0, host: LOOPBACK });

  return { url, close: () => app.close() };
};
