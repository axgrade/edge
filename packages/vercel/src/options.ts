// Constraint: process.env on Vercel; the host reads only KEY_VARIABLE and GATEWAY_URL_VARIABLE from it.
export type VercelEnvironment = Readonly<Record<string, string | undefined>>;

export interface VercelRequestContext {
  waitUntil: (work: Promise<unknown>) => void;
}
