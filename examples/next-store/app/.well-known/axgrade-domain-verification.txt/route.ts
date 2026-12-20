// The https_file proof of a domain claim: the value the claim returned, set as AXGRADE_DOMAIN_VERIFICATION.
export const dynamic = 'force-dynamic';

export function GET(): Response {
  const value = process.env.AXGRADE_DOMAIN_VERIFICATION;

  if (!value) return new Response(null, { status: 404 });

  return new Response(`${value}\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
