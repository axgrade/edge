import { request, type IncomingMessage, type ServerResponse } from 'node:http';
import { pipeline } from 'node:stream';
import { axgradeHead } from '../../src/index.js';
import {
  MEDIA,
  ORIGIN_HTML,
  ORIGIN_JSON,
  EARLY_HINT,
  LARGE_404,
  MEDIUM_404,
  ORIGIN_LINK,
  PATH,
  RAW_HEADER,
  STATUS_MESSAGE,
  templatedPage,
} from './fixtures.js';
import { HEADER_NAME } from './headers.js';

export interface NativeExchange {
  incoming: IncomingMessage;
  native: ServerResponse;
}

export type OriginHandler = (exchange: NativeExchange) => void;

const READ_METHODS = new Set(['GET', 'HEAD']);

const TEMPLATED_PATHS = new Set<string>([
  PATH.templated,
  PATH.templatedUnlisted,
  PATH.templatedOutside,
]);

const DROP_FAILURE = (): undefined => undefined;

export const answerAsOrigin: OriginHandler = ({ incoming, native }) => {
  if (!READ_METHODS.has(String(incoming.method))) {
    native.setHeader(
      HEADER_NAME.contentType,
      incoming.headers[HEADER_NAME.contentType] ?? MEDIA.binary,
    );

    native.writeHead(201);
    pipeline(incoming, native, DROP_FAILURE);

    return;
  }

  // Constraint: as a page template would, the app prints the head links the host kept for this request.
  if (TEMPLATED_PATHS.has(String(incoming.url))) {
    htmlHeader(native);
    native.end(templatedPage(axgradeHead(incoming)));

    return;
  }

  answerRead(String(incoming.url), native);
};

type HeadWriter = (native: ServerResponse) => void;

const htmlHeader = (native: ServerResponse): void => {
  native.setHeader(HEADER_NAME.contentType, MEDIA.html);
};

const HEAD_WRITERS = new Map<string, HeadWriter>([
  [
    PATH.rawHead,
    (native) => {
      native.writeHead(200, [
        HEADER_NAME.contentType,
        MEDIA.html,
        RAW_HEADER.name,
        RAW_HEADER.line,
      ]);
    },
  ],
  [
    PATH.linked,
    (native) => {
      native.writeHead(200, {
        [HEADER_NAME.contentType]: MEDIA.html,
        [HEADER_NAME.link]: ORIGIN_LINK,
      });
    },
  ],
  [PATH.written, htmlHeader],
  [
    PATH.flushed,
    (native) => {
      htmlHeader(native);
      native.flushHeaders();
    },
  ],
  [
    PATH.reasoned,
    (native) => {
      native.writeHead(200, STATUS_MESSAGE, {
        [HEADER_NAME.contentType]: MEDIA.html,
      });
    },
  ],
  [
    PATH.hinted,
    (native) => {
      native.writeEarlyHints({ [HEADER_NAME.link]: EARLY_HINT });
      htmlHeader(native);
      native.writeHead(200);
    },
  ],
  [
    PATH.data,
    (native) => {
      native.setHeader(HEADER_NAME.contentType, MEDIA.json);
      native.writeHead(200);
    },
  ],
  ...[
    PATH.missing,
    PATH.discovery,
    PATH.largeDiscovery,
    PATH.mediumDiscovery,
  ].map((path): [string, HeadWriter] => [
    path,
    (native) => {
      htmlHeader(native);
      native.writeHead(404);
    },
  ]),
]);

const BODIES = new Map<string, string>([
  [PATH.data, ORIGIN_JSON],
  [PATH.largeDiscovery, LARGE_404],
  [PATH.mediumDiscovery, MEDIUM_404],
]);

function answerRead(path: string, native: ServerResponse): void {
  const writeHead = HEAD_WRITERS.get(path) ?? htmlHeader;

  writeHead(native);

  // Order: write before end, so a response without writeHead sends its headers on the first write.
  native.write(BODIES.get(path) ?? ORIGIN_HTML);
  native.end();
}

export function forwardingTo(originUrl: string): OriginHandler {
  return ({ incoming, native }) => {
    const upstream = request(
      new URL(String(incoming.url), originUrl),
      { method: incoming.method, headers: incoming.headers },
      (answer) => {
        for (const [name, header] of Object.entries(answer.headers)) {
          if (header !== undefined) {
            native.setHeader(name, header);
          }
        }

        native.writeHead(answer.statusCode ?? 502);
        pipeline(answer, native, DROP_FAILURE);
      },
    );

    pipeline(incoming, upstream, DROP_FAILURE);
  };
}
