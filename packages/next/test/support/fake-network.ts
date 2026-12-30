import { aborted, exchanged, type ExchangeAnswer } from './exchange.js';

const EXCHANGE_URL = 'https://oidc.vercel.com/~token';

export class FakeNetwork {
  readonly exchanges: Request[] = [];
  readonly gatewayCalls: Request[] = [];

  constructor(
    private readonly gateway: typeof fetch,
    private readonly answerExchange: ExchangeAnswer = exchanged,
  ) {}

  readonly fetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);

    if (request.url === EXCHANGE_URL) {
      this.exchanges.push(request);

      return Promise.race([this.answerExchange(), aborted(request.signal)]);
    }

    this.gatewayCalls.push(request.clone());

    return this.gateway(request);
  };

  async sentToGateway(): Promise<string> {
    // Constraint: everything a request carries, so a leaked token shows wherever it is.
    const sent = await Promise.all(
      this.gatewayCalls.map(
        async (request) =>
          `${request.url} ${JSON.stringify([...request.headers])} ${await request.text()}`,
      ),
    );

    return sent.join('\n');
  }
}
