/// <reference types="node" />
import { createInterface } from 'node:readline/promises';
import { LINE_FEED } from '../contract.js';

export interface TerminalStreams {
  input: NodeJS.ReadStream;
  output: NodeJS.WriteStream;
}

const YES = /^y(?:es)?$/i;

export interface TerminalPort {
  write(text: string): void;
  confirm(question: string): Promise<boolean>;
}

export class Terminal implements TerminalPort {
  constructor(private readonly streams: TerminalStreams) {}

  write(text: string): void {
    this.streams.output.write(`${text}${LINE_FEED}`);
  }

  async confirm(question: string): Promise<boolean> {
    // Constraint: nothing is written unless a person answers; a pipe or a CI job counts as no.
    if (!this.streams.input.isTTY) {
      return false;
    }

    const prompt = createInterface(this.streams);
    const answer = await prompt.question(question);

    prompt.close();

    return YES.test(answer.trim());
  }
}
