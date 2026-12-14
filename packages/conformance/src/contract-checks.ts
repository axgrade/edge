import { expect } from 'vitest';
import {
  type AdapterUnderTest,
  type VisitorExchange,
} from './adapter-under-test.js';
import { authorizationFor, EDGE_HEADER_VALUE, HEADER } from './contract.js';
import {
  CREDENTIAL,
  EMPTY_TEXT,
  GENERATION,
  INSTALLATION,
  representationBody,
  VISITOR_SECRETS,
} from './defaults.js';
import { HttpMethod } from './enums/http-method.enum.js';
import {
  addedHeaderNames,
  canonicalLinksOf,
  expectedMarkdownHeaders,
  isSameVisit,
  markdownHeadersOf,
  receivedVisitorHeaders,
  relayedHeaders,
  withoutHeaders,
} from './exchange-headers.js';
import { type FixtureOrigin, type OriginExchange } from './fixture-origin.js';
import { type GatewayServer } from './gateway-server.js';
import { markdownRequest, type VisitorRequest } from './visitor-requests.js';

export interface ContractChecksDeps {
  adapter: AdapterUnderTest;
  origin: FixtureOrigin;
  gatewayServer: GatewayServer;
  siteUrl: string;
}

export interface MarkdownOverrides {
  installationId?: string;
  generationId?: string;
  credential?: string;
}

export interface MarkdownExpectation extends MarkdownOverrides {
  path: string;
}

export const ADDED_LINK = [HEADER.link];
const NO_BYTES = Buffer.alloc(0);

export class ContractChecks {
  constructor(private readonly deps: ContractChecksDeps) {}

  async passesThrough(
    visitors: VisitorRequest[],
    allowedHeaders: readonly string[] = [],
  ): Promise<VisitorExchange[]> {
    const exchanges = await this.deps.adapter.sendAll(visitors);

    await Promise.all(
      exchanges.map((exchange) =>
        this.expectOriginAnswer(exchange, allowedHeaders),
      ),
    );

    return exchanges;
  }

  servesMarkdownAt(
    path: string,
    overrides: MarkdownOverrides = {},
  ): Promise<void> {
    return this.servesMarkdown(markdownRequest(path), { ...overrides, path });
  }

  async servesMarkdown(
    visitor: VisitorRequest,
    expectation: MarkdownExpectation,
  ): Promise<void> {
    const {
      path,
      installationId = INSTALLATION.own,
      generationId = GENERATION.current,
      credential = CREDENTIAL,
    } = expectation;

    const response = await this.deps.adapter.send(visitor, credential);
    const link = response.headers.get(HEADER.link) ?? EMPTY_TEXT;

    const body =
      visitor.method === HttpMethod.Head
        ? EMPTY_TEXT
        : representationBody({ path, installationId, generationId });

    expect(markdownHeadersOf(response)).toEqual(
      expectedMarkdownHeaders(generationId),
    );

    expect(response.headers.get(HEADER.vary)).toMatch(/\baccept\b/i);

    expect(
      canonicalLinksOf(this.deps.siteUrl, path).some((canonical) =>
        link.includes(canonical),
      ),
    ).toBe(true);

    expect(await response.text()).toBe(body);
  }

  gatewayCallsAreClean(): void {
    const calls = this.deps.gatewayServer.calls();

    const sentTexts = calls.flatMap(({ url, headers, body }) => [
      url.href,
      ...url.searchParams.values(),
      body,
      ...Object.values(headers).flat().map(String),
    ]);

    expect(calls.length).toBeGreaterThan(0);

    expect(
      calls.filter(
        ({ headers }) => headers.authorization !== authorizationFor(CREDENTIAL),
      ),
    ).toEqual([]);

    expect(
      calls.filter(
        ({ headers }) => !EDGE_HEADER_VALUE.test(String(headers[HEADER.edge])),
      ),
    ).toEqual([]);

    expect(
      VISITOR_SECRETS.filter((secret) =>
        sentTexts.some((sent) => sent.includes(secret)),
      ),
    ).toEqual([]);
  }

  private async expectOriginAnswer(
    { visitor, response }: VisitorExchange,
    allowedHeaders: readonly string[],
  ): Promise<void> {
    const exchange = this.originExchange(visitor);
    const { request, response: sent } = exchange;
    const keptHeaders = withoutHeaders(sent.headers, allowedHeaders);

    expect(receivedVisitorHeaders(exchange, visitor)).toEqual(visitor.headers);
    expect(request.body).toEqual(visitor.body ?? NO_BYTES);
    expect(response.status).toBe(sent.status);

    expect(relayedHeaders(response, Object.keys(keptHeaders))).toEqual(
      keptHeaders,
    );

    expect(
      addedHeaderNames(exchange, response).filter(
        (name) => !allowedHeaders.includes(name),
      ),
    ).toEqual([]);

    expect(Buffer.from(await response.arrayBuffer())).toEqual(
      visitor.method === HttpMethod.Head ? NO_BYTES : sent.body,
    );
  }

  private originExchange(visitor: VisitorRequest): OriginExchange {
    const exchange = this.deps.origin
      .receivedExchanges()
      .find((candidate) => isSameVisit(candidate, visitor));

    if (exchange === undefined) {
      throw new Error(
        `the origin never received ${visitor.method} ${visitor.path}`,
      );
    }

    return exchange;
  }
}
