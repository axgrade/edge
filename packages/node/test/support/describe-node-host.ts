import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCEPT,
  alternateLinkOf,
  DISCOVERY_BODY,
  INVALID_HOST,
  LARGE_404,
  markdownOf,
  MEDIA,
  NOSNIFF,
  ORIGIN_HTML,
  ORIGIN_JSON,
  ORIGIN_LINK,
  PATH,
  RAW_HEADER,
  STATUS_MESSAGE,
  templatedPage,
  UPLOAD_BYTES,
  WEBMCP_MANIFEST,
  WEBMCP_PATH,
} from './fixtures.js';
import { type HostStarter } from './framework-hosts.js';
import { HEADER_NAME } from './headers.js';
import { HostHarness, type VisitInit } from './host-harness.js';
import { type StubGateway } from './stub-gateway.js';

export function describeNodeHost(start: HostStarter): void {
  let harness: HostHarness;
  let gateway: StubGateway;

  function visit(path: string, init?: VisitInit): Promise<Response> {
    return harness.visit(path, init);
  }

  describe('host translation', () => {
    beforeEach(() => {
      harness = new HostHarness(start);
      gateway = harness.gateway;
      vi.stubGlobal('fetch', gateway.fetch);
    });

    afterEach(async () => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      await harness.close();
    });

    describe('markdown from the core', () => {
      it('answers an approved path that asks for markdown with the representation', async () => {
        const response = await visit(PATH.guide, { accept: ACCEPT.markdown });

        expect(response.status).toBe(200);

        expect(response.headers.get(HEADER_NAME.contentType)).toBe(
          MEDIA.markdown,
        );

        expect(await response.text()).toBe(markdownOf(PATH.guide));
      });

      it('answers HEAD with the markdown headers and no body', async () => {
        const response = await visit(PATH.guide, {
          method: 'HEAD',
          accept: ACCEPT.markdown,
        });

        expect(response.headers.get(HEADER_NAME.contentType)).toBe(
          MEDIA.markdown,
        );

        expect(await response.text()).toBe('');
      });
    });

    describe('head links for templates', () => {
      it('hands the page template the <link> tags of a listed page through axgradeHead', async () => {
        const response = await visit(PATH.templated);

        expect(await response.text()).toBe(
          templatedPage(
            `<link rel="alternate" type="text/markdown" href="${PATH.templated}.md">`,
          ),
        );
      });

      it('hands an empty string for a page approved only by its prefix', async () => {
        const response = await visit(PATH.templatedUnlisted);

        expect(await response.text()).toBe(templatedPage(''));
      });

      it('hands the WebMCP tag to an approved page only, once the manifest turns it on', async () => {
        gateway.serveManifest(WEBMCP_MANIFEST);

        const approved = await visit(PATH.templatedUnlisted);
        const outside = await visit(PATH.templatedOutside);

        expect(await approved.text()).toBe(
          templatedPage(`<script src="${WEBMCP_PATH}" defer></script>`),
        );

        expect(await outside.text()).toBe(templatedPage(''));
      });
    });

    describe('Link alternate', () => {
      it('adds the Link alternate to the HTML of an approved path and keeps the body', async () => {
        const response = await visit(PATH.guide);

        expect(response.headers.get(HEADER_NAME.link)).toBe(
          alternateLinkOf(PATH.guide),
        );

        expect(await response.text()).toBe(ORIGIN_HTML);
      });

      it('adds no Link to a JSON answer of an approved path', async () => {
        const response = await visit(PATH.data);

        expect(response.headers.get(HEADER_NAME.link)).toBeNull();
        expect(await response.text()).toBe(ORIGIN_JSON);
      });

      it('adds no Link to a 404 of an approved path', async () => {
        const response = await visit(PATH.missing);

        expect(response.status).toBe(404);
        expect(response.headers.get(HEADER_NAME.link)).toBeNull();
      });

      it("appends the Link after the origin's own Link passed to writeHead", async () => {
        const response = await visit(PATH.linked);

        expect(response.headers.get(HEADER_NAME.link)).toBe(
          `${ORIGIN_LINK}, ${alternateLinkOf(PATH.linked)}`,
        );
      });

      it('adds the Link when the origin writes without calling writeHead', async () => {
        const response = await visit(PATH.written);

        expect(response.headers.get(HEADER_NAME.link)).toBe(
          alternateLinkOf(PATH.written),
        );

        expect(await response.text()).toBe(ORIGIN_HTML);
      });

      it('adds the Link when the origin flushes its headers early', async () => {
        const response = await visit(PATH.flushed);

        expect(response.headers.get(HEADER_NAME.link)).toBe(
          alternateLinkOf(PATH.flushed),
        );
      });

      it("keeps the origin's custom status message", async () => {
        const response = await visit(PATH.reasoned);

        expect(response.statusText).toBe(STATUS_MESSAGE);

        expect(response.headers.get(HEADER_NAME.link)).toBe(
          alternateLinkOf(PATH.reasoned),
        );
      });

      it('adds the Link to the final answer after 103 Early Hints', async () => {
        const response = await visit(PATH.hinted);

        expect(response.status).toBe(200);

        expect(response.headers.get(HEADER_NAME.link)).toBe(
          alternateLinkOf(PATH.hinted),
        );
      });

      it('relays a flat raw writeHead header array unchanged', async () => {
        const response = await visit(PATH.rawHead);

        expect(response.headers.get(RAW_HEADER.name)).toBe(RAW_HEADER.line);
        expect(response.headers.get(HEADER_NAME.contentType)).toBe(MEDIA.html);
        expect(await response.text()).toBe(ORIGIN_HTML);
      });

      it('adds no Link outside the manifest', async () => {
        const response = await visit(PATH.outside);

        expect(response.headers.get(HEADER_NAME.link)).toBeNull();
      });
    });

    describe('discovery files', () => {
      it("replaces the origin's 404 with the core's file", async () => {
        const response = await visit(PATH.discovery);

        expect(response.status).toBe(200);

        expect(response.headers.get(HEADER_NAME.contentType)).toBe(
          MEDIA.discovery,
        );

        expect(response.headers.get(HEADER_NAME.contentTypeOptions)).toBe(
          NOSNIFF,
        );

        expect(await response.text()).toBe(DISCOVERY_BODY);
      });

      it('replaces an origin 404 past 64 KiB, since a 404 is held up to 1 MiB', async () => {
        const response = await visit(PATH.mediumDiscovery);

        expect(response.status).toBe(200);
        expect(await response.text()).toBe(DISCOVERY_BODY);
      });

      it("replays the origin's 404 unchanged once it passes the 1 MiB hold", async () => {
        const response = await visit(PATH.largeDiscovery);

        expect(response.status).toBe(404);
        expect(response.headers.get(HEADER_NAME.contentType)).toBe(MEDIA.html);
        expect(await response.text()).toBe(LARGE_404);
      });
    });

    describe('pass-through', () => {
      it("streams an upload to the framework's own handler untouched", async () => {
        const response = await visit(PATH.upload, {
          method: 'POST',
          accept: ACCEPT.markdown,
          headers: { [HEADER_NAME.contentType]: MEDIA.binary },
          body: UPLOAD_BYTES,
        });

        expect(response.status).toBe(201);
        expect(Buffer.from(await response.arrayBuffer())).toEqual(UPLOAD_BYTES);
      });

      it('serves the origin when the gateway is down', async () => {
        gateway.goDown();

        const response = await visit(PATH.guide, { accept: ACCEPT.markdown });

        expect(response.headers.get(HEADER_NAME.contentType)).toBe(MEDIA.html);
        expect(await response.text()).toBe(ORIGIN_HTML);
      });

      it('serves the origin when the request cannot be turned into a Fetch request', async () => {
        const response = await visit(PATH.guide, {
          accept: ACCEPT.markdown,
          headers: { [HEADER_NAME.host]: INVALID_HOST },
        });

        expect(await response.text()).toBe(ORIGIN_HTML);
        expect(gateway.requests()).toEqual([]);
      });

      it('starts off with no configuration and passes every request through without calling the gateway', async () => {
        vi.stubEnv('AXGRADE_EDGE_KEY', undefined);
        await harness.begin({ options: {} });

        const response = await visit(PATH.guide, { accept: ACCEPT.markdown });

        expect(await response.text()).toBe(ORIGIN_HTML);
        expect(gateway.requests()).toEqual([]);
      });
    });
  });
}
