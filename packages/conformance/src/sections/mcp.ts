import { beforeEach, describe, expect, it } from 'vitest';
import { HEADER } from '../contract.js';
import { WARM_UP_PATH } from '../defaults.js';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { HttpMethod } from '../enums/http-method.enum.js';
import { McpExchange, McpHeader } from '../enums/mcp-exchange.enum.js';
import { MCP_ROUTE } from '../fixture-text.js';
import { mcpPost, type VisitorRequest } from '../visitor-requests.js';
import { describeMcpReport } from './mcp-report.js';
import { type ConformanceSuite } from './suite.js';

export interface RelayedHeaders {
  authorization: string | undefined;
  cookie: string | undefined;
  sessionId: string | undefined;
  protocolVersion: string | undefined;
}

export interface McpAnswerHeaders {
  contentType: string | null;
  sessionId: string | null;
  setCookie: string | null;
}

function decoded(chunk: unknown): string {
  return chunk instanceof Uint8Array
    ? new TextDecoder().decode(chunk)
    : String(chunk);
}

function mcpStream(): VisitorRequest {
  return {
    method: HttpMethod.Get,
    path: McpExchange.Path,
    headers: {
      [HEADER.accept]: McpExchange.EventStream,
      [McpHeader.LastEventId]: McpExchange.LastEventId,
    },
  };
}

export function describeMcp(suite: ConformanceSuite): void {
  const { adapter, checks, gateway, gatewayServer, origin } = suite;

  describe('MCP on the customer origin', () => {
    beforeEach(async () => {
      await adapter.prepareManifest();
      await checks.servesMarkdownAt(WARM_UP_PATH);
    });

    it('relays POST /mcp to the manifest MCP server with its body and MCP headers, never the cookie', async () => {
      const response = await adapter.send(mcpPost());
      const [call] = gatewayServer.callsTo(MCP_ROUTE);

      const relayed: RelayedHeaders = {
        authorization: call?.headers.authorization,
        cookie: call?.headers.cookie,
        sessionId: call?.headers[McpHeader.SessionId]?.toString(),
        protocolVersion: call?.headers[McpHeader.ProtocolVersion]?.toString(),
      };

      expect(call?.body).toBe(McpExchange.Request);

      expect(relayed).toEqual({
        authorization: McpExchange.Bearer,
        cookie: undefined,
        sessionId: McpExchange.Session,
        protocolVersion: McpExchange.ProtocolVersion,
      } satisfies RelayedHeaders);

      expect(response.status).toBe(200);

      expect({
        // Constraint: PHP appends its default charset to a text/* type; the media type is what an MCP client reads.
        contentType:
          response.headers
            .get(HEADER.contentType)
            ?.split(McpExchange.ParameterSeparator)[0] ?? null,
        sessionId: response.headers.get(McpHeader.SessionId),
        setCookie: response.headers.get(HEADER.setCookie),
      }).toEqual({
        contentType: McpExchange.EventStream,
        sessionId: McpExchange.Session,
        setCookie: null,
      } satisfies McpAnswerHeaders);

      expect(await response.text()).toBe(McpExchange.Event);
    });

    if (suite.profile === ConformanceProfile.NoEventStream) {
      it('answers GET /mcp with 405 and Allow, offering no event stream (no-event-stream profile)', async () => {
        const response = await adapter.send(mcpStream());

        expect(response.status).toBe(405);
        expect(response.headers.get(McpHeader.Allow)).toBe(McpExchange.Allow);
      });
    } else {
      it('streams the event stream of GET /mcp without waiting for its end', async () => {
        const response = await adapter.send(mcpStream());
        const reader = response.body?.getReader();

        const first = await reader?.read();

        const [call] = gatewayServer.callsTo(MCP_ROUTE);

        expect(decoded(first?.value)).toBe(McpExchange.Event);

        expect(call?.headers[McpHeader.LastEventId]).toBe(
          McpExchange.LastEventId,
        );

        await reader?.cancel();
      });
    }

    it('lets the origin keep /mcp when it serves it itself', async () => {
      origin.serveOwnMcp();

      await checks.passesThrough([mcpPost()]);

      expect(gatewayServer.callsTo(MCP_ROUTE)).toEqual([]);
    });

    it('never relays a path other than exactly /mcp', async () => {
      await checks.passesThrough([mcpPost(McpExchange.ExtraPath)]);

      expect(gatewayServer.callsTo(MCP_ROUTE)).toEqual([]);
    });

    it("answers a 404 without the MCP server's answer when it is down", async () => {
      gateway.fail(GatewayFault.Down);

      const response = await adapter.send(mcpPost());

      expect(response.status).toBe(404);
      expect(await response.text()).not.toBe(McpExchange.Event);
    });
  });

  describeMcpReport(suite);

  describe('MCP without an MCP server in the manifest', () => {
    beforeEach(async () => {
      gateway.serveManifest({ mcpUrl: undefined });
      await adapter.prepareManifest();
      await checks.servesMarkdownAt(WARM_UP_PATH);
    });

    it('passes /mcp through to the origin', async () => {
      await checks.passesThrough([mcpPost()]);

      expect(gatewayServer.callsTo(MCP_ROUTE)).toEqual([]);
    });
  });
}
