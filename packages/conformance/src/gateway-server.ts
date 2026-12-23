import { type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import { GATEWAY_PATH, HEADER } from './contract.js';
import { GatewayDelivery } from './enums/gateway-delivery.enum.js';
import { type FakeGateway } from './fake-gateway.js';
import { FixtureServer, type ReceivedRequest } from './fixture-server.js';

// Constraint: past the core's manifestWaitMs (300 ms) and well within its discoveryTimeoutMs (1500 ms).
export const SLOW_MANIFEST_MS = 800;

export interface GatewayCall {
  url: URL;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface GatewayServerDeps {
  gateway: FakeGateway;
}

export interface HeldExchange {
  request: ReceivedRequest;
  response: ServerResponse;
}

export interface CallWaiter {
  pathname: string;
  count: number;
  resolve: () => void;
}

export class GatewayServer {
  private readonly requests: ReceivedRequest[] = [];
  private readonly held = new Set<HeldExchange>();
  private readonly waiters = new Set<CallWaiter>();
  private server = this.createServer();

  constructor(private readonly deps: GatewayServerDeps) {}

  start(port: number): Promise<void> {
    return this.server.listen(port);
  }

  async moveToNewPort(): Promise<void> {
    const previous = this.server;

    // Order: the new server listens before the old one closes, so the system never gives it the same port.
    this.server = this.createServer();
    await this.server.listen(0);
    this.reset();
    await previous.close();
    this.reset();
  }

  url(): string {
    return this.server.url();
  }

  calls(): GatewayCall[] {
    return this.requests.map(({ path, headers, body }) => ({
      url: new URL(path, this.url()),
      headers,
      body: body.toString(),
    }));
  }

  callsTo(pathname: string): GatewayCall[] {
    return this.calls().filter(({ url }) => url.pathname === pathname);
  }

  untilCalls(pathname: string, count: number): Promise<void> {
    return new Promise((resolve) => {
      this.waiters.add({ pathname, count, resolve });
      this.wakeWaiters();
    });
  }

  representationHashesAsked(): string[] {
    return this.calls()
      .map(({ url }) => url.pathname)
      .filter((pathname) => pathname.startsWith(GATEWAY_PATH.representations))
      .map((pathname) => pathname.slice(GATEWAY_PATH.representations.length));
  }

  reset(): void {
    this.requests.length = 0;

    for (const { response } of this.held) {
      response.socket?.destroy();
    }

    this.held.clear();
    this.waiters.clear();
  }

  async close(): Promise<void> {
    this.reset();
    await this.server.close();
  }

  private createServer(): FixtureServer {
    return new FixtureServer({
      handle: (request, response) => {
        this.serve(request, response);
      },
    });
  }

  private serve(request: ReceivedRequest, response: ServerResponse): void {
    this.requests.push(request);
    this.wakeWaiters();

    switch (this.deps.gateway.delivery(request)) {
      case GatewayDelivery.Drop:
        response.socket?.destroy();

        return;
      case GatewayDelivery.Hold:
        this.held.add({ request, response });

        return;
      case GatewayDelivery.Delay:
        this.delay({ request, response });

        return;
      case GatewayDelivery.Send:
        this.send({ request, response });
    }
  }

  private delay(exchange: HeldExchange): void {
    this.held.add(exchange);

    // Constraint: a reset before the delay ends destroys the exchange, so it is never answered.
    setTimeout(() => {
      if (this.held.delete(exchange)) {
        this.send(exchange);
      }
    }, SLOW_MANIFEST_MS);
  }

  private send({ request, response }: HeldExchange): void {
    const { status, contentType, body, identity, etag, headers, staysOpen } =
      this.deps.gateway.answer(request);

    response.writeHead(status, {
      ...headers,
      [HEADER.contentType]: contentType,
      ...(etag && { [HEADER.etag]: etag }),
      ...(identity && {
        [HEADER.installation]: identity.installationId,
        [HEADER.generation]: identity.generationId,
      }),
    });

    if (staysOpen === true) {
      response.write(body);
      this.held.add({ request, response });

      return;
    }

    response.end(body);
  }

  private wakeWaiters(): void {
    for (const waiter of this.waiters) {
      if (this.callsTo(waiter.pathname).length >= waiter.count) {
        this.waiters.delete(waiter);
        waiter.resolve();
      }
    }
  }
}
