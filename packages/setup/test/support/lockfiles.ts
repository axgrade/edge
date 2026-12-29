import { LockfileName } from '../../src/enums/lockfile-name.enum.js';
import { type SetupPlan } from '../../src/index.js';
import { type LockfileInput } from '../../src/lockfile.js';
import {
  type FileContents,
  filesOf,
  nextSite,
  planOf,
} from './repositories.js';

const HASH = 'sha512-AAAA==';

export interface LockfileFixture {
  name: LockfileName;
  before: string;
  after: string;
  // The same change plus a new version of a package that is not ours.
  withOtherChange: string;
}

function npmLockfile(ours: boolean, react = '19.0.0'): string {
  const registry = 'https://registry.npmjs.org';

  return `${JSON.stringify(
    {
      name: 'shop',
      lockfileVersion: 3,
      requires: true,
      packages: {
        '': {
          name: 'shop',
          dependencies: {
            ...(ours ? { '@axgrade/edge-next': '^0.2.1' } : {}),
            next: '15.5.29',
            react: '19.0.0',
          },
        },
        ...(ours
          ? {
              'node_modules/@axgrade/edge-core': {
                version: '0.2.0',
                resolved: `${registry}/@axgrade/edge-core/-/edge-core-0.2.0.tgz`,
                integrity: HASH,
              },
              'node_modules/@axgrade/edge-next': {
                version: '0.2.1',
                resolved: `${registry}/@axgrade/edge-next/-/edge-next-0.2.1.tgz`,
                integrity: HASH,
                dependencies: { '@axgrade/edge-core': '^0.2.0' },
              },
            }
          : {}),
        'node_modules/react': {
          version: react,
          resolved: `${registry}/react/-/react-${react}.tgz`,
          integrity: HASH,
        },
      },
    },
    null,
    2,
  )}\n`;
}

function pnpmLockfile(ours: boolean, react = '19.0.0'): string {
  const importer = ours
    ? "      '@axgrade/edge-next':\n        specifier: ^0.2.1\n        version: 0.2.1(react@19.0.0)\n"
    : '';

  const packages = ours
    ? `  '@axgrade/edge-core@0.2.0':\n    resolution: {integrity: ${HASH}}\n\n  '@axgrade/edge-next@0.2.1':\n    resolution: {integrity: ${HASH}}\n    peerDependencies:\n      react: '>=18.2.0'\n\n`
    : '';

  const snapshots = ours
    ? "  '@axgrade/edge-core@0.2.0': {}\n\n  '@axgrade/edge-next@0.2.1(react@19.0.0)':\n    dependencies:\n      '@axgrade/edge-core': 0.2.0\n      react: 19.0.0\n\n"
    : '';

  return `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:

  .:
    dependencies:
${importer}      react:
        specifier: 19.0.0
        version: ${react}

packages:

${packages}  react@${react}:
    resolution: {integrity: ${HASH}}

snapshots:

${snapshots}  react@${react}: {}
`;
}

function classicLockfile(ours: boolean, react = '19.0.0'): string {
  const registry = 'https://registry.yarnpkg.com';

  const added = ours
    ? `"@axgrade/edge-core@^0.2.0":\n  version "0.2.0"\n  resolved "${registry}/@axgrade/edge-core/-/edge-core-0.2.0.tgz#a"\n\n"@axgrade/edge-next@^0.2.1":\n  version "0.2.1"\n  resolved "${registry}/@axgrade/edge-next/-/edge-next-0.2.1.tgz#b"\n  dependencies:\n    "@axgrade/edge-core" "^0.2.0"\n\n`
    : '';

  return `# yarn lockfile v1


${added}react@19.0.0, react@^19.0.0:
  version "${react}"
  resolved "${registry}/react/-/react-${react}.tgz#c"
`;
}

function berryLockfile(ours: boolean, react = '19.0.0'): string {
  const added = ours
    ? `"@axgrade/edge-core@npm:^0.2.0":\n  version: 0.2.0\n  resolution: "@axgrade/edge-core@npm:0.2.0"\n\n"@axgrade/edge-next@npm:^0.2.1":\n  version: 0.2.1\n  resolution: "@axgrade/edge-next@npm:0.2.1"\n  dependencies:\n    "@axgrade/edge-core": "npm:^0.2.0"\n\n`
    : '';

  const site = ours ? '    "@axgrade/edge-next": "npm:^0.2.1"\n' : '';

  return `__metadata:
  version: 8
  cacheKey: 10c0

${added}"react@npm:19.0.0":
  version: ${react}
  resolution: "react@npm:${react}"

"shop@workspace:.":
  version: 0.0.0-use.local
  resolution: "shop@workspace:."
  dependencies:
${site}    react: "npm:19.0.0"
  languageName: unknown
`;
}

type LockfileText = (ours: boolean, react?: string) => string;

function fixtureOf(name: LockfileName, text: LockfileText): LockfileFixture {
  return {
    name,
    before: text(false),
    after: text(true),
    withOtherChange: text(true, '19.0.1'),
  };
}

export const NPM = fixtureOf(LockfileName.Npm, npmLockfile);
export const PNPM = fixtureOf(LockfileName.Pnpm, pnpmLockfile);
export const YARN_CLASSIC = fixtureOf(LockfileName.Yarn, classicLockfile);
export const YARN_BERRY = fixtureOf(LockfileName.Yarn, berryLockfile);

export function siteWith(
  { name, before }: LockfileFixture,
  changes: FileContents = {},
): FileContents {
  return nextSite({ [name]: before, ...changes });
}

export function lockfileInput(contents: FileContents): LockfileInput {
  const plan: SetupPlan = planOf(contents);

  return { files: filesOf(contents), plan };
}
