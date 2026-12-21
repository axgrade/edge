import {
  GATEWAY_PATH,
  HEADER,
  MARKDOWN_CONTENT_TYPE,
  MEDIA_TYPE,
} from './contract.js';
import {
  EMPTY_TEXT,
  GATEWAY_BODY,
  GENERATION,
  INSTALLATION,
  LOOPBACK,
  sha256Hex,
} from './defaults.js';
import { GatewayFault } from './enums/gateway-fault.enum.js';
import { HttpMethod } from './enums/http-method.enum.js';
import { McpExchange, McpHeader } from './enums/mcp-exchange.enum.js';
import { type ReceivedRequest } from './fixture-server.js';
import { publicFiles, representationBody } from './fixture-text.js';
import {
  type EdgeManifest,
  type RepresentationIdentity,
  type StepAsideSignal,
} from './gateway-types.js';
import { telemetryBatchOf } from './wire-shapes.js';

export interface GatewayAnswer {
  status: number;
  contentType: string;
  body: string;
  identity?: RepresentationIdentity;
  etag?: string;
  headers?: Record<string, string>;
  // Constraint: an MCP event stream stays open after its first event, so an adapter that buffers never answers.
  staysOpen?: boolean;
}

export interface RouteInput {
  url: URL;
  request: ReceivedRequest;
  manifest: EdgeManifest;
  fault: GatewayFault | undefined;
  quota: StepAsideSignal;
}

const DISCOVERY_ROUTES = new Map<string, GatewayAnswer>(
  publicFiles().map(({ route, contentType, body }) => [
    route,
    { status: 200, contentType, body },
  ]),
);

export function gatewayUrlOf(request: ReceivedRequest): URL {
  return new URL(request.path, `http://${LOOPBACK}`);
}

export function gatewayBaseOf({ headers }: ReceivedRequest): string {
  return `http://${String(headers.host)}`;
}

export function textAnswer(status: number, body: string): GatewayAnswer {
  return { status, contentType: MEDIA_TYPE.text, body };
}

export function mcpAnswer({ method }: ReceivedRequest): GatewayAnswer {
  return {
    status: 200,
    contentType: McpExchange.EventStream,
    body: McpExchange.Event,
    headers: {
      [McpHeader.SessionId]: McpExchange.Session,
      [HEADER.setCookie]: McpExchange.UpstreamCookie,
    },
    staysOpen: method === HttpMethod.Get.valueOf(),
  };
}

export function publicAnswer(url: URL): GatewayAnswer | undefined {
  return DISCOVERY_ROUTES.get(url.pathname);
}

export function routeAnswer(input: RouteInput): GatewayAnswer {
  const { url, fault } = input;

  if (url.pathname.startsWith(GATEWAY_PATH.probe)) {
    return fault === GatewayFault.ProbeRejected
      ? textAnswer(401, GATEWAY_BODY.revoked)
      : textAnswer(200, GATEWAY_BODY.probe);
  }

  if (url.pathname.startsWith(GATEWAY_PATH.representations)) {
    return representationAnswer(servedIdentity(input));
  }

  switch (url.pathname) {
    case GATEWAY_PATH.manifest:
      return manifestAnswer(input);
    case GATEWAY_PATH.telemetry:
      return receiptAnswer(input);
    case McpExchange.ReportRoute.valueOf():
      return textAnswer(204, EMPTY_TEXT);
    default:
      return textAnswer(404, GATEWAY_BODY.unknownRoute);
  }
}

export function manifestEtag(manifest: EdgeManifest): string {
  return `"${sha256Hex(JSON.stringify(manifest))}"`;
}

function manifestAnswer({
  request,
  manifest,
  fault,
}: RouteInput): GatewayAnswer {
  const body = JSON.stringify(manifest);
  const etag = manifestEtag(manifest);

  if (fault === GatewayFault.ManifestUnavailable) {
    return textAnswer(503, GATEWAY_BODY.unavailable);
  }

  // Constraint: ADR-384 — If-None-Match with the current ETag answers 304.
  return request.headers[HEADER.ifNoneMatch] === etag
    ? { status: 304, contentType: MEDIA_TYPE.json, body: EMPTY_TEXT, etag }
    : { status: 200, contentType: MEDIA_TYPE.json, body, etag };
}

function receiptAnswer({ request, quota }: RouteInput): GatewayAnswer {
  return {
    status: 202,
    contentType: MEDIA_TYPE.json,
    body: JSON.stringify({ accepted: eventCountOf(request.body), ...quota }),
  };
}

function eventCountOf(body: Buffer): number {
  // Constraint: the fake gateway accepts what it can read; the telemetry section asserts the shape.
  try {
    return telemetryBatchOf({ body: body.toString() }).events.length;
  } catch {
    return 0;
  }
}

function servedIdentity({
  url,
  manifest,
  fault,
}: RouteInput): RepresentationIdentity {
  const pathHash = url.pathname.slice(GATEWAY_PATH.representations.length);
  const { installationId, generationId } = manifest;

  return {
    pathHash,
    installationId:
      fault === GatewayFault.ForeignTenant
        ? INSTALLATION.foreign
        : installationId,
    generationId:
      fault === GatewayFault.ForeignGeneration
        ? GENERATION.foreign
        : generationId,
  };
}

function representationAnswer(identity: RepresentationIdentity): GatewayAnswer {
  return {
    status: 200,
    contentType: MARKDOWN_CONTENT_TYPE,
    body: representationBody(identity),
    identity,
  };
}
