import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCEPT,
  KEY,
  FOREIGN_HOST,
  INTERNAL_HOST,
  IPV6_HOST,
  ORIGIN_HTML,
  PATH,
  PROBE_ANSWER,
  UPLOAD_BYTES,
  VERIFIED_HOST,
  VISITOR_SECRET,
} from './fixtures.js';
import { type HostStarter } from './framework-hosts.js';
import { HEADER_NAME } from './headers.js';
import { CONFIGURED, HostHarness } from './host-harness.js';
import { type StubGateway } from './stub-gateway.js';

const FOREIGN_TARGETS = [
  `http://${FOREIGN_HOST}${PATH.probe}`,
  `//${FOREIGN_HOST}${PATH.probe}`,
  `http://${FOREIGN_HOST}${PATH.guide}`,
  `//${FOREIGN_HOST}${PATH.guide}`,
  `/\\${FOREIGN_HOST}${PATH.guide}`,
];

const FORWARDED_HOSTS = [
  VERIFIED_HOST.toUpperCase(),
  `${VERIFIED_HOST}:8443`,
  `${IPV6_HOST}:8443`,
  '',
  `${FOREIGN_HOST}, ${VERIFIED_HOST}`,
  `${VERIFIED_HOST}, ${FOREIGN_HOST}`,
];

const SLOW_GATEWAY_MS = 300;

