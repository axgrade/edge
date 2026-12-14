import type { Config } from '@netlify/edge-functions';
import {
  DISCOVERY_PATHS,
  FUNCTION_CONFIG,
  MARKDOWN_TWIN_SUFFIX,
  NOT_A_PLAIN_PREFIX,
  PATH_WILDCARD,
  PLAIN_PREFIX,
  PROBE_PATH,
} from './contract.js';

export type ApprovedPrefix = `/${string}`;

// Workaround: Config types `method` without HEAD, which the Netlify bundler accepts (it uppercases any name).
export interface EdgeFunctionConfig {
  cache: Config['cache'];
  onError: Config['onError'];
  method: readonly string[];
  path: ApprovedPrefix[];
}

const SLASHES_AROUND = /^\/+|\/+$/g;
const REMOVED = '';

export function edgeFunctionConfig(
  prefixes: ApprovedPrefix[],
): EdgeFunctionConfig {
  return {
    ...FUNCTION_CONFIG,
    path: [...prefixes.flatMap(pathsUnder), ...DISCOVERY_PATHS, PROBE_PATH],
  };
}

function pathsUnder(prefix: ApprovedPrefix): ApprovedPrefix[] {
  if (!PLAIN_PREFIX.test(prefix)) {
    throw new TypeError(`${JSON.stringify(prefix)} ${NOT_A_PLAIN_PREFIX}`);
  }

  const segments = prefix.replace(SLASHES_AROUND, REMOVED);

  if (segments.length === 0) {
    return [PATH_WILDCARD];
  }

  // Constraint: a prefix covers itself, every path below it and its `.md` twin (contract §2).
  return [
    `/${segments}`,
    `/${segments}${PATH_WILDCARD}`,
    `/${segments}${MARKDOWN_TWIN_SUFFIX}`,
  ];
}
