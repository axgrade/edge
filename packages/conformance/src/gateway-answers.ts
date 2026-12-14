import {
  GATEWAY_PATH,
  GATEWAY_QUERY,
  MARKDOWN_CONTENT_TYPE,
  MEDIA_TYPE,
} from './contract.js';
import {
  type EdgeManifest,
  GATEWAY_BODY,
  GENERATION,
  INSTALLATION,
  type RepresentationIdentity,
  representationBody,
} from './defaults.js';
import { GatewayFault } from './enums/gateway-fault.enum.js';

export interface GatewayAnswer {
  status: number;
  contentType: string;
  body: string;
  identity?: RepresentationIdentity;
}

export interface RouteInput {
  url: URL;
  manifest: EdgeManifest;
  fault: GatewayFault | undefined;
}

export function textAnswer(status: number, body: string): GatewayAnswer {
  return { status, contentType: MEDIA_TYPE.text, body };
}

export function routeAnswer({
  url,
  manifest,
  fault,
}: RouteInput): GatewayAnswer {
  if (url.pathname.startsWith(GATEWAY_PATH.probe)) {
    return textAnswer(200, GATEWAY_BODY.probe);
  }

  switch (url.pathname) {
    case GATEWAY_PATH.manifest:
      return fault === GatewayFault.ManifestUnavailable
        ? textAnswer(503, GATEWAY_BODY.unavailable)
        : {
            status: 200,
            contentType: MEDIA_TYPE.json,
            body: JSON.stringify(manifest),
          };
    case GATEWAY_PATH.representation:
      return representationAnswer(servedIdentity({ url, manifest, fault }));
    case GATEWAY_PATH.telemetry:
      return textAnswer(202, GATEWAY_BODY.accepted);
    default:
      return textAnswer(404, GATEWAY_BODY.unknownRoute);
  }
}

function servedIdentity({
  url,
  manifest,
  fault,
}: RouteInput): RepresentationIdentity {
  const path = url.searchParams.get(GATEWAY_QUERY.path) ?? '';
  const { installationId, generationId } = manifest;

  return {
    path,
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
