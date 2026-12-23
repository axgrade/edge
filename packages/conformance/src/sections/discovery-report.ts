import { beforeEach, describe, expect, it } from 'vitest';
import { authorizationFor, DISCOVERY_FILE } from '../contract.js';
import {
  EMPTY_TEXT,
  KEY,
  SLOW_TEST_TIMEOUT_MS,
  WARM_UP_PATH,
} from '../defaults.js';
import { AgentsFile } from '../enums/agents-file.enum.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { DiscoveryReport } from '../enums/origin-report.enum.js';
import { discoveryFileBody } from '../fixture-text.js';
import { htmlRequest } from '../visitor-requests.js';
import {
  type DiscoveryOriginReport,
  discoveryOriginReportOf,
  type ReportedFile,
} from '../wire-shapes.js';
import { type ConformanceSuite } from './suite.js';

const SERVED_FILE: ReportedFile = {
  path: DISCOVERY_FILE.agentCard.path,
  status: DiscoveryReport.Served,
};

const OWNED_FILE: ReportedFile = {
  path: AgentsFile.Path,
  status: DiscoveryReport.OriginOwned,
};

export function describeDiscoveryReport(suite: ConformanceSuite): void {
  const { adapter, checks, gateway, gatewayServer } = suite;

  const visit = async (path: string): Promise<void> => {
    const response = await adapter.send(htmlRequest(path));

    await response.body?.cancel();
  };

  // Constraint: the report order follows the manifest, which the suite does not fix; compare by path.
  const reportAt = (index: number): DiscoveryOriginReport => {
    const report = discoveryOriginReportOf({
      body:
        gatewayServer.callsTo(DiscoveryReport.Route)[index]?.body ?? EMPTY_TEXT,
    });

    return {
      ...report,
      files: report.files.toSorted((a, b) => a.path.localeCompare(b.path)),
    };
  };

  const reportOf = (...files: ReportedFile[]): DiscoveryOriginReport => ({
    host: new URL(suite.siteUrl).hostname,
    files: files.toSorted((a, b) => a.path.localeCompare(b.path)),
  });

  describe('reporting which discovery files the adapter serves to the backend', () => {
    beforeEach(async () => {
      await adapter.prepareManifest();
      await checks.servesMarkdownAt(WARM_UP_PATH);
    });

    it(
      'reports in the background a file it serves, with the edge key and only the host and files',
      async () => {
        await visit(SERVED_FILE.path);
        await gatewayServer.untilCalls(DiscoveryReport.Route, 1);

        const [report] = gatewayServer.callsTo(DiscoveryReport.Route);

        expect(report?.headers.authorization).toBe(authorizationFor(KEY));
        expect(report?.headers.cookie).toBeUndefined();
        expect(reportAt(0)).toEqual(reportOf(SERVED_FILE));
      },
      SLOW_TEST_TIMEOUT_MS,
    );

    it(
      'reports origin_owned for a file the origin serves itself',
      async () => {
        await visit(OWNED_FILE.path);
        await gatewayServer.untilCalls(DiscoveryReport.Route, 1);

        expect(reportAt(0)).toEqual(reportOf(OWNED_FILE));
      },
      SLOW_TEST_TIMEOUT_MS,
    );

    it(
      'reports served for our /llms.txt, although the origin has its own',
      async () => {
        await visit(DISCOVERY_FILE.llmsTxt.path);
        await gatewayServer.untilCalls(DiscoveryReport.Route, 1);

        expect(reportAt(0)).toEqual(
          reportOf({
            path: DISCOVERY_FILE.llmsTxt.path,
            status: DiscoveryReport.Served,
          }),
        );
      },
      SLOW_TEST_TIMEOUT_MS,
    );

    it(
      'sends a new report with every known file once another path is learned',
      async () => {
        await visit(SERVED_FILE.path);
        await gatewayServer.untilCalls(DiscoveryReport.Route, 1);
        await visit(OWNED_FILE.path);
        await gatewayServer.untilCalls(DiscoveryReport.Route, 2);

        expect(reportAt(1)).toEqual(reportOf(SERVED_FILE, OWNED_FILE));
      },
      SLOW_TEST_TIMEOUT_MS,
    );

    it(
      'serves the file unchanged when the report fails',
      async () => {
        gateway.fail(GatewayFault.DiscoveryReportError);

        const response = await adapter.send(htmlRequest(SERVED_FILE.path));

        expect(response.status).toBe(200);

        expect(await response.text()).toBe(
          discoveryFileBody(DISCOVERY_FILE.agentCard.fileName),
        );

        await gatewayServer.untilCalls(DiscoveryReport.Route, 1);
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  });
}
