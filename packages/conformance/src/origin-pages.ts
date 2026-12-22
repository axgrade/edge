import {
  HEADER,
  markdownTwinOf,
  MEDIA_TYPE,
  OFF_SITEMAP_XML_PATH,
  SITEMAP_PATH,
} from './contract.js';
import {
  HASH_APPROVED_PATH,
  MISSING_DISCOVERY_PATHS,
  ORIGIN_ASSET_BYTES,
  ORIGIN_COOKIES,
  ORIGIN_LINK,
  ORIGIN_PAGE,
  ORIGIN_PATH,
  PAGE,
} from './defaults.js';
import { HeadDocument, HeadTag } from './enums/head-document.enum.js';
import { HomeFile } from './enums/home-file.enum.js';
import { HttpMethod } from './enums/http-method.enum.js';
import { McpExchange } from './enums/mcp-exchange.enum.js';
import { WebMcpScript } from './enums/web-mcp-script.enum.js';
import { type ReceivedRequest } from './fixture-server.js';
import { originDocument } from './fixture-text.js';

export interface OriginResponse {
  status: number;
  headers: Record<string, string | string[]>;
  body: Buffer;
}

const STATUS_BY_PATH = new Map<string, number>([
  [ORIGIN_PATH.redirect, 302],
  [ORIGIN_PATH.notFound, 404],
  [ORIGIN_PATH.serverError, 500],
  [markdownTwinOf(PAGE.twin), 404],
  [markdownTwinOf(HASH_APPROVED_PATH), 404],
  ...[
    ...MISSING_DISCOVERY_PATHS,
    HomeFile.Path,
    SITEMAP_PATH,
    OFF_SITEMAP_XML_PATH,
    WebMcpScript.Path,
  ].map((path): [string, number] => [path, 404]),
]);

const EXTRA_HEADERS_BY_PATH = new Map<string, Record<string, string>>([
  [ORIGIN_PATH.redirect, { [HEADER.location]: ORIGIN_PATH.redirectTarget }],
  [ORIGIN_PATH.linked, { [HEADER.link]: ORIGIN_LINK }],
  [HeadDocument.NoTransform, { [HEADER.cacheControl]: HeadTag.NoTransform }],
]);

const ORIGIN_TAGS_BY_PATH = new Map<string, string>([
  [HeadDocument.Tagged, HeadTag.OriginTags],
  [HeadDocument.ScriptTagged, WebMcpScript.Tag],
  [HeadDocument.TwoHeads, HeadTag.SecondHead],
]);

const DOCUMENTS = new Map<string, string>(
  Object.values(HeadDocument).map((path) => [
    path,
    originDocument(path, ORIGIN_TAGS_BY_PATH.get(path)),
  ]),
);

const READ_METHODS = new Set<string>([HttpMethod.Get, HttpMethod.Head]);

export function originResponse(
  { method, path, headers, body }: ReceivedRequest,
  ownsMcp: boolean,
): OriginResponse {
  // Constraint: the origin has no /mcp unless a case gives it one; then it answers every method itself.
  if (path === McpExchange.Path.valueOf()) {
    return ownsMcp
      ? {
          status: 200,
          headers: { [HEADER.contentType]: MEDIA_TYPE.json },
          body: Buffer.from(McpExchange.OriginAnswer),
        }
      : {
          status: 404,
          headers: { [HEADER.contentType]: ORIGIN_PAGE.contentType },
          body: Buffer.from(`<h1>Origin ${path}</h1>`),
        };
  }

  if (!READ_METHODS.has(method)) {
    const contentType = headers[HEADER.contentType] ?? MEDIA_TYPE.octetStream;

    return {
      status: 201,
      headers: {
        [HEADER.contentType]: contentType,
        [HEADER.setCookie]: ORIGIN_COOKIES,
      },
      body,
    };
  }

  if (path === ORIGIN_PATH.asset) {
    return {
      status: 200,
      headers: { [HEADER.contentType]: MEDIA_TYPE.png },
      body: ORIGIN_ASSET_BYTES,
    };
  }

  const status = STATUS_BY_PATH.get(path) ?? 200;

  return {
    status,
    headers: {
      [HEADER.contentType]: ORIGIN_PAGE.contentType,
      [HEADER.cacheControl]: ORIGIN_PAGE.cacheControl,
      [HEADER.setCookie]: ORIGIN_COOKIES,
      ...EXTRA_HEADERS_BY_PATH.get(path),
    },
    body: Buffer.from(DOCUMENTS.get(path) ?? `<h1>Origin ${path}</h1>`),
  };
}
