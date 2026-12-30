import { PLATFORM_TOKEN_HEADER, REQUEST_CONTEXT } from './contract.js';

interface RequestContext {
  headers?: Readonly<Record<string, string | undefined>>;
}

interface ContextReader {
  get?: () => RequestContext | undefined;
}

interface ContextHolder {
  [REQUEST_CONTEXT]?: ContextReader;
}

export function platformTokenOf(request: Request): string | undefined {
  const scope: typeof globalThis & ContextHolder = globalThis;
  const context = scope[REQUEST_CONTEXT]?.get?.();
  const fromContext = context?.headers?.[PLATFORM_TOKEN_HEADER];

  return fromContext ?? request.headers.get(PLATFORM_TOKEN_HEADER) ?? undefined;
}
