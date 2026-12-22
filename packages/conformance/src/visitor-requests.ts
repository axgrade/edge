import {
  HEADER,
  markdownTwinOf,
  MEDIA_TYPE,
  WEB_BOT_AUTH_HEADERS,
} from './contract.js';
import {
  ACCEPT,
  PAGE,
  TELEMETRY_FLUSH_VISITS,
  VISITOR_FORM_BODY,
  VISITOR_FORM_QUERY,
  VISITOR_HEADERS,
  VISITOR_REDIRECT,
} from './defaults.js';
import { HttpMethod } from './enums/http-method.enum.js';
import { McpExchange, McpHeader } from './enums/mcp-exchange.enum.js';
import { OptedInAgent } from './enums/opted-in-agent.enum.js';

export interface VisitorRequest {
  method: HttpMethod;
  path: string;
  headers: Record<string, string>;
  body?: Buffer;
}

export function markdownRequest(path: string): VisitorRequest {
  return {
    method: HttpMethod.Get,
    path,
    headers: { ...VISITOR_HEADERS, [HEADER.accept]: ACCEPT.markdown },
  };
}

export function agentMarkdownRequest(
  path: string,
  userAgent: string,
): VisitorRequest {
  const request = markdownRequest(path);

  return {
    ...request,
    headers: { ...request.headers, [HEADER.userAgent]: userAgent },
  };
}

export function htmlRequest(path: string): VisitorRequest {
  return {
    method: HttpMethod.Get,
    path,
    headers: { ...VISITOR_HEADERS, [HEADER.accept]: ACCEPT.html },
  };
}

export function assistantHtmlRequest(path: string): VisitorRequest {
  const request = htmlRequest(path);

  return {
    ...request,
    headers: {
      ...request.headers,
      [HEADER.accept]: OptedInAgent.Accept,
      [HEADER.userAgent]: OptedInAgent.UserAgent,
    },
  };
}

export function signedRequest(visitor: VisitorRequest): VisitorRequest {
  return {
    ...visitor,
    headers: { ...visitor.headers, ...WEB_BOT_AUTH_HEADERS },
  };
}

export function headRequest(path: string): VisitorRequest {
  return { ...markdownRequest(path), method: HttpMethod.Head };
}

export function markdownAndTwin(path: string): VisitorRequest[] {
  return [markdownRequest(path), htmlRequest(markdownTwinOf(path))];
}

export function telemetryVisits(
  path: string = PAGE.telemetry,
  count: number = TELEMETRY_FLUSH_VISITS,
): VisitorRequest[] {
  return Array.from({ length: count }, (_, index) =>
    markdownRequest(`${path}-${String(index)}`),
  );
}

export function formRequest(method: HttpMethod, path: string): VisitorRequest {
  const { headers } = markdownRequest(path);

  return {
    method,
    path: `${path}${VISITOR_FORM_QUERY}`,
    headers: { ...headers, [HEADER.contentType]: MEDIA_TYPE.form },
    body: VISITOR_FORM_BODY,
  };
}

export function toRequest(
  siteUrl: string,
  { method, path, headers, body }: VisitorRequest,
): Request {
  return new Request(new URL(path, siteUrl), {
    method,
    headers,
    body: body ?? null,
    redirect: VISITOR_REDIRECT,
  });
}

export function mcpPost(path: string = McpExchange.Path): VisitorRequest {
  return {
    method: HttpMethod.Post,
    path,
    headers: {
      [HEADER.accept]: `${MEDIA_TYPE.json}, ${McpExchange.EventStream}`,
      [HEADER.contentType]: MEDIA_TYPE.json,
      [HEADER.authorization]: McpExchange.Bearer,
      [McpHeader.Cookie]: McpExchange.VisitorCookie,
      [McpHeader.SessionId]: McpExchange.Session,
      [McpHeader.ProtocolVersion]: McpExchange.ProtocolVersion,
    },
    body: Buffer.from(McpExchange.Request),
  };
}
