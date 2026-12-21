import { GATEWAY_REDIRECT } from './contract.js';
import { type EdgeDecision, passThrough } from './decision.js';
import { type DiscoveryTarget } from './discovery-responder.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { McpOriginStatus } from './enums/mcp-origin-status.enum.js';
import { PassThroughReason } from './enums/pass-through-reason.enum.js';
import { type McpOriginReporter } from './mcp-origin-reporter.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import { cappedBody } from './web/capped-body.js';
import {
  isMcpMethod,
  isOutsideMcp,
  mcpRequestHeaders,
  mcpResponseHeaders,
} from './web/mcp-relay.js';
import { deadlineIn } from './web/wait.js';

export interface McpRelay {
  request: Request;
  mcpUrl: string;
  installationId: string;
}

export interface McpProxyDeps {
  config: EdgeConfig;
  origins: McpOriginReporter;
}

export class McpProxy {
  constructor(private readonly deps: McpProxyDeps) {}

  async answer(
    request: Request,
    { manifest, context }: DiscoveryTarget,
  ): Promise<EdgeDecision> {
    const { mcpUrl, installationId } = manifest;

    if (mcpUrl === undefined || isOutsideMcp(request.method)) {
      return passThrough(PassThroughReason.NoMcp);
    }

    // Order: copy the body before the origin may read it, so the relay still has it.
    const copy = request.clone();
    const origin = await this.askOrigin(request, context);

    // Constraint: the origin's own /mcp wins; ours only replaces its 404, and any failure keeps the origin answer.
    const relayed =
      origin.status === 404 && isMcpMethod(request.method)
        ? await this.relay({ request: copy, mcpUrl, installationId })
        : undefined;

    if (relayed === undefined) {
      return { kind: DecisionKind.Respond, response: origin };
    }

    await origin.body?.cancel();

    return { kind: DecisionKind.Respond, response: relayed };
  }

  private async askOrigin(
    request: Request,
    context: EdgeContext,
  ): Promise<Response> {
    const origin = await context.next(request);

    const status =
      origin.status === 404
        ? McpOriginStatus.Served
        : McpOriginStatus.OriginOwned;

    // Constraint: a HEAD /mcp only reports; the backend may send one to learn who answers /mcp.
    this.deps.origins.observe({
      host: new URL(request.url).hostname,
      status,
      context,
    });

    return origin;
  }

  private async relay({
    request,
    mcpUrl,
    installationId,
  }: McpRelay): Promise<Response | undefined> {
    const { fetch, mcpTimeoutMs, mcpMaxBodyBytes } = this.deps.config;
    // Constraint: the timeout bounds the wait for headers only; an event stream then runs as long as the runtime allows.
    const deadline = deadlineIn(mcpTimeoutMs);

    try {
      const upstream = await fetch(mcpUrl, {
        method: request.method,
        headers: mcpRequestHeaders(request.headers),
        body:
          request.body &&
          (await new Response(
            cappedBody(request.body, mcpMaxBodyBytes),
          ).arrayBuffer()),
        redirect: GATEWAY_REDIRECT,
        signal: deadline.signal,
      });

      // Constraint: a 5xx is an MCP server that is down or unreachable (a CDN answers 502 to 504, Cloudflare 52x); the
      // origin's 404 is kept, as for any gateway call that does not answer.
      if (upstream.status >= 500) {
        await upstream.body?.cancel();

        return undefined;
      }

      return new Response(upstream.body, {
        status: upstream.status,
        headers: mcpResponseHeaders(upstream.headers, installationId),
      });
    } catch {
      return undefined;
    } finally {
      deadline.clear();
    }
  }
}
