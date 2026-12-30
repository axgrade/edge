import {
  EMPTY,
  FILE_MATCHERS,
  LIST_SEPARATOR,
  NEXT_HOST,
  PAGE_MATCHER,
  SINGLE_QUOTE,
  VERCEL_HOST,
} from './contract.js';
import { type HostOptions } from './setup-plan.js';
import { quoted } from './source-edits.js';

export interface WrapperCall {
  middleware: string;
  options: HostOptions;
  quote: string;
}

export function wrapperCall({
  middleware,
  options,
  quote,
}: WrapperCall): string {
  const written = optionsSource(options, quote);

  return written === undefined
    ? `${NEXT_HOST.wrapper}(${middleware})`
    : `${NEXT_HOST.wrapper}(${middleware || String(undefined)}, ${written})`;
}

function optionsSource(
  { hosts, installation, domainProof }: HostOptions,
  quote: string,
): string | undefined {
  const list = hosts.map((host) => quoted(host, quote)).join(LIST_SEPARATOR);

  const entries = [
    hosts.length > 0 && `hosts: [${list}]`,
    installation && `installation: ${quoted(installation, quote)}`,
    domainProof && `domainProof: ${quoted(domainProof, quote)}`,
  ].filter(Boolean);

  return entries.length === 0
    ? undefined
    : `{ ${entries.join(LIST_SEPARATOR)} }`;
}

export function nextMiddlewareSource(options: HostOptions): string {
  const call = wrapperCall({
    middleware: EMPTY,
    options,
    quote: SINGLE_QUOTE,
  });

  return `import { ${NEXT_HOST.wrapper} } from '${NEXT_HOST.name}';

export default ${call};

${matcherSource()}`;
}

export function vercelMiddlewareSource(options: HostOptions): string {
  // Constraint: with a key alone the host needs no option, so the file stays as it always was.
  const isKeyOnly = !options.installation && !options.domainProof;
  const written = isKeyOnly ? undefined : optionsSource(options, SINGLE_QUOTE);
  const second = written === undefined ? EMPTY : LIST_SEPARATOR + written;

  return `import { ${VERCEL_HOST.factory} } from '${VERCEL_HOST.name}';

${matcherSource()}
export default ${VERCEL_HOST.factory}(process.env${second});
`;
}

function matcherSource(): string {
  const entries = [PAGE_MATCHER, ...FILE_MATCHERS]
    .map((entry) => `    ${quoted(entry, SINGLE_QUOTE)},\n`)
    .join(EMPTY);

  return `export const config = {
  matcher: [
${entries}  ],
};
`;
}
