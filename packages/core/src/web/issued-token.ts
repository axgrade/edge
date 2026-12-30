import { type IssuedToken } from '../ports.js';
import {
  completeOf,
  fieldsOf,
  parseJson,
  secondsOf,
  textOf,
} from './parse-json.js';

// Constraint: the answer of a token exchange, its expiry in seconds since 1970.
interface ExchangeAnswer {
  token: string;
  expiry: number;
}

export function parseIssuedToken(text: string): IssuedToken | undefined {
  const { token, expiry } = fieldsOf<keyof ExchangeAnswer>(parseJson(text));
  const seconds = secondsOf(expiry);

  // Constraint: a token without an expiry is refused, since it could not be kept safely.
  return completeOf({
    token: textOf(token),
    expiresAt: seconds && seconds * 1000,
  });
}
