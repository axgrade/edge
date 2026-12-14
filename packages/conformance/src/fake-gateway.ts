import { authorizationFor } from './contract.js';
import {
  CREDENTIAL,
  type EdgeManifest,
  GATEWAY_BODY,
  INSTALLATION,
  LOOPBACK,
  manifestFor,
  OTHER_CREDENTIAL,
} from './defaults.js';
import { GatewayDelivery } from './enums/gateway-delivery.enum.js';
import { GatewayFault } from './enums/gateway-fault.enum.js';
import { type ReceivedRequest } from './fixture-server.js';
import {
  type GatewayAnswer,
  routeAnswer,
  textAnswer,
} from './gateway-answers.js';

const INSTALLATION_BY_AUTHORIZATION = new Map<string | undefined, string>([
  [authorizationFor(CREDENTIAL), INSTALLATION.own],
  [authorizationFor(OTHER_CREDENTIAL), INSTALLATION.other],
]);

const DELIVERY_BY_FAULT = new Map<GatewayFault | undefined, GatewayDelivery>([
  [GatewayFault.Down, GatewayDelivery.Drop],
  [GatewayFault.Slow, GatewayDelivery.Hold],
]);

const ROUTE_BASE = `http://${LOOPBACK}`;

export class FakeGateway {
  private fault: GatewayFault | undefined;
  private manifestChanges: Partial<EdgeManifest> = {};

  fail(fault: GatewayFault): void {
    this.fault = fault;
  }

  serveManifest(changes: Partial<EdgeManifest>): void {
    this.manifestChanges = changes;
  }

  reset(): void {
    this.fault = undefined;
    this.manifestChanges = {};
  }

  delivery(): GatewayDelivery {
    return DELIVERY_BY_FAULT.get(this.fault) ?? GatewayDelivery.Send;
  }

  answer(request: ReceivedRequest): GatewayAnswer {
    const installationId = INSTALLATION_BY_AUTHORIZATION.get(
      request.headers.authorization,
    );

    if (installationId === undefined || this.fault === GatewayFault.Revoked) {
      return textAnswer(401, GATEWAY_BODY.revoked);
    }

    if (this.fault === GatewayFault.ServerError) {
      return textAnswer(500, GATEWAY_BODY.failure);
    }

    const manifest = {
      ...manifestFor(installationId),
      ...this.manifestChanges,
    };

    const url = new URL(request.path, ROUTE_BASE);

    return this.fault === GatewayFault.Garbage
      ? textAnswer(200, GATEWAY_BODY.garbage)
      : routeAnswer({ url, manifest, fault: this.fault });
  }
}
