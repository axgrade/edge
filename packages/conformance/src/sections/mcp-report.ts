import { beforeEach, describe, expect, it } from 'vitest';
import { authorizationFor } from '../contract.js';
import {
  EMPTY_TEXT,
  KEY,
  SLOW_TEST_TIMEOUT_MS,
  WARM_UP_PATH,
} from '../defaults.js';
import { McpExchange } from '../enums/mcp-exchange.enum.js';
import { mcpPost } from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export interface McpOriginReport {
  host: string;
  status: McpExchange;
}

export function describeMcpReport(suite: ConformanceSuite): void {
  const { adapter, checks, gatewayServer, origin } = suite;

  describe('reporting who answers /mcp to the backend', () => {
    beforeEach(async () => {
      await adapter.prepareManifest();
      await checks.servesMarkdownAt(WARM_UP_PATH);
    });

    it(
      'reports in the background that it serves /mcp, with the edge key and only the host and status',
      async () => {
        const response = await adapter.send(mcpPost());

        await response.body?.cancel();
        await gatewayServer.untilCalls(McpExchange.ReportRoute, 1);

        const [report] = gatewayServer.callsTo(McpExchange.ReportRoute);

        expect(report?.headers.authorization).toBe(authorizationFor(KEY));
        expect(report?.headers.cookie).toBeUndefined();

        expect(JSON.parse(report?.body ?? EMPTY_TEXT)).toEqual({
          host: new URL(suite.siteUrl).hostname,
          status: McpExchange.Served,
        } satisfies McpOriginReport);
      },
      SLOW_TEST_TIMEOUT_MS,
    );

    it(
      'reports origin_owned when the origin serves /mcp itself',
      async () => {
        origin.serveOwnMcp();

        const response = await adapter.send(mcpPost());

        await response.body?.cancel();
        await gatewayServer.untilCalls(McpExchange.ReportRoute, 1);

        const [report] = gatewayServer.callsTo(McpExchange.ReportRoute);

        expect(JSON.parse(report?.body ?? EMPTY_TEXT)).toEqual({
          host: new URL(suite.siteUrl).hostname,
          status: McpExchange.OriginOwned,
        } satisfies McpOriginReport);
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  });
}
