import { FixtureServer, type ReceivedRequest } from './fixture-server.js';
import { originResponse, type OriginResponse } from './origin-pages.js';

export interface OriginExchange {
  request: ReceivedRequest;
  response: OriginResponse;
}

export class FixtureOrigin {
  private readonly exchanges: OriginExchange[] = [];
  private ownsMcp = false;
  private readonly server = new FixtureServer({
    handle: (request, response) => {
      const sent = originResponse(request, this.ownsMcp);

      this.exchanges.push({ request, response: sent });
      response.writeHead(sent.status, sent.headers);
      response.end(sent.body);
    },
  });

  start(port: number): Promise<void> {
    return this.server.listen(port);
  }

  url(): string {
    return this.server.url();
  }

  receivedExchanges(): readonly OriginExchange[] {
    return [...this.exchanges];
  }

  serveOwnMcp(): void {
    this.ownsMcp = true;
  }

  reset(): void {
    this.exchanges.length = 0;
    this.ownsMcp = false;
  }

  close(): Promise<void> {
    return this.server.close();
  }
}
