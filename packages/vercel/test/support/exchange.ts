const HOUR_SECONDS = 3600;

export const PLATFORM_TOKEN = 'platform-token';
export const EXCHANGED_TOKEN = 'exchanged-token';
export const INSTALLATION = 'inst_public_1';
export const TOKEN_HEADER = 'x-vercel-oidc-token';

export type ExchangeAnswer = () => Response | Promise<Response>;

export const exchanged: ExchangeAnswer = () =>
  Response.json({
    token: EXCHANGED_TOKEN,
    expiry: Math.floor(Date.now() / 1000) + HOUR_SECONDS,
  });

export function aborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => {
      reject(new Error('aborted'));
    });
  });
}
