import {
  type OutgoingHttpHeader,
  type OutgoingHttpHeaders,
  type ServerResponse,
} from 'node:http';
import { HEADER, HTML_MEDIA_TYPE } from '../contract.js';

type HeadPart = string | OutgoingHttpHeaders | OutgoingHttpHeader[] | undefined;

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

export function linkWhenHtml(native: ServerResponse, link: string): void {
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
        native.appendHeader(HEADER.link, link);
      }

      return native.writeHead(status, message);
    },
  });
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
