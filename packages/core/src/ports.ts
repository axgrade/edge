export interface EdgeContext {
  next: (request: Request) => Promise<Response>;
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
