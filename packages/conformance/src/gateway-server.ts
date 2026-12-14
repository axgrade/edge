import { type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import { GATEWAY_PATH, GATEWAY_QUERY, HEADER } from './contract.js';
import { GatewayDelivery } from './enums/gateway-delivery.enum.js';
import { type FakeGateway } from './fake-gateway.js';
import { FixtureServer, type ReceivedRequest } from './fixture-server.js';

export interface GatewayCall {
  url: URL;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface GatewayServerDeps {
  gateway: FakeGateway;
}

export class GatewayServer {
  private readonly requests: ReceivedRequest[] = [];
  private readonly held = new Set<ServerResponse>();
  private readonly server = new FixtureServer({
    handle: (request, response) => {
      this.serve(request, response);
    },
  });

  constructor(private readonly deps: GatewayServerDeps) {}

  start(port: number): Promise<void> {
    return this.server.listen(port);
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

  representationPathsAsked(): (string | null)[] {
    return this.callsTo(GATEWAY_PATH.representation).map(({ url }) =>
      url.searchParams.get(GATEWAY_QUERY.path),
    );
  }

  reset(): void {
    this.requests.length = 0;

    for (const response of this.held) {
      response.socket?.destroy();
    }

    this.held.clear();
  }

  async close(): Promise<void> {
    this.reset();
    await this.server.close();
  }

  private serve(request: ReceivedRequest, response: ServerResponse): void {
    this.requests.push(request);

    switch (this.deps.gateway.delivery()) {
      case GatewayDelivery.Drop:
        response.socket?.destroy();

        return;
      case GatewayDelivery.Hold:
        this.held.add(response);

        return;
      case GatewayDelivery.Send: {
        const { status, contentType, body, identity } =
          this.deps.gateway.answer(request);

        response.writeHead(status, {
          [HEADER.contentType]: contentType,
          ...(identity && {
            [HEADER.installation]: identity.installationId,
            [HEADER.generation]: identity.generationId,
          }),
        });

        response.end(body);
      }
    }
  }
}
