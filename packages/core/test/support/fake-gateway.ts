import { HEADER, MEDIA_TYPE } from '../../src/contract.js';
import { type EdgeManifest, type StepAsideSignal } from '../../src/index.js';
import { REPRESENTATIONS_PATH, routeOf } from './gateway-routes.js';
import { parseTelemetryBatch, type TelemetryBatch } from './telemetry-batch.js';

export type GatewayAnswer = (request: Request) => Promise<Response>;

export type RepresentationIdentity = Pick<
  EdgeManifest,
  'installationId' | 'generationId'
>;

export { REPRESENTATIONS_PATH } from './gateway-routes.js';

export const GATEWAY_URL = 'https://gateway.test';
export const MANIFEST_PATH = '/v1/edge/manifest';
export const TELEMETRY_PATH = '/v1/edge/agent-visits';
const PROBE_PATH = '/v1/edge/probe/';

export const NOT_EXHAUSTED: StepAsideSignal = {
  quotaExhausted: false,
  renewsAt: null,
};

export class FakeGateway {
  readonly fetch: typeof fetch = (input, init) =>
    this.receive(new Request(input, init));

  private readonly requests: Request[] = [];
  private readonly answers = new Map<string, GatewayAnswer>();
  private readonly telemetryBodies: string[] = [];
  private isDown = false;

  serveManifest(manifest: EdgeManifest): void {
    this.respond(MANIFEST_PATH, () => Response.json(manifest));
  }

  serveRepresentation(
    markdown: string,
    identity: RepresentationIdentity,
  ): void {
    this.respond(
      REPRESENTATIONS_PATH,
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

  acceptTelemetry(receipt: StepAsideSignal = NOT_EXHAUSTED): void {
    this.answers.set(TELEMETRY_PATH, async (request) => {
      this.telemetryBodies.push(await request.text());

      return Response.json({ accepted: 1, ...receipt }, { status: 202 });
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
          const abort = (): void => {
            reject(new Error('aborted by the adapter timeout'));
          };

          if (request.signal.aborted) {
            abort();
          }

          request.signal.addEventListener('abort', abort);
        }),
    );
  }

  goDown(): void {
    this.isDown = true;
  }

  comeBack(): void {
    this.isDown = false;
  }

  async keepTelemetryBody(request: Request): Promise<void> {
    this.telemetryBodies.push(await request.text());
  }

  receivedRequests(): readonly Request[] {
    return this.requests;
  }

  calledPaths(): string[] {
    return this.requests.map((request) =>
      routeOf(new URL(request.url).pathname),
    );
  }

  callsTo(path: string): number {
    return this.calledPaths().filter((called) => called === path).length;
  }

  telemetryBatches(): TelemetryBatch[] {
    return this.telemetryBodies.map(parseTelemetryBatch);
  }

  private respond(path: string, answer: () => Response): void {
    this.answers.set(path, () => Promise.resolve(answer()));
  }

  private async receive(request: Request): Promise<Response> {
    this.requests.push(request);

    if (this.isDown) {
      throw new TypeError('fetch failed');
    }

    const answer = this.answers.get(routeOf(new URL(request.url).pathname));

    return answer === undefined
      ? new Response('not found', { status: 404 })
      : answer(request);
  }
}
