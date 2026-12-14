const MIDDLEWARE_PREFIX = 'x-middleware-';

// Constraint: Vercel's dev server never copies these from a continuing middleware answer.
const SKIPPED_HEADERS = new Set([
  'content-type',
  'date',
  'connection',
  'content-length',
  'transfer-encoding',
]);

export function continuedHeaders(answer: Response): Headers {
  const headers = new Headers();

  // Constraint: models Vercel's continuation (vercel dev, server.ts): every middleware header except the
  // skipped ones is set on the response and on the request to the origin, before the origin is served.
  answer.headers.forEach((text, name) => {
    if (name.startsWith(MIDDLEWARE_PREFIX) || SKIPPED_HEADERS.has(name)) {
      return;
    }

    headers.set(name, text);
  });

  return headers;
}
