import { authorizationFor, GATEWAY_PATH, XML_UTF8 } from './contract.js';
import {
  GATEWAY_BODY,
  INSTALLATION,
  KEY,
  OTHER_KEY,
  QUOTA,
} from './defaults.js';
import { GatewayDelivery } from './enums/gateway-delivery.enum.js';
import { GatewayFault } from './enums/gateway-fault.enum.js';
import { DiscoveryReport } from './enums/origin-report.enum.js';
import { type ReceivedRequest } from './fixture-server.js';
import {
  manifestFor,
  MCP_ROUTE,
  SITEMAP_ROUTE,
  UNSAFE_SITEMAP_BODY,
} from './fixture-text.js';
import {
  type GatewayAnswer,
  gatewayBaseOf,
  gatewayUrlOf,
  publicAnswer,
  routeAnswer,
  textAnswer,
} from './gateway-answers.js';
import { type EdgeManifest, type StepAsideSignal } from './gateway-types.js';
import { mcpAnswer } from './mcp-answers.js';

const INSTALLATION_BY_AUTHORIZATION = new Map<string | undefined, string>([
  [authorizationFor(KEY), INSTALLATION.own],
  [authorizationFor(OTHER_KEY), INSTALLATION.other],
]);

const DELIVERY_BY_FAULT = new Map<GatewayFault | undefined, GatewayDelivery>([
  [GatewayFault.Down, GatewayDelivery.Drop],
  [GatewayFault.Slow, GatewayDelivery.Hold],
]);

// Constraint: these faults fail one keyed route only; every other route keeps answering.
const FAILING_ROUTE_BY_FAULT = new Map<GatewayFault | undefined, string>([
  [GatewayFault.TelemetryError, GATEWAY_PATH.telemetry],
  [GatewayFault.DiscoveryReportError, DiscoveryReport.Route],
]);

export class FakeGateway {
  private fault: GatewayFault | undefined;
  private manifestChanges: Partial<EdgeManifest> = {};
  private quota: StepAsideSignal = QUOTA.available;

  fail(fault: GatewayFault): void {
    this.fault = fault;
  }

  recover(): void {
    this.fault = undefined;
  }

  serveManifest(changes: Partial<EdgeManifest>): void {
    this.manifestChanges = changes;
  }

  answerReceipts(quota: StepAsideSignal): void {
    this.quota = quota;
  }

  reset(): void {
    this.fault = undefined;
    this.manifestChanges = {};
    this.quota = QUOTA.available;
  }

  delivery(request: ReceivedRequest): GatewayDelivery {
    if (this.fault === GatewayFault.SlowManifest) {
      return gatewayUrlOf(request).pathname === GATEWAY_PATH.manifest
        ? GatewayDelivery.Delay
        : GatewayDelivery.Send;
    }

    return DELIVERY_BY_FAULT.get(this.fault) ?? GatewayDelivery.Send;
  }

  answer(request: ReceivedRequest): GatewayAnswer {
    const url = gatewayUrlOf(request);

    // Constraint: the MCP server is public behind its own OAuth; the adapter never sends the edge key to it.
    if (url.pathname === MCP_ROUTE) {
      return mcpAnswer(request);
    }

    // Constraint: the agent-surface and UCP routes are public; they need no key.
    const file = publicAnswer(url);

    // Constraint: only the discovery files fail; the manifest and representations keep answering.
    if (file !== undefined && this.fault === GatewayFault.DiscoveryFileError) {
      return textAnswer(500, GATEWAY_BODY.failure);
    }

    // Constraint: the sitemap route answers an XSLT-carrying body; every other route answers as usual.
    if (
      this.fault === GatewayFault.UnsafeSitemap &&
      url.pathname === SITEMAP_ROUTE
    ) {
      return { status: 200, contentType: XML_UTF8, body: UNSAFE_SITEMAP_BODY };
    }

    return file ?? this.keyedAnswer(request, url);
  }

  private keyedAnswer(request: ReceivedRequest, url: URL): GatewayAnswer {
    const installationId = INSTALLATION_BY_AUTHORIZATION.get(
      request.headers.authorization,
    );

    if (installationId === undefined || this.fault === GatewayFault.Revoked) {
      return textAnswer(401, GATEWAY_BODY.revoked);
    }

    if (this.fault === GatewayFault.ServerError) {
      return textAnswer(500, GATEWAY_BODY.failure);
    }

    // Constraint: only the telemetry POST, or the discovery report, fails; the manifest and receipts keep answering.
    if (FAILING_ROUTE_BY_FAULT.get(this.fault) === url.pathname) {
      return textAnswer(500, GATEWAY_BODY.failure);
    }

    const manifest = {
      ...manifestFor(installationId, gatewayBaseOf(request)),
      ...this.manifestChanges,
    };

    return this.fault === GatewayFault.Garbage
      ? textAnswer(200, GATEWAY_BODY.garbage)
      : routeAnswer({
          url,
          request,
          manifest,
          fault: this.fault,
          quota: this.quota,
        });
  }
}
