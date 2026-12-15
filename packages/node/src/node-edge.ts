import { type EdgeHandler } from '@axgrade/edge-core';
import { HEADER, HTML_MEDIA_TYPE } from './contract.js';
import { NodeDecisionKind } from './enums/node-decision-kind.enum.js';
import { isDiscoveryPath } from './http/discovery-path.js';
import { type NativeVisit, toFetchRequest } from './http/native-request.js';
import { type CoreAnswer, coreAnswerOf } from './http/node-response.js';
import { type OriginHold } from './http/origin-hold.js';

export interface NodeEdgeDeps {
  handler: EdgeHandler;
  hosts: readonly string[];
}

export interface ToOrigin {
  kind: NodeDecisionKind.Origin;
  alternateLink: string | undefined;
}

export interface Respond extends CoreAnswer {
  kind: NodeDecisionKind.Respond;
}

export interface Settled {
  kind: NodeDecisionKind.Settled;
}

export type NodeDecision = ToOrigin | Respond | Settled;

interface RoutedVisit {
  request: Request;
  clientIp: string | undefined;
}

const PLAIN_ORIGIN: ToOrigin = {
  kind: NodeDecisionKind.Origin,
  alternateLink: undefined,
};

const SETTLED: Settled = { kind: NodeDecisionKind.Settled };

export class NodeEdge {
  constructor(private readonly deps: NodeEdgeDeps) {}

  async route(visit: NativeVisit, origin: OriginHold): Promise<NodeDecision> {
    try {
      const request = toFetchRequest(visit, this.deps.hosts);

      if (request === undefined) {
        return PLAIN_ORIGIN;
      }

      // Constraint: the framework's own client IP, which equals the socket peer unless the operator enabled its trust-proxy setting; never X-Forwarded-For parsed here, which a visitor can forge.
      const routed = {
        request,
        clientIp: visit.clientIp ?? visit.incoming.socket.remoteAddress,
      };

      return isDiscoveryPath(new URL(request.url).pathname)
        ? await this.discovery(routed, origin)
        : await this.page(routed);
    } catch {
      // Constraint: never break the customer's site; any failure hands the request to the origin unchanged.
      return origin.settle(undefined) ? SETTLED : PLAIN_ORIGIN;
    }
  }

  private async page({
    request,
    clientIp,
  }: RoutedVisit): Promise<NodeDecision> {
    const forwarded: Request[] = [];

    const response = await this.deps.handler.handle(request, {
      clientIp,
      next: (passed) => {
        forwarded.push(passed);

        // Order: the framework's next() answers later; as HTML here the core attaches the Link, and writeHead checks the real answer.
        return Promise.resolve(
          new Response(null, {
            headers: { [HEADER.contentType]: HTML_MEDIA_TYPE },
          }),
        );
      },
    });

    return forwarded.length > 0
      ? {
          kind: NodeDecisionKind.Origin,
          alternateLink: response.headers.get(HEADER.link) ?? undefined,
        }
      : { kind: NodeDecisionKind.Respond, ...(await coreAnswerOf(response)) };
  }

  private async discovery(
    { request, clientIp }: RoutedVisit,
    origin: OriginHold,
  ): Promise<NodeDecision> {
    const answered: Response[] = [];

    // Constraint: the core replaces only the origin's 404 here, so it needs the origin's real answer before deciding.
    const response = await this.deps.handler.handle(request, {
      clientIp,
      next: async () => {
        const originAnswer = await origin.answer();

        answered.push(originAnswer);

        return originAnswer;
      },
    });

    const [originAnswer] = answered;

    // Constraint: only the core's file replaces the origin, and only its 404; anything else replays the origin.
    if (
      originAnswer !== undefined &&
      (originAnswer === response || originAnswer.status !== 404)
    ) {
      origin.settle(undefined);

      return SETTLED;
    }

    const answer = await coreAnswerOf(response);

    return origin.settle(answer)
      ? SETTLED
      : { kind: NodeDecisionKind.Respond, ...answer };
  }
}
