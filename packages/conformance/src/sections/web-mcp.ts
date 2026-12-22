import { beforeEach, describe, expect, it } from 'vitest';
import { GATEWAY_PATH, HEADER, NOSNIFF } from '../contract.js';
import { EMPTY_TEXT, WARM_UP_PATH } from '../defaults.js';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { HeadDocument } from '../enums/head-document.enum.js';
import { WebMcpScript } from '../enums/web-mcp-script.enum.js';
import { originDocument, twinTagOf } from '../fixture-text.js';
import { type EdgeManifest } from '../gateway-types.js';
import { htmlRequest } from '../visitor-requests.js';
import { WEBMCP_FILE } from '../web-mcp-file.js';
import { type ConformanceSuite } from './suite.js';

// Constraint: no webMcp, a script of another origin, or no file to download it from; each means off.
const OFF_MANIFESTS: Partial<EdgeManifest>[] = [
  {},
  { webMcp: { scriptPath: WebMcpScript.ForeignPath } },
  { webMcp: { scriptPath: WebMcpScript.Path }, files: [] },
];

export function describeWebMcp(suite: ConformanceSuite): void {
  const { adapter, checks, gateway, gatewayServer, profile } = suite;

  const serveManifest = async (
    changes: Partial<EdgeManifest>,
  ): Promise<void> => {
    const { path, route, contentType } = WEBMCP_FILE;

    gateway.serveManifest({
      files: [{ path, url: `${gatewayServer.url()}${route}`, contentType }],
      ...changes,
    });

    await adapter.prepareManifest();
  };

  const turnOn = (): Promise<void> =>
    serveManifest({ webMcp: { scriptPath: WebMcpScript.Path } });

  const expectNoScript = async (): Promise<void> => {
    const response = await adapter.send(htmlRequest(WebMcpScript.Path));

    expect(response.status).toBe(404);
    expect(await response.text()).not.toBe(WebMcpScript.Body);
  };

  describe('WebMCP script', () => {
    for (const changes of OFF_MANIFESTS) {
      it(`stays off, with the rest of the manifest working, for ${JSON.stringify(changes)}`, async () => {
        await serveManifest(changes);

        await expectNoScript();
        await checks.servesMarkdownAt(WARM_UP_PATH);
      });
    }

    // Constraint: an adapter without WebMCP (the PHP plugin) keeps working on a manifest that turns it on.
    if (profile === ConformanceProfile.NoEventStream) {
      it('ignores the script and keeps the rest of the manifest', async () => {
        await turnOn();

        await expectNoScript();
        await checks.servesMarkdownAt(WARM_UP_PATH);
      });

      return;
    }

    describeScript(suite, turnOn);
    describeTag(suite, turnOn);
  });
}

function describeScript(
  { adapter, checks, gateway, gatewayServer }: ConformanceSuite,
  turnOn: () => Promise<void>,
): void {
  it("serves the backend's script unchanged, with its type, an ETag and a browser cache", async () => {
    await turnOn();

    const response = await adapter.send(htmlRequest(WebMcpScript.Path));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(WebMcpScript.Body);
    expect(response.headers.get(HEADER.etag)).toMatch(/^(?:W\/)?"[^"]+"$/);
    expect(response.headers.get(HEADER.contentTypeOptions)).toBe(NOSNIFF);

    expect(response.headers.get(HEADER.contentType)).toBe(
      WebMcpScript.ContentType,
    );

    expect(response.headers.get(HEADER.cacheControl)).toBe(
      WebMcpScript.CacheControl,
    );
  });

  it('answers 304 to a browser that has the script, and counts neither load as an agent visit', async () => {
    await turnOn();

    const visitor = htmlRequest(WebMcpScript.Path);
    const first = await adapter.send(visitor);

    const again = await adapter.send({
      ...visitor,
      headers: {
        ...visitor.headers,
        [HEADER.ifNoneMatch]: String(first.headers.get(HEADER.etag)),
      },
    });

    expect(again.status).toBe(304);
    expect(await again.text()).toBe(EMPTY_TEXT);
    expect(gatewayServer.callsTo(GATEWAY_PATH.telemetry)).toEqual([]);
  });

  it("answers the site's 404 when the backend cannot serve the script, and the page still works", async () => {
    await turnOn();
    gateway.fail(GatewayFault.DiscoveryFileError);

    const response = await adapter.send(htmlRequest(WebMcpScript.Path));

    expect(response.status).toBe(404);
    await checks.passesThrough([htmlRequest(HeadDocument.Outside)]);
  });
}

function describeTag(
  { adapter, checks, profile }: ConformanceSuite,
  turnOn: () => Promise<void>,
): void {
  const htmlOf = async (path: string): Promise<string> => {
    const response = await adapter.send(htmlRequest(path));

    return response.text();
  };

  describe('tag in the page', () => {
    beforeEach(turnOn);

    it('leaves a page outside the approved paths byte for byte', async () => {
      await checks.passesThrough([htmlRequest(HeadDocument.Outside)]);
    });

    it('never adds a second tag to a page that has it', async () => {
      expect(await htmlOf(HeadDocument.ScriptTagged)).toBe(
        originDocument(HeadDocument.ScriptTagged, WebMcpScript.Tag),
      );
    });

    if (profile !== ConformanceProfile.HtmlRewriter) {
      it('leaves the html of an approved page to its own template', async () => {
        expect(await htmlOf(HeadDocument.Listed)).toBe(
          originDocument(HeadDocument.Listed),
        );
      });

      return;
    }

    it('adds the tag at the end of the <head> of a page approved by its path or by its prefix', async () => {
      expect(await htmlOf(HeadDocument.Listed)).toBe(
        originDocument(
          HeadDocument.Listed,
          twinTagOf(HeadDocument.Listed) + WebMcpScript.Tag,
        ),
      );

      expect(await htmlOf(HeadDocument.Unlisted)).toBe(
        originDocument(HeadDocument.Unlisted, WebMcpScript.Tag),
      );
    });

    it('adds it once to a page with two <head> elements', async () => {
      const html = await htmlOf(HeadDocument.TwoHeads);

      expect(html.split(WebMcpScript.Tag)).toHaveLength(2);
    });

    it('leaves a page the origin marks no-transform byte for byte', async () => {
      expect(await htmlOf(HeadDocument.NoTransform)).toBe(
        originDocument(HeadDocument.NoTransform),
      );
    });
  });
}
