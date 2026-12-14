import { type EdgeManifest } from '@axgrade/edge-core';
import {
  htmlOrigin,
  LLMS_TEXT,
  LLMS_URL,
  MARKDOWN,
  manifestFixture,
  OWN_IDENTITY,
  type RepresentationIdentity,
  SITE,
} from './fixtures.js';

export type OriginAnswer = () => Promise<Response>;

export class FakeNetwork {
  readonly fetch: typeof fetch = (input, init) =>
    this.receive(new Request(input, init));

  private readonly gatewayRequests: Request[] = [];
  private readonly originRequests: Request[] = [];
  private manifest: EdgeManifest = manifestFixture();
  private representationIdentity = OWN_IDENTITY;
  private markdown = MARKDOWN;
  private gatewayStatus = 200;

  private originAnswer: OriginAnswer = htmlOrigin;

  serveRepresentationAs(identity: RepresentationIdentity): void {
    this.representationIdentity = identity;
  }

  publishGeneration(generationId: string, markdown: string): void {
    this.manifest = { ...this.manifest, generationId };
    this.representationIdentity = { ...OWN_IDENTITY, generationId };
    this.markdown = markdown;
  }

  answerFromGateway(status: number): void {
    this.gatewayStatus = status;
  }

  answerFromOrigin(answer: OriginAnswer): void {
    this.originAnswer = answer;
  }

  receivedByGateway(): Request[] {
    return this.gatewayRequests;
  }

  receivedByOrigin(): Request[] {
    return this.originRequests;
  }

  representationCalls(): Request[] {
    return this.gatewayRequests.filter((request) =>
      request.url.includes('/v1/edge/representations/'),
    );
  }

  private receive(request: Request): Promise<Response> {
    if (request.url.startsWith(SITE)) {
      this.originRequests.push(request);

      return this.originAnswer();
    }

    this.gatewayRequests.push(request);

    if (request.url === LLMS_URL) {
      return Promise.resolve(new Response(LLMS_TEXT));
    }

    return Promise.resolve(this.gatewayAnswer(new URL(request.url).pathname));
  }

  private gatewayAnswer(path: string): Response {
    if (this.gatewayStatus !== 200) {
      return new Response('gateway says no', { status: this.gatewayStatus });
    }

    if (path === '/v1/edge/manifest') {
      return Response.json(this.manifest);
    }

    if (path === '/v1/edge/agent-visits') {
      return Response.json(
        { accepted: 1, quotaExhausted: false, renewsAt: null },
        { status: 202 },
      );
    }

    if (path.startsWith('/v1/edge/representations/')) {
      return new Response(this.markdown, {
        headers: {
          'x-axgrade-installation': this.representationIdentity.installationId,
          'x-axgrade-generation': this.representationIdentity.generationId,
        },
      });
    }

    return new Response('ok');
  }
}
