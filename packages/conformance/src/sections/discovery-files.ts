import { beforeEach, describe, expect, it } from 'vitest';
import {
  DISCOVERY_CSP,
  DISCOVERY_FILE,
  HEADER,
  NOSNIFF,
  OFF_SITEMAP_XML_PATH,
  SERVED_UCP_CONTENT_TYPE,
  SITEMAP_PATH,
  UCP_PATH,
  XML_UTF8,
} from '../contract.js';
import {
  SLOW_TEST_TIMEOUT_MS,
  UCP_PROFILE,
  WARM_UP_PATH,
} from '../defaults.js';
import { AgentsFile } from '../enums/agents-file.enum.js';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { discoveryFileBody, SITEMAP_BODY } from '../fixture-text.js';
import { htmlRequest } from '../visitor-requests.js';
import { describeColdStart } from './cold-start.js';
import { describeHome } from './home.js';
import { describeMcp } from './mcp.js';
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
  [SITEMAP_PATH, { status: 200, contentType: XML_UTF8, body: SITEMAP_BODY }],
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
      await checks.passesThrough([htmlRequest(AgentsFile.Path)]);
    });

    describeSitemap(suite);
    describeBackendFileFailure(suite);
  });

  describeHome(suite);
  describeMcp(suite);
  describeColdStart(suite);
}

function describeSitemap({ gateway, adapter }: ConformanceSuite): void {
  it('serves every discovery file as data: nosniff and a sandboxing CSP', async () => {
    const hardening = await Promise.all(
      [SITEMAP_PATH, DISCOVERY_FILE.agentCard.path].map(async (path) => {
        const { headers } = await adapter.send(htmlRequest(path));

        return {
          contentTypeOptions: headers.get(HEADER.contentTypeOptions),
          contentSecurityPolicy: headers.get(HEADER.contentSecurityPolicy),
        };
      }),
    );

    const expected = {
      contentTypeOptions: NOSNIFF,
      contentSecurityPolicy: DISCOVERY_CSP,
    };

    expect(hardening).toEqual([expected, expected]);
  });

  // Constraint: profile-neutral: a middleware host answers its own empty 404 where the default one relays the origin's.
  it('never serves XML the manifest lists outside /sitemap.xml', async () => {
    const response = await adapter.send(htmlRequest(OFF_SITEMAP_XML_PATH));

    expect(response.status).toBe(404);
    expect(await response.text()).not.toBe(SITEMAP_BODY);
  });

  it('never serves a sitemap that carries an xml-stylesheet', async () => {
    gateway.fail(GatewayFault.UnsafeSitemap);

    const response = await adapter.send(htmlRequest(SITEMAP_PATH));

    expect(response.status).toBe(404);
    expect(response.headers.get(HEADER.contentType)).not.toBe(XML_UTF8);
  });
}

// Constraint: the file host may be unreachable, hang past the adapter's timeout or answer an error; none may break the page.
const BACKEND_FILE_FAULTS = [
  GatewayFault.Down,
  GatewayFault.Slow,
  GatewayFault.DiscoveryFileError,
];

function describeBackendFileFailure({
  gateway,
  adapter,
  checks,
  profile,
}: ConformanceSuite): void {
  const failBackendFiles = async (fault: GatewayFault): Promise<void> => {
    await checks.servesMarkdownAt(WARM_UP_PATH);
    gateway.fail(fault);
  };

  if (
    profile === ConformanceProfile.Middleware ||
    profile === ConformanceProfile.MiddlewareOriginLink
  ) {
    // Constraint: a middleware host serves these files from its own route, which Next reaches only when the
    // origin has no such file, so a failure answers that route's empty 404, not the origin's 404 page.
    for (const fault of BACKEND_FILE_FAULTS) {
      it(
        `answers a 404 without a file when the backend file fetch fails: ${fault} (middleware profile)`,
        async () => {
          await failBackendFiles(fault);

          const response = await adapter.send(
            htmlRequest(DISCOVERY_FILE.agentCard.path),
          );

          expect(response.status).toBe(404);

          expect(await response.text()).not.toBe(
            discoveryFileBody(DISCOVERY_FILE.agentCard.fileName),
          );
        },
        SLOW_TEST_TIMEOUT_MS,
      );
    }

    return;
  }

  for (const fault of BACKEND_FILE_FAULTS) {
    it(
      `answers the origin's own 404 when the backend file fetch fails: ${fault}`,
      async () => {
        await failBackendFiles(fault);

        await checks.passesThrough([
          htmlRequest(DISCOVERY_FILE.agentCard.path),
        ]);
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  }
}
