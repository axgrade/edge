import { HEADER } from './contract.js';
import { HttpMethod } from './enums/http-method.enum.js';
import { McpExchange, McpHeader } from './enums/mcp-exchange.enum.js';
import { type ReceivedRequest } from './fixture-server.js';
import { type GatewayAnswer } from './gateway-answers.js';

export function mcpAnswer({ method }: ReceivedRequest): GatewayAnswer {
  return {
    status: 200,
    contentType: McpExchange.EventStream,
    body: McpExchange.Event,
    headers: {
      [McpHeader.SessionId]: McpExchange.Session,
      [HEADER.setCookie]: McpExchange.UpstreamCookie,
    },
    staysOpen: method === HttpMethod.Get.valueOf(),
  };
}
