import { HEADER, MEDIA_TYPE } from '../../src/contract.js';
import { type EdgeManifest } from '../../src/index.js';
import { isTelemetryBatch, type TelemetryBatch } from './telemetry-batch.js';

export type GatewayAnswer = (request: Request) => Promise<Response>;

export type RepresentationIdentity = Pick<
  EdgeManifest,
  'installationId' | 'generationId'
>;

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
    this.respond(MANIFEST_PATH, () => Response.json(manifest));
  }

  serveRepresentation(
    markdown: string,
    identity: RepresentationIdentity,
  ): void {
    this.respond(
      REPRESENTATION_PATH,
      () =>
        new Response(markdown, {
          headers: {
            [HEADER.contentType]: MEDIA_TYPE.markdown,
            [HEADER.installation]: identity.installationId,
            [HEADER.generation]: identity.generationId,
          },
        }),
    );
  }

  serveProbe(nonce: string, body: string): void {
    this.respond(`${PROBE_PATH}${nonce}`, () => new Response(body));
  }

  acceptTelemetry(): void {
    this.answers.set(TELEMETRY_PATH, async (request) => {
      const batch: unknown = await request.json();

      if (isTelemetryBatch(batch)) {
        this.batches.push(batch);
      }

      return new Response(null, { status: 200 });
    });
  }

  answerWithStatus(path: string, status: number): void {
    this.respond(path, () => new Response('gateway says no', { status }));
  }

  answerGarbage(path: string, body: string): void {
    this.respond(path, () => new Response(body));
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

  callsTo(path: string): number {
    return this.calledPaths().filter((called) => called === path).length;
  }

  telemetryBatches(): readonly TelemetryBatch[] {
    return this.batches;
  }

  private respond(path: string, answer: () => Response): void {
    this.answers.set(path, () => Promise.resolve(answer()));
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
