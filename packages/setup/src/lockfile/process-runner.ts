/// <reference types="node" />
import { spawn } from 'node:child_process';
import { EMPTY } from '../contract.js';
import { stopGroup } from './stop-group.js';

export interface ProcessRequest {
  command: string;
  arguments: readonly string[];
  directory: string;
  environment: Record<string, string | undefined>;
  signal: AbortSignal;
}

export interface ProcessOutcome {
  isSuccess: boolean;
  output: string;
}

export interface ProcessPort {
  run(request: ProcessRequest): Promise<ProcessOutcome>;
}

const EXIT = 'close';
const FAILURE = 'error';
const ABORT = 'abort';
const OUTPUT = 'data';
const DISCARDED = 'ignore';
const CAPTURED = 'pipe';

export class ProcessRunner implements ProcessPort {
  private readonly keptOutput = 65_536;

  run(request: ProcessRequest): Promise<ProcessOutcome> {
    const { command, directory, environment, signal } = request;

    return new Promise((resolve, reject) => {
      signal.throwIfAborted();

      // Constraint: its own process group, so that the time limit also stops what the manager started.
      const child = spawn(command, request.arguments, {
        cwd: directory,
        env: environment,
        detached: true,
        stdio: [DISCARDED, CAPTURED, CAPTURED],
      });

      let output = EMPTY;

      const keep = (chunk: Buffer) => {
        output = `${output}${chunk.toString()}`.slice(-this.keptOutput);
      };

      const stop = () => {
        stopGroup(child.pid);
      };

      signal.addEventListener(ABORT, stop, { once: true });
      child.stdout.on(OUTPUT, keep);
      child.stderr.on(OUTPUT, keep);
      child.on(FAILURE, reject);

      child.on(EXIT, (exitCode) => {
        signal.removeEventListener(ABORT, stop);
        resolve({ isSuccess: exitCode === 0, output });
      });
    });
  }
}
