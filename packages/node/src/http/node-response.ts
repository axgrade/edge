import {
  type OutgoingHttpHeader,
  type OutgoingHttpHeaders,
  type ServerResponse,
} from 'node:http';
import { pipeline, Readable } from 'node:stream';
import { HEADER, HTML_MEDIA_TYPE } from '../contract.js';

type HeadPart = string | OutgoingHttpHeaders | OutgoingHttpHeader[] | undefined;

// Constraint: what the core adds to the html it negotiated: the Link alternate and Vary (Accept, or Accept, User-Agent).
const NEGOTIATED_HEADERS = [HEADER.link, HEADER.vary];

export interface CoreAnswer {
  response: Response;
  body: Buffer;
}

export function isHtmlSuccess(status: number, contentType: unknown): boolean {
  // Constraint: ADR-133 — the core's alternate rule: a 2xx HTML answer only.
  return (
    status >= 200 &&
    status < 300 &&
    typeof contentType === 'string' &&
    contentType.startsWith(HTML_MEDIA_TYPE)
  );
}

export function linkWhenHtml(native: ServerResponse, core: Headers): void {
  const writeHead = native.writeHead.bind(native);

  // Constraint: writeHead is Node's only hook before headers leave (as in on-headers); it runs once per response.
  Object.assign(native, {
    writeHead: (status: number, ...head: HeadPart[]) => {
      const message = head.find((part) => typeof part === 'string');
      const lines = head.find((part) => typeof part === 'object');

      Object.assign(native, { writeHead });

      // Constraint: a raw header array is relayed unchanged, without the Link.
      if (Array.isArray(lines)) {
        return native.writeHead(status, message, lines);
      }

      setHeaders(native, lines ?? {});

      if (isHtmlSuccess(status, native.getHeader(HEADER.contentType))) {
        appendNegotiated(native, core);
      }

      return native.writeHead(status, message);
    },
  });
}

function appendNegotiated(native: ServerResponse, core: Headers): void {
  for (const name of NEGOTIATED_HEADERS) {
    const header = core.get(name);

    if (header !== null) {
      native.appendHeader(name, header);
    }
  }
}

export async function coreAnswerOf(response: Response): Promise<CoreAnswer> {
  return { response, body: Buffer.from(await response.arrayBuffer()) };
}

export function writeAnswer(
  native: ServerResponse,
  { response, body }: CoreAnswer,
): void {
  native.writeHead(response.status, Object.fromEntries(response.headers));
  native.end(body);
}

export function streamAnswer(native: ServerResponse, response: Response): void {
  native.writeHead(response.status, Object.fromEntries(response.headers));

  if (response.body === null) {
    native.end();

    return;
  }

  // Constraint: an event stream reaches the visitor chunk by chunk; either side closing ends both, and an upstream
  // that drops mid-stream only ends the visitor's response.
  pipeline(Readable.fromWeb(response.body), native, () => undefined);
}

export function clearHeaders(native: ServerResponse): void {
  // Constraint: an origin's nosniff stays; the core's file never loosens it.
  const names = native
    .getHeaderNames()
    .filter((name) => name !== HEADER.contentTypeOptions);

  for (const name of names) {
    native.removeHeader(name);
  }
}

function setHeaders(native: ServerResponse, lines: OutgoingHttpHeaders): void {
  for (const [name, line] of Object.entries(lines)) {
    if (line !== undefined) {
      native.setHeader(name, line);
    }
  }
}
