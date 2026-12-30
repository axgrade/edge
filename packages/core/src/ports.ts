import { type InjectHead } from './web/head-links.js';

export interface EdgeContext {
  next: (request: Request) => Promise<Response>;
  // Constraint: a host that can rewrite the origin's html adds these tags to its <head>; the others announce by Link header only.
  injectHead?: InjectHead | undefined;
  waitUntil?: (work: Promise<unknown>) => void;
  clientIp?: string | undefined;
}

export interface IssuedToken {
  token: string;
  expiresAt: number;
}

// Constraint: a host whose platform vouches for the site gives this instead of an edge key; undefined means no token right now.
export interface InstallationIdentity {
  installation: string;
  issueToken: () => Promise<IssuedToken | undefined>;
}

export interface Clock {
  now: () => number;
  // Constraint: a host or test may supply its own timer; without one the core uses setTimeout.
  sleep?: (ms: number) => Promise<void>;
}

export interface RepresentationCache {
  get: (key: string) => Promise<string | undefined>;
  put: (key: string, markdown: string) => Promise<void>;
}
