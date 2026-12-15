import { once } from 'node:events';
import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { buffer } from 'node:stream/consumers';
import { HTTP_RUN, LISTENING_EVENT, LOOPBACK } from './defaults.js';
import { portOf } from './server-port.js';

export interface ReceivedRequest {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export type FixtureHandler = (
  request: ReceivedRequest,
  response: ServerResponse,
) => void;

export interface FixtureServerDeps {
  handle: FixtureHandler;
}

export class FixtureServer {
  private readonly server: Server;

  constructor(private readonly deps: FixtureServerDeps) {
    this.server = createServer((incoming, response) => {
      // Constraint: a failure must close the connection, so the adapter falls back instead of the test hanging.
      this.serve(incoming, response).catch(() => {
        response.destroy();
      });
    });
  }

  async listen(port: number): Promise<void> {
    const bind = process.env[HTTP_RUN.fixtureBindVariable] ?? LOOPBACK;

    await once(this.server.listen(port, bind), LISTENING_EVENT);
  }

  url(): string {
    return `http://${LOOPBACK}:${String(portOf(this.server))}`;
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();

    await new Promise<void>((resolve) => {
      this.server.close(() => {
        resolve();
      });
    });
  }

  private async serve(
    incoming: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    const { method, url, headers } = incoming;

    if (method === undefined || url === undefined) {
      throw new Error('a server request always carries a method and a URL');
    }

    this.deps.handle(
      { method, path: url, headers, body: await buffer(incoming) },
      response,
    );
  }
}
