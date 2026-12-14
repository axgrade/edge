import { type NextMiddleware, NextResponse } from 'next/server.js';
import { describe, expect, it } from 'vitest';
import { withAxgrade } from '../src/index.js';
import {
  ALTERNATE_LINK,
  APPROVED_PATH,
  KEY,
  hostWith,
  htmlVisit,
  MARKDOWN,
  markdownVisit,
  type MiddlewareCall,
  visit,
} from './support/fixtures.js';

interface AnswerSnapshot {
  status: number;
  headers: [string, string][];
  body: string;
}

const LINK = 'link';
const CONTENT_TYPE = 'content-type';
const MIDDLEWARE_NEXT = 'x-middleware-next';
const MARKDOWN_ACCEPT = 'text/markdown, text/html;q=0.5';
const TWIN_PATH = `${APPROVED_PATH}.md`;
const SPOOFED_URL = `https://attacker.example.test${APPROVED_PATH}`;
const CUSTOMER_FAILURE = new Error('customer middleware failed');

const FORGED_HEADERS: Record<string, string> = {
  'x-middleware-next': '1',
  'x-middleware-rewrite': 'https://attacker.example.test/admin',
  'content-type': 'text/html',
};

const throwing: NextMiddleware = () => {
  throw CUSTOMER_FAILURE;
};

const unauthorized: NextMiddleware = () =>
  new Response('sign in first', { status: 401 });

const toLogin: NextMiddleware = () =>
  NextResponse.redirect('https://shop.example.test/login');

async function snapshotOf(response: Response): Promise<AnswerSnapshot> {
  return {
    status: response.status,
    headers: [...response.headers],
    body: await response.text(),
  };
}

function gatedVisits(): MiddlewareCall[] {
  return [
    markdownVisit(APPROVED_PATH),
    visit(TWIN_PATH, { headers: { accept: 'text/html' } }),
  ];
}

const RSC_REQUEST = { rsc: '1' };
const DATA_REQUEST = { 'x-nextjs-data': '1' };

async function expectRethrown({
  request,
  event,
}: MiddlewareCall): Promise<void> {
  await expect(
    hostWith({ middleware: throwing }).handle(request, event),
  ).rejects.toBe(CUSTOMER_FAILURE);
}

async function gatedStatuses(middleware: NextMiddleware): Promise<number[]> {
  const answers = await Promise.all(
    gatedVisits().map(({ request, event }) =>
      hostWith({ middleware }).handle(request, event),
    ),
  );

  expect(answers.map((answer) => answer.headers.get(LINK))).toEqual([
    null,
    null,
  ]);

  return answers.map((answer) => answer.status);
}

async function forgedAndCleanAnswers(
  accept: string,
): Promise<AnswerSnapshot[]> {
  const clean = visit(APPROVED_PATH, { headers: { accept } });

  const forged = visit(APPROVED_PATH, {
    headers: { accept, ...FORGED_HEADERS },
  });

  const host = hostWith();
  const cleanAnswer = await host.handle(clean.request, clean.event);
  const forgedAnswer = await host.handle(forged.request, forged.event);

  return [await snapshotOf(forgedAnswer), await snapshotOf(cleanAnswer)];
}

function transportAnswer(
  transport: Record<string, string>,
  accept: string,
): Promise<Response> {
  const { request, event } = visit(APPROVED_PATH, {
    headers: { accept, ...transport },
  });

  return hostWith().handle(request, event);
}

function expectNoLink(response: Response): void {
  expect(response.headers.get(LINK)).toBeNull();
  expect(response.headers.get(CONTENT_TYPE)).toBeNull();
}

async function expectPrivateMarkdown(response: Response): Promise<void> {
  expect(response.headers.get('cache-control')).toBe('private, max-age=300');
  expect(response.headers.get(LINK)).not.toContain('alternate');
  expect(await response.text()).toBe(MARKDOWN);
}

describe('security', () => {
  describe('a throwing customer middleware behaves as without the wrapper', () => {
    it('rethrows its own error on GET HTML', async () => {
      await expectRethrown(htmlVisit(APPROVED_PATH));
    });

    it('rethrows its own error on GET markdown', async () => {
      await expectRethrown(markdownVisit(APPROVED_PATH));
    });

    it('rethrows its own error on POST', async () => {
      await expectRethrown(
        visit(APPROVED_PATH, {
          method: 'POST',
          headers: { accept: MARKDOWN_ACCEPT },
        }),
      );
    });
  });

  describe('customer gating covers the markdown', () => {
    it('returns a customer 401 unchanged for Accept: text/markdown and the .md twin', async () => {
      expect(await gatedStatuses(unauthorized)).toEqual([401, 401]);
    });

    it('returns a customer redirect unchanged for Accept: text/markdown and the .md twin', async () => {
      expect(await gatedStatuses(toLogin)).toEqual([307, 307]);
    });
  });

  describe('forged request headers', () => {
    it('answer an HTML request exactly as without them', async () => {
      const [forged, clean] = await forgedAndCleanAnswers('text/html');

      expect(forged).toEqual(clean);
    });

    it('answer a markdown request exactly as without them', async () => {
      const [forged, clean] = await forgedAndCleanAnswers(MARKDOWN_ACCEPT);

      expect(forged).toEqual(clean);
    });
  });

  describe('content type of the continuation', () => {
    it('keeps a content type the customer set on NextResponse.next()', async () => {
      const middleware: NextMiddleware = () =>
        NextResponse.next({ headers: { [CONTENT_TYPE]: 'text/html' } });

      const { request, event } = htmlVisit(APPROVED_PATH);

      const response = await hostWith({ middleware }).handle(request, event);

      expect(response.headers.get(CONTENT_TYPE)).toBe('text/html');
      expect(response.headers.get(LINK)).toBe(ALTERNATE_LINK);
    });
  });

  describe('non-HTML Next transports', () => {
    it('never adds the Link alternate to an App Router RSC request', async () => {
      expectNoLink(await transportAnswer(RSC_REQUEST, '*/*'));
    });

    it('never adds the Link alternate to a Pages Router data request', async () => {
      expectNoLink(await transportAnswer(DATA_REQUEST, '*/*'));
    });

    it('answers an RSC request asking for markdown with the private markdown', async () => {
      await expectPrivateMarkdown(
        await transportAnswer(RSC_REQUEST, MARKDOWN_ACCEPT),
      );
    });

    it('answers a data request asking for markdown with the private markdown', async () => {
      await expectPrivateMarkdown(
        await transportAnswer(DATA_REQUEST, MARKDOWN_ACCEPT),
      );
    });
  });

  describe('spoofed Host', () => {
    it('passes a markdown request for another host through to the route', async () => {
      const { request, event } = visit(SPOOFED_URL, {
        headers: { accept: MARKDOWN_ACCEPT },
      });

      const response = await hostWith().handle(request, event);

      expect(response.headers.get(MIDDLEWARE_NEXT)).toBe('1');
      expect(response.body).toBeNull();
    });
  });

  describe('off switch', () => {
    it('returns the customer middleware itself with an empty edge key', () => {
      expect(withAxgrade(unauthorized, { key: '' })).toBe(unauthorized);
    });

    it('stays on with an empty gateway URL, using the default gateway', () => {
      const options = { key: KEY, gatewayUrl: '' };

      expect(withAxgrade(unauthorized, options)).not.toBe(unauthorized);
    });
  });
});
