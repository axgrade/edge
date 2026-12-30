import { type TerminalPort } from '../../src/command/terminal.js';

export class FakeTerminal implements TerminalPort {
  text = '';

  constructor(private readonly answer: boolean) {}

  write(text: string): void {
    this.text += `${text}\n`;
  }

  confirm(): Promise<boolean> {
    return Promise.resolve(this.answer);
  }
}
