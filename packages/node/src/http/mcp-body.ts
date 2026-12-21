import { type IncomingMessage } from 'node:http';
import { buffer } from 'node:stream/consumers';

export class McpBody {
  private isRead = false;
  private resolveDecision: ((isRelayed: boolean) => void) | undefined;
  private readonly decision = new Promise<boolean>((resolve) => {
    this.resolveDecision = resolve;
  });

  constructor(private readonly incoming: IncomingMessage) {}

  stream(): ReadableStream<Uint8Array> {
    // Constraint: the visitor's body is read only once the app answered 404 to the check; otherwise the app keeps it whole.
    return new ReadableStream<Uint8Array>(
      {
        pull: async (controller) => {
          if (await this.decision) {
            this.isRead = true;
            controller.enqueue(new Uint8Array(await buffer(this.incoming)));
          }

          controller.close();
        },
      },
      // Constraint: no pull before a reader asks, so an unread body never touches the visitor's stream.
      { highWaterMark: 0 },
    );
  }

  decide(isRelayed: boolean): void {
    this.resolveDecision?.(isRelayed);
  }

  wasRead(): boolean {
    return this.isRead;
  }
}
