import { type NodeEdgeOptions } from '../../src/index.js';
import {
  ACCEPT,
  KEY,
  GATEWAY_URL,
  SITE_URL,
  VERIFIED_HOST,
} from './fixtures.js';
import { type HostSetup, type HostStarter } from './framework-hosts.js';
import { HEADER_NAME } from './headers.js';
import {
  type RawVisit,
  type RunningHost,
  sendRaw,
  sendRequest,
} from './host-server.js';
import { answerAsOrigin } from './origin.js';
import { StubGateway } from './stub-gateway.js';

export interface VisitInit {
  method?: string;
  accept?: string;
  headers?: Record<string, string>;
  body?: Buffer;
}

export const CONFIGURED: NodeEdgeOptions = {
  gatewayUrl: GATEWAY_URL,
  key: KEY,
  hosts: [VERIFIED_HOST],
};

export class HostHarness {
  readonly gateway = new StubGateway();
  private running: RunningHost | undefined;

  constructor(private readonly start: HostStarter) {}

  async begin(setup: Partial<HostSetup> = {}): Promise<void> {
    this.running = await this.start({
      options: CONFIGURED,
      origin: answerAsOrigin,
      ...setup,
    });
  }

  async visit(path: string, init: VisitInit = {}): Promise<Response> {
    const { method = 'GET', accept = ACCEPT.html, headers, body } = init;

    return sendRequest(
      await this.host(),
      new Request(new URL(path, SITE_URL), {
        method,
        headers: { [HEADER_NAME.accept]: accept, ...headers },
        body: body ?? null,
      }),
    );
  }

  async send(raw: RawVisit): Promise<Response> {
    return sendRaw(await this.host(), raw);
  }

  async close(): Promise<void> {
    await this.running?.close();
  }

  private async host(): Promise<RunningHost> {
    if (this.running === undefined) {
      await this.begin();
    }

    if (this.running === undefined) {
      throw new Error('the host did not start');
    }

    return this.running;
  }
}
