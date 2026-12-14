import { CREDENTIAL } from './defaults.js';
import { type FixtureOrigin } from './fixture-origin.js';
import { type GatewayServer } from './gateway-server.js';
import { toRequest, type VisitorRequest } from './visitor-requests.js';

export interface AdapterEnvironment {
  originUrl: string;
  gatewayUrl: string;
  credential: string;
}

export interface EdgeAdapter {
  fetch(request: Request): Promise<Response>;
}

export type AdapterFactory = (environment: AdapterEnvironment) => EdgeAdapter;

export interface AdapterUnderTestDeps {
  createAdapter: AdapterFactory;
  origin: FixtureOrigin;
  gatewayServer: GatewayServer;
  siteUrl: string;
}

export interface VisitorExchange {
  visitor: VisitorRequest;
  response: Response;
}

export class AdapterUnderTest {
  private readonly adapters = new Map<string, EdgeAdapter>();

  constructor(private readonly deps: AdapterUnderTestDeps) {}

  send(visitor: VisitorRequest, credential = CREDENTIAL): Promise<Response> {
    const { createAdapter, origin, gatewayServer, siteUrl } = this.deps;

    const adapter =
      this.adapters.get(credential) ??
      createAdapter({
        originUrl: origin.url(),
        gatewayUrl: gatewayServer.url(),
        credential,
      });

    this.adapters.set(credential, adapter);

    return adapter.fetch(toRequest(siteUrl, visitor));
  }

  sendAll(visitors: VisitorRequest[]): Promise<VisitorExchange[]> {
    return Promise.all(
      visitors.map(async (visitor) => ({
        visitor,
        response: await this.send(visitor),
      })),
    );
  }

  restart(): void {
    this.adapters.clear();
  }
}
