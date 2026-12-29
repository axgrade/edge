import {
  EMPTY,
  FILE_MATCHERS,
  LIST_SEPARATOR,
  NEXT_HOST,
  PAGE_MATCHER,
  SINGLE_QUOTE,
  VERCEL_HOST,
} from './contract.js';
import { quoted } from './source-edits.js';

export interface WrapperCall {
  middleware: string;
  hosts: readonly string[];
  quote: string;
}

export function wrapperCall({ middleware, hosts, quote }: WrapperCall): string {
  if (hosts.length === 0) {
    return `${NEXT_HOST.wrapper}(${middleware})`;
  }

  const list = hosts.map((host) => quoted(host, quote)).join(LIST_SEPARATOR);

  return `${NEXT_HOST.wrapper}(${middleware || String(undefined)}, { hosts: [${list}] })`;
}

export function nextMiddlewareSource(hosts: readonly string[]): string {
  const call = wrapperCall({ middleware: EMPTY, hosts, quote: SINGLE_QUOTE });

  return `import { ${NEXT_HOST.wrapper} } from '${NEXT_HOST.name}';

export default ${call};

${matcherSource()}`;
}

export function vercelMiddlewareSource(): string {
  return `import { ${VERCEL_HOST.factory} } from '${VERCEL_HOST.name}';

${matcherSource()}
export default ${VERCEL_HOST.factory}(process.env);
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
