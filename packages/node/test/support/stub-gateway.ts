import { setTimeout as delay } from 'node:timers/promises';
import { type EdgeManifest } from '@axgrade/edge-core';
import {
  DISCOVERY_BODY,
  FILE_ROUTE,
  MANIFEST,
  PROBE_ANSWER,
  representationOf,
} from './fixtures.js';
import { HEADER_NAME } from './headers.js';

const MANIFEST_ROUTE = '/v1/edge/manifest';
const REPRESENTATION_ROUTE = '/v1/edge/representations/';
const PROBE_ROUTE = '/v1/edge/probe/';

export class StubGateway {
  readonly fetch: typeof fetch = (input, init) =>
    this.answer(new Request(input, init));

  private readonly received: Request[] = [];
  private isDown = false;
  private delayMs = 0;
  private manifest = MANIFEST;

  goDown(): void {
    this.isDown = true;
  }

  serveManifest(manifest: EdgeManifest): void {
    this.manifest = manifest;
  }

  goSlow(delayMs: number): void {
    this.delayMs = delayMs;
  }

  requests(): Request[] {
    return this.received;
  }

  hostsSent(): (string | null)[] {
    return this.received
      .map((request) => new URL(request.url))
      .filter((url) => url.searchParams.has(HEADER_NAME.host))
      .map((url) => url.searchParams.get(HEADER_NAME.host));
  }

  representationHosts(): (string | null)[] {
    return this.received
      .map((request) => new URL(request.url))
      .filter((url) => url.pathname.startsWith(REPRESENTATION_ROUTE))
      .map((url) => url.searchParams.get(HEADER_NAME.host));
  }

  private async answer(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);

    this.received.push(request);
    await delay(this.delayMs);

    if (this.isDown) {
      throw new TypeError('gateway down');
    }

    if (pathname === MANIFEST_ROUTE) {
      return Response.json(this.manifest);
    }

    if (pathname.startsWith(FILE_ROUTE)) {
      return new Response(DISCOVERY_BODY);
    }

    if (pathname.startsWith(REPRESENTATION_ROUTE)) {
      return representationOf(pathname.slice(REPRESENTATION_ROUTE.length));
    }

    return pathname.startsWith(PROBE_ROUTE)
      ? new Response(PROBE_ANSWER)
      : new Response(null, { status: 404 });
  }
}
