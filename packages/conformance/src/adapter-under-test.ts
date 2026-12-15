import { KEY } from './defaults.js';
import { HttpMethod } from './enums/http-method.enum.js';
import { type FixtureOrigin } from './fixture-origin.js';
import { type GatewayServer } from './gateway-server.js';
import { toRequest, type VisitorRequest } from './visitor-requests.js';

export interface AdapterEnvironment {
  originUrl: string;
  gatewayUrl: string;
  key: string;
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
  resetUrl: string | undefined;
  refreshUrl: string | undefined;
}

export interface VisitorExchange {
  visitor: VisitorRequest;
  response: Response;
}

export class AdapterUnderTest {
  private readonly adapters = new Map<string, EdgeAdapter>();

  constructor(private readonly deps: AdapterUnderTestDeps) {}

  send(visitor: VisitorRequest, key = KEY): Promise<Response> {
    const { createAdapter, origin, gatewayServer, siteUrl } = this.deps;

    const adapter =
      this.adapters.get(key) ??
      createAdapter({
        originUrl: origin.url(),
        gatewayUrl: gatewayServer.url(),
        key,
      });

    this.adapters.set(key, adapter);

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

  async restart(): Promise<void> {
    this.adapters.clear();

    await AdapterUnderTest.postControl(this.deps.resetUrl);
  }

  prepareManifest(): Promise<void> {
    return AdapterUnderTest.postControl(this.deps.refreshUrl);
  }

  private static async postControl(url: string | undefined): Promise<void> {
    if (url === undefined) {
      return;
    }

    const response = await fetch(url, { method: HttpMethod.Post });

    if (!response.ok) {
      throw new Error(
        `the adapter fixture endpoint at ${url} answered ${String(response.status)}`,
      );
    }
  }
}
