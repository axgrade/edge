import { beforeEach, describe, expect, it } from 'vitest';
import {
  DISCOVERY_FILE,
  HEADER,
  SERVED_UCP_CONTENT_TYPE,
  UCP_PATH,
} from '../contract.js';
import { ORIGIN_PATH, UCP_PROFILE, WARM_UP_PATH } from '../defaults.js';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { discoveryFileBody } from '../fixture-text.js';
import { htmlRequest } from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export interface ServedFile {
  status: number;
  contentType: string | null;
  body: string;
}

const EXPECTED_FILES = new Map<string, ServedFile>([
  ...[DISCOVERY_FILE.mcpServerCard, DISCOVERY_FILE.agentCard].map(
    ({ path, fileName, contentType }): [string, ServedFile] => [
      path,
      { status: 200, contentType, body: discoveryFileBody(fileName) },
    ],
  ),
  [
    UCP_PATH,
    { status: 200, contentType: SERVED_UCP_CONTENT_TYPE, body: UCP_PROFILE },
  ],
]);

export function describeDiscoveryFiles(suite: ConformanceSuite): void {
  const { adapter, checks } = suite;

  describe('discovery files on the customer host', () => {
    beforeEach(() => adapter.prepareManifest());

    it('serves each listed file and the UCP profile the origin lacks, with the backend content type', async () => {
      const served = await Promise.all(
        [...EXPECTED_FILES.keys()].map(async (path): Promise<ServedFile> => {
          const response = await adapter.send(htmlRequest(path));

          return {
            status: response.status,
            contentType: response.headers.get(HEADER.contentType),
            body: await response.text(),
          };
        }),
      );

      expect(served).toEqual([...EXPECTED_FILES.values()]);
    });

    it('lets the origin win when it serves the file itself', async () => {
      await checks.passesThrough([htmlRequest(ORIGIN_PATH.ownDiscoveryFile)]);
    });

    describeBackendFileFailure(suite);
  });
}

function describeBackendFileFailure({
  gateway,
  adapter,
  checks,
  profile,
}: ConformanceSuite): void {
  const failBackendFiles = async (): Promise<void> => {
    await checks.servesMarkdownAt(WARM_UP_PATH);
    gateway.fail(GatewayFault.Down);
  };

  if (profile !== ConformanceProfile.Default) {
    // Constraint: a middleware host serves these files from its own route, which Next reaches only when the
    // origin has no such file, so a failure answers that route's empty 404, not the origin's 404 page.
    it('answers a 404 without a file when the backend file cannot be fetched (middleware profile)', async () => {
      await failBackendFiles();

      const response = await adapter.send(
        htmlRequest(DISCOVERY_FILE.agentCard.path),
      );

      expect(response.status).toBe(404);

      expect(await response.text()).not.toBe(
        discoveryFileBody(DISCOVERY_FILE.agentCard.fileName),
      );
    });

    return;
  }

  it("answers the origin's own 404 when the backend file cannot be fetched", async () => {
    await failBackendFiles();

    await checks.passesThrough([htmlRequest(DISCOVERY_FILE.agentCard.path)]);
  });
}
