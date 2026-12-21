import { type IncomingMessage } from 'node:http';
import { NO_HEAD } from '../contract.js';

// Constraint: keyed by the native request, so the tags live exactly as long as the request the template renders.
const HEADS = new WeakMap<IncomingMessage, string>();

export function rememberHead(incoming: IncomingMessage, head: string): void {
  HEADS.set(incoming, head);
}

export function axgradeHead(incoming: IncomingMessage): string {
  return HEADS.get(incoming) ?? NO_HEAD;
}
