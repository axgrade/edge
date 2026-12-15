import { type ServerResponse } from 'node:http';
import { HoldState } from '../enums/hold-state.enum.js';
import { clearHeaders, type CoreAnswer } from './node-response.js';

type HeldChunk = string | Uint8Array;
type EndArguments = [chunk?: HeldChunk | (() => void), ...rest: unknown[]];

interface NativeWriters {
  writeHead: ServerResponse['writeHead'];
  write: ServerResponse['write'];
  end: ServerResponse['end'];
  flushHeaders: ServerResponse['flushHeaders'];
}

interface HeldCall {
  replay: () => void;
  status: number;
  bytes: number;
}

export interface OriginHoldDeps {
  native: ServerResponse;
  // Constraint: Koa writes ctx.body after its middleware chain returns, so its start resolves with the status instead.
  start: () => Promise<number> | undefined;
  limitBytes: number;
  notFoundLimitBytes: number;
}

export class OriginHold {
  private state = HoldState.Idle;
  private answered: Promise<Response> | undefined;
  private heldBytes = 0;
  private status: number | undefined;
  private readonly queue: (() => void)[] = [];
  private readonly writers: NativeWriters;
  private announce: ((status: number) => void) | undefined;

  constructor(private readonly deps: OriginHoldDeps) {
    const { native } = deps;

    this.writers = {
      writeHead: native.writeHead.bind(native),
      write: native.write.bind(native),
      end: native.end.bind(native),
      flushHeaders: native.flushHeaders.bind(native),
    };
  }

  answer(): Promise<Response> {
    this.answered ??= this.capture();

    return this.answered;
  }

  settle(answer: CoreAnswer | undefined): boolean {
    if (this.state !== HoldState.Holding) {
      return this.state !== HoldState.Idle;
    }

    if (answer === undefined) {
      this.release();

      return true;
    }

    this.replace(answer);

    return true;
  }

  private async capture(): Promise<Response> {
    const status = new Promise<number>((resolve) => {
      this.announce = resolve;
    });

    this.state = HoldState.Holding;
    this.intercept();

    const finished = this.deps.start() ?? status;

    return new Response(null, {
      status: await Promise.race([status, finished]),
    });
  }

  private intercept(): void {
    const { native } = this.deps;
    const { writeHead, write, end, flushHeaders } = this.writers;

    // Constraint: the first of these calls is the origin's answer; until the core decides, nothing reaches the socket.
    Object.assign(native, {
      writeHead: (status: number, ...rest: unknown[]) => {
        this.hold({
          replay: () => {
            Reflect.apply(writeHead, native, [status, ...rest]);
          },
          status,
          bytes: 0,
        });

        return native;
      },
      write: (chunk: HeldChunk, ...rest: unknown[]) => {
        this.hold({
          replay: () => {
            Reflect.apply(write, native, [chunk, ...rest]);
          },
          status: native.statusCode,
          bytes: Buffer.byteLength(chunk),
        });

        return true;
      },
      end: (...args: EndArguments) => {
        const [chunk] = args;

        this.hold({
          replay: () => {
            Reflect.apply(end, native, args);
          },
          status: native.statusCode,
          bytes:
            chunk === undefined || typeof chunk === 'function'
              ? 0
              : Buffer.byteLength(chunk),
        });

        return native;
      },
      flushHeaders: () => {
        this.hold({
          replay: () => {
            flushHeaders();
          },
          status: native.statusCode,
          bytes: 0,
        });
      },
    });
  }

  private hold({ replay, status, bytes }: HeldCall): void {
    // Constraint: once the core's file is sent, the origin's later writes are dropped instead of failing after end.
    if (this.state === HoldState.Replaced) {
      return;
    }

    this.queue.push(replay);
    this.heldBytes += bytes;
    this.status ??= status;
    this.announce?.(status);

    // Constraint: a 404 may become the core's file, so it is held longer than any other answer.
    const limitBytes =
      this.status === 404 ? this.deps.notFoundLimitBytes : this.deps.limitBytes;

    if (this.heldBytes > limitBytes) {
      this.release();
    }
  }

  private release(): void {
    this.state = HoldState.Released;
    Object.assign(this.deps.native, this.writers);

    for (const replay of this.queue.splice(0)) {
      replay();
    }
  }

  private replace({ response, body }: CoreAnswer): void {
    const { native } = this.deps;

    this.state = HoldState.Replaced;

    // Order: headers the origin set for its 404 must not leak into the core's file.
    clearHeaders(native);

    this.writers.writeHead(
      response.status,
      Object.fromEntries(response.headers),
    );

    this.writers.end(body);
  }
}
