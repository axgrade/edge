import {
  ANSWERED_METHODS,
  DOMAIN_PROOF_CACHE_CONTROL,
  DOMAIN_PROOF_PATH,
  HEADER,
  HTTP_METHOD,
  NOSNIFF,
  PLAIN_TEXT_CONTENT_TYPE,
} from '../contract.js';

export interface DomainProofInput {
  method: string;
  // Constraint: the address on the site's own host, not on the one the server listens on.
  url: URL;
  domainProof: string;
  hosts: readonly string[];
}

export function domainProofResponse({
  method,
  url,
  domainProof,
  hosts,
}: DomainProofInput): Response | undefined {
  const isAsked =
    url.pathname === DOMAIN_PROOF_PATH &&
    ANSWERED_METHODS.has(method) &&
    hosts.includes(url.hostname);

  return isAsked
    ? new Response(method === HTTP_METHOD.head ? null : domainProof, {
        headers: {
          [HEADER.contentType]: PLAIN_TEXT_CONTENT_TYPE,
          [HEADER.contentTypeOptions]: NOSNIFF,
          [HEADER.cacheControl]: DOMAIN_PROOF_CACHE_CONTROL,
        },
      })
    : undefined;
}