export function describeNodeSecurity(start: HostStarter): void {
  let harness: HostHarness;
  let gateway: StubGateway;

  function markdownVisit(headers: Record<string, string>): Promise<Response> {
    return harness.visit(PATH.guide, { accept: ACCEPT.markdown, headers });
  }

  function foreignHostsSent(): (string | null)[] {
    return gateway.hostsSent().filter((host) => host !== VERIFIED_HOST);
  }

  async function responseText(response: Response): Promise<string> {
    return [...response.headers.values(), await response.text()].join('\n');
  }

  describe('security', () => {
    beforeEach(() => {
      harness = new HostHarness(start);
      gateway = harness.gateway;
      vi.stubGlobal('fetch', gateway.fetch);
    });

    afterEach(async () => {
      vi.unstubAllGlobals();
      await harness.close();
    });

    describe('request-target', () => {
      it('never lets an absolute-form, //host or /\\host target choose the host sent to the gateway', async () => {
        await Promise.all(
          FOREIGN_TARGETS.map((target) =>
            harness.send({
              method: 'GET',
              target,
              headers: {
                [HEADER_NAME.host]: VERIFIED_HOST,
                [HEADER_NAME.accept]: ACCEPT.markdown,
              },
              body: Buffer.alloc(0),
            }),
          ),
        );

        expect(gateway.hostsSent()).toEqual([]);
      });
    });

    describe('verified hosts', () => {
      it('passes a Host outside the verified hosts through without calling the gateway', async () => {
        const response = await markdownVisit({
          [HEADER_NAME.host]: FOREIGN_HOST,
        });

        expect(await response.text()).toBe(ORIGIN_HTML);
        expect(gateway.requests()).toEqual([]);
      });

      it('passes through a Host whose hostname is verified but which carries userinfo', async () => {
        const response = await markdownVisit({
          [HEADER_NAME.host]: `visitor@${VERIFIED_HOST}`,
        });

        expect(await response.text()).toBe(ORIGIN_HTML);
        expect(gateway.requests()).toEqual([]);
      });

      it('leaves the host check to the gateway when no verified host is configured', async () => {
        await harness.begin({ options: { ...CONFIGURED, hosts: [] } });

        await markdownVisit({ [HEADER_NAME.host]: INTERNAL_HOST });

        expect(gateway.representationHosts()).toEqual([INTERNAL_HOST]);
      });

      it('uses the forwarded host and protocol when the host is verified', async () => {
        const response = await markdownVisit({
          [HEADER_NAME.host]: INTERNAL_HOST,
          [HEADER_NAME.forwardedHost]: VERIFIED_HOST,
          [HEADER_NAME.forwardedProto]: 'https',
        });

        expect(gateway.representationHosts()).toEqual([VERIFIED_HOST]);

        expect(response.headers.get(HEADER_NAME.link)).toBe(
          `<https://${VERIFIED_HOST}${PATH.guide}>; rel="canonical"`,
        );
      });

      it('passes through when X-Forwarded-Host is outside the verified hosts', async () => {
        const response = await markdownVisit({
          [HEADER_NAME.host]: INTERNAL_HOST,
          [HEADER_NAME.forwardedHost]: FOREIGN_HOST,
        });

        expect(await response.text()).toBe(ORIGIN_HTML);
        expect(gateway.requests()).toEqual([]);
      });

      it('sends only a verified host for uppercase, ported, IPv6, empty and comma-separated forwarded hosts', async () => {
        await Promise.all(
          FORWARDED_HOSTS.map((forwardedHost) =>
            markdownVisit({
              [HEADER_NAME.host]: INTERNAL_HOST,
              [HEADER_NAME.forwardedHost]: forwardedHost,
            }),
          ),
        );

        expect(foreignHostsSent()).toEqual([]);
        expect(gateway.representationHosts()).toContain(VERIFIED_HOST);
      });

      it('accepts a verified IPv6 forwarded host without its port', async () => {
        await harness.begin({ options: { ...CONFIGURED, hosts: [IPV6_HOST] } });

        await markdownVisit({
          [HEADER_NAME.host]: INTERNAL_HOST,
          [HEADER_NAME.forwardedHost]: `${IPV6_HOST}:8443`,
        });

        expect(gateway.representationHosts()).toEqual([IPV6_HOST]);
      });

      it('ignores X-Forwarded-Host when the framework does not trust the proxy', async () => {
        await harness.begin({ trustProxy: false });

        const response = await markdownVisit({
          [HEADER_NAME.host]: INTERNAL_HOST,
          [HEADER_NAME.forwardedHost]: VERIFIED_HOST,
        });

        expect(await response.text()).toBe(ORIGIN_HTML);
        expect(gateway.requests()).toEqual([]);
      });
    });

    describe('visitor data', () => {
      it('sends no cookie, Authorization, User-Agent or X-Forwarded-For of the visitor to the gateway', async () => {
        await markdownVisit({
          [HEADER_NAME.cookie]: VISITOR_SECRET.cookie,
          [HEADER_NAME.authorization]: VISITOR_SECRET.authorization,
          [HEADER_NAME.userAgent]: VISITOR_SECRET.userAgent,
          [HEADER_NAME.forwardedFor]: VISITOR_SECRET.forwardedFor,
        });

        const sent = gateway
          .requests()
          .flatMap((call) => [call.url, ...call.headers.values()]);

        expect(gateway.requests().length).toBeGreaterThan(0);

        expect(
          Object.values(VISITOR_SECRET).filter((secret) =>
            sent.some((text) => text.includes(secret)),
          ),
        ).toEqual([]);
      });

      it('never shows the key in a visitor response', async () => {
        const probe = await harness.visit(PATH.probe);
        const markdown = await markdownVisit({});

        gateway.goDown();

        const fallback = await harness.visit(PATH.probe);

        const texts = await Promise.all(
          [probe, markdown, fallback].map(responseText),
        );

        expect(texts[0]).toContain(PROBE_ANSWER);
        expect(texts.filter((text) => text.includes(KEY))).toEqual([]);
      });
    });

    describe('uploads', () => {
      it('delivers an upload intact while the gateway is slow', async () => {
        gateway.goSlow(SLOW_GATEWAY_MS);

        const [upload] = await Promise.all([
          harness.visit(PATH.upload, {
            method: 'POST',
            accept: ACCEPT.markdown,
            headers: { [HEADER_NAME.contentType]: 'application/octet-stream' },
            body: UPLOAD_BYTES,
          }),
          markdownVisit({}),
        ]);

        expect(upload.status).toBe(201);
        expect(Buffer.from(await upload.arrayBuffer())).toEqual(UPLOAD_BYTES);
      });
    });
  });
}
