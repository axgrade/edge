import { type InjectHead } from './web/head-links.js';

export interface EdgeContext {
  next: (request: Request) => Promise<Response>;
  // Constraint: a host that can rewrite the origin's html adds these <link> tags to its <head>; the others announce by Link header only.
  injectHead?: InjectHead | undefined;
  waitUntil?: (work: Promise<unknown>) => void;
  clientIp?: string | undefined;
}

export interface Clock {
  now: () => number;
}

export interface RepresentationCache {
  get: (key: string) => Promise<string | undefined>;
  put: (key: string, markdown: string) => Promise<void>;
}
