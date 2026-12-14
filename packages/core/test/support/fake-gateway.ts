import { type EdgeManifest } from '../../src/index.js';
import { type AgentVisitCount } from '../../src/visit-telemetry.js';

export type GatewayAnswer = (request: Request) => Promise<Response>;

export interface TelemetryBatch {
  events: AgentVisitCount[];
}

export const GATEWAY_URL = 'https://gateway.test';
export const MANIFEST_PATH = '/v1/edge/manifest';
export const REPRESENTATION_PATH = '/v1/edge/representation';
export const TELEMETRY_PATH = '/v1/edge/telemetry';
const PROBE_PATH = '/v1/edge/probe/';

export class FakeGateway {
  readonly fetch: typeof fetch = (input, init) =>
    this.receive(new Request(input, init));

  private readonly requests: Request[] = [];
  private readonly answers = new Map<string, GatewayAnswer>();
  private readonly batches: TelemetryBatch[] = [];
  private isDown = false;

  serveManifest(manifest: EdgeManifest): void {
    this.answers.set(MANIFEST_PATH, () =>
      Promise.resolve(Response.json(manifest)),
    );
  }

  serveRepresentation(markdown: string, manifest: EdgeManifest): void {
    this.answers.set(REPRESENTATION_PATH, () =>
      Promise.resolve(
        new Response(markdown, {
          headers: {
            'content-type': 'text/markdown',
            'x-axgrade-installation': manifest.installationId,
            'x-axgrade-generation': manifest.generationId,
          },
        }),
      ),
    );
  }

  serveProbe(nonce: string, body: string): void {
    this.answers.set(`${PROBE_PATH}${nonce}`, () =>
      Promise.resolve(new Response(body)),
    );
  }

  acceptTelemetry(): void {
    this.answers.set(TELEMETRY_PATH, async (request) => {
      this.batches.push((await request.json()) as TelemetryBatch);

      return new Response(null, { status: 200 });
    });
  }

  answerWithStatus(path: string, status: number): void {
    this.answers.set(path, () =>
      Promise.resolve(new Response('gateway says no', { status })),
    );
  }

  answerGarbage(path: string, body: string): void {
    this.answers.set(path, () => Promise.resolve(new Response(body)));
  }

  answerWith(path: string, answer: GatewayAnswer): void {
    this.answers.set(path, answer);
  }

  answerSlowly(path: string): void {
    this.answers.set(
      path,
      (request) =>
        new Promise<Response>((_resolve, reject) => {
          request.signal.addEventListener('abort', () => {
            reject(new Error('aborted by the adapter timeout'));
          });
        }),
    );
  }

  goDown(): void {
    this.isDown = true;
  }

  receivedRequests(): readonly Request[] {
    return this.requests;
  }

  calledPaths(): string[] {
    return this.requests.map((request) => new URL(request.url).pathname);
  }

  telemetryBatches(): readonly TelemetryBatch[] {
    return this.batches;
  }

  private async receive(request: Request): Promise<Response> {
    this.requests.push(request);

    if (this.isDown) {
      throw new TypeError('fetch failed');
    }

    const answer = this.answers.get(new URL(request.url).pathname);

    return answer === undefined
      ? new Response('not found', { status: 404 })
      : answer(request);
  }
}
