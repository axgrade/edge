export interface EdgeContext {
  next: (request: Request) => Promise<Response>;
  waitUntil?: (work: Promise<unknown>) => void;
}

export interface Clock {
  now: () => number;
}

export interface RepresentationCache {
  get: (key: string) => Promise<string | undefined>;
  put: (key: string, markdown: string) => Promise<void>;
}
