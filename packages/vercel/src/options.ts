// Constraint: process.env on Vercel; the host reads only the variables named in contract.ts from it.
export type VercelEnvironment = Readonly<Record<string, string | undefined>>;

export interface VercelMiddlewareOptions {
  hosts?: readonly string[] | undefined;
  installation?: string | undefined;
  domainProof?: string | undefined;
}

export interface VercelRequestContext {
  waitUntil: (work: Promise<unknown>) => void;
}
