import {
  type NextFetchEvent,
  type NextMiddleware,
  type NextRequest,
  type NextResponse,
} from 'next/server.js';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { withAxgrade } from '../src/index.js';

type NextAnswer = ReturnType<NextMiddleware>;

// Constraint: the published types of next-auth 4 (withAuth), Auth.js 5 (auth), Clerk and next-intl, copied so this package does not depend on them.
interface Session {
  token: Record<string, unknown> | null;
}

interface SessionRequest extends NextRequest {
  nextauth: Session;
}

type NextAuthMiddleware = (
  request: SessionRequest,
  event: NextFetchEvent,
) => NextAnswer | Promise<NextAnswer>;

interface RouteContext {
  params: Promise<Record<string, string | string[] | undefined>>;
}

type AuthJsMiddleware = (
  request: NextRequest,
  context: RouteContext,
) => Response | Promise<Response>;

type IntlMiddleware = (request: NextRequest) => NextResponse;

const answer = (): Response => new Response(null);
const nextAuth: NextAuthMiddleware = answer;
const authJs: AuthJsMiddleware = answer;
const clerk: NextMiddleware = answer;

describe('the type of the middleware', () => {
  it('accepts the middleware of the common libraries as it is', () => {
    const options = { key: '' };

    expect(withAxgrade(nextAuth, options)).toBe(nextAuth);
    expect(withAxgrade(authJs, options)).toBe(authJs);
    expect(withAxgrade(clerk, options)).toBe(clerk);

    expectTypeOf<IntlMiddleware>().toExtend<NextMiddleware>();
  });

  it('still types the parameters of an inline function', () => {
    const wrapped = withAxgrade(
      (request, event) => {
        expectTypeOf(request).toEqualTypeOf<NextRequest>();
        expectTypeOf(event).toEqualTypeOf<NextFetchEvent>();
      },
      { key: '' },
    );

    expectTypeOf(wrapped).toEqualTypeOf<NextMiddleware>();
  });

  it('refuses what is not a middleware', () => {
    expectTypeOf<string>().not.toExtend<Parameters<typeof withAxgrade>[0]>();

    expectTypeOf(() => 'text').not.toExtend<
      Parameters<typeof withAxgrade>[0]
    >();
  });
});
