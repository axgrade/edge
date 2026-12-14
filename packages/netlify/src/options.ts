// Constraint: Netlify.env; the host reads only KEY_VARIABLE and GATEWAY_URL_VARIABLE from it.
export interface NetlifyEnvironment {
  get: (name: string) => string | undefined;
}

export interface NetlifyNextOptions {
  sendConditionalRequest: boolean;
}

export interface NetlifyContext {
  next: (options: NetlifyNextOptions) => Promise<Response>;
  waitUntil: (work: Promise<unknown>) => void;
}
