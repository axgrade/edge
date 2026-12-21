import { type IncomingMessage } from 'node:http';
import { type EdgeHandler, headHtmlOf } from '@axgrade/edge-core';
import { HEADER, HTML_MEDIA_TYPE, MCP_PATH } from './contract.js';
import { NodeDecisionKind } from './enums/node-decision-kind.enum.js';
import { isDiscoveryPath } from './http/discovery-path.js';
import { McpBody } from './http/mcp-body.js';
import {
  isOriginCheck,
  isRelayableBody,
  originStatusOf,
  withBody,
} from './http/mcp-visit.js';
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
  head: string | undefined;
}

export interface Respond extends CoreAnswer {
  kind: NodeDecisionKind.Respond;
}

export interface Stream {
  kind: NodeDecisionKind.Stream;
  response: Response;
}

export interface Settled {
  kind: NodeDecisionKind.Settled;
}

export type NodeDecision = ToOrigin | Respond | Stream | Settled;

interface RoutedVisit {
  request: Request;
  clientIp: string | undefined;
}

const PLAIN_ORIGIN: ToOrigin = {
  kind: NodeDecisionKind.Origin,
  alternateLink: undefined,
  head: undefined,
};

const SETTLED: Settled = { kind: NodeDecisionKind.Settled };

export class NodeEdge {
  constructor(private readonly deps: NodeEdgeDeps) {}

  async route(visit: NativeVisit, origin: OriginHold): Promise<NodeDecision> {
    try {
      const request = toFetchRequest(visit, this.deps.hosts);

      // Constraint: our own check of the app's /mcp goes straight to the app, or it would loop.
      if (request === undefined || isOriginCheck(visit.incoming)) {
        return PLAIN_ORIGIN;
      }

      // Constraint: the framework's own client IP, which equals the socket peer unless the operator enabled its trust-proxy setting; never X-Forwarded-For parsed here, which a visitor can forge.
      const routed = {
        request,
        clientIp: visit.clientIp ?? visit.incoming.socket.remoteAddress,
      };

      const { pathname } = new URL(request.url);

      if (pathname === MCP_PATH) {
        return await this.mcp(routed, visit.incoming);
      }

      return isDiscoveryPath(pathname)
        ? await this.discovery(routed, origin)
        : await this.page(routed);
    } catch {
      // Constraint: never break the customer's site; any failure hands the request to the origin unchanged.
      return origin.settle(undefined) ? SETTLED : PLAIN_ORIGIN;
    }
  }

  private async mcp(
    { request, clientIp }: RoutedVisit,
    incoming: IncomingMessage,
  ): Promise<NodeDecision> {
    if (!isRelayableBody(incoming)) {
      return PLAIN_ORIGIN;
    }

    const body = new McpBody(incoming);
    const checks: Response[] = [];

    const response = await this.deps.handler.handle(withBody(request, body), {
      clientIp,
      next: async () => {
        const status = await originStatusOf(incoming, new URL(request.url));

        // Constraint: a failed check keeps the app's /mcp; only its 404 lets the core relay.
        body.decide(status === 404);
        checks.push(new Response(null, { status: status ?? 200 }));

        return checks[0] ?? Response.error();
      },
    });

    const [check] = checks;

    if (response !== check) {
      return { kind: NodeDecisionKind.Stream, response };
    }

    // Constraint: the core kept the app's answer: the request goes to the app untouched, or, when a failed relay
    // already read its body, gets the app's 404 here.
    return body.wasRead()
      ? { kind: NodeDecisionKind.Stream, response: new Response(null, check) }
      : PLAIN_ORIGIN;
  }

  private async page({
    request,
    clientIp,
  }: RoutedVisit): Promise<NodeDecision> {
    const forwarded: Request[] = [];
    const heads: string[] = [];

    const response = await this.deps.handler.handle(request, {
      clientIp,
      // Constraint: Node cannot rewrite the app's html safely; the page's own template prints these tags (axgradeHead).
      injectHead: (answer, head) => {
        heads.push(headHtmlOf(head));

        return answer;
      },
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
          head: heads[0],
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
