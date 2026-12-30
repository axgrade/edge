import { describe, expect, it } from 'vitest';
import {
  type LockfileRequest,
  lockfileRequestOf,
} from '../src/lockfile/lockfile-request.js';
import { listLockfileFiles, LockfileRefusalReason } from '../src/lockfile.js';
import {
  type LockfileFixture,
  lockfileInput,
  NPM,
  PNPM,
  siteWith,
  YARN_BERRY,
  YARN_CLASSIC,
} from './support/lockfiles.js';
import { type FileContents, nextSite } from './support/repositories.js';

const NPMRC = '.npmrc';
const PNPM_WORKSPACE = 'pnpm-workspace.yaml';
const YARNRC = '.yarnrc.yml';
const PACKAGE_JSON = 'package.json';

interface SettingsCase {
  title: string;
  fixture: LockfileFixture;
  path: string;
  content: string;
}

function reasonFor(contents: FileContents): LockfileRefusalReason | undefined {
  const request = lockfileRequestOf(lockfileInput(contents));

  return typeof request === 'string' ? request : undefined;
}

function acceptedRequest(contents: FileContents): LockfileRequest {
  const request = lockfileRequestOf(lockfileInput(contents));

  if (typeof request === 'string') {
    throw new Error(`Refused: ${request}`);
  }

  return request;
}

function copiedText(contents: FileContents, path: string): string | undefined {
  return acceptedRequest(contents).files.find((file) => file.path === path)
    ?.content;
}

function dependingOn(range: string): string {
  return JSON.stringify({ dependencies: { next: '15.5.29', other: range } });
}

describe('the package manager', () => {
  it('is refused when there is no lockfile', () => {
    expect(reasonFor(nextSite())).toBe(LockfileRefusalReason.LockfileMissing);
  });

  it.each([
    ['two lockfiles', siteWith(NPM, { [PNPM.name]: PNPM.before })],
    ['Bun', nextSite({ 'bun.lock': '{}' })],
    [
      'a package.json that names another manager',
      siteWith(NPM, {
        [PACKAGE_JSON]:
          '{"packageManager":"pnpm@10.0.0","dependencies":{"next":"15.5.29"}}',
      }),
    ],
  ])('is refused as unclear with %s', (_, contents) => {
    expect(reasonFor(contents)).toBe(LockfileRefusalReason.ManagerUnclear);
  });

  it('is refused when the lockfile has an old format', () => {
    const contents = siteWith(PNPM, { [PNPM.name]: 'lockfileVersion: 5.4\n' });

    expect(reasonFor(contents)).toBe(
      LockfileRefusalReason.LockfileVersionUnsupported,
    );
  });
});

describe('a private registry', () => {
  it.each<SettingsCase>([
    {
      title: '.npmrc',
      fixture: NPM,
      path: NPMRC,
      content: 'registry=https://npm.example/\n',
    },
    {
      title: '.npmrc scope',
      fixture: PNPM,
      path: NPMRC,
      content: '@shop:registry=https://npm.example/\n',
    },
    {
      title: '.npmrc credential',
      fixture: NPM,
      path: NPMRC,
      content: '//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n',
    },
    {
      title: '.yarnrc',
      fixture: YARN_CLASSIC,
      path: '.yarnrc',
      content: 'registry "https://npm.example"\n',
    },
    {
      title: '.yarnrc.yml',
      fixture: YARN_BERRY,
      path: YARNRC,
      content: 'npmScopes:\n  shop: {}\n',
    },
    {
      title: 'pnpm-workspace.yaml',
      fixture: PNPM,
      path: PNPM_WORKSPACE,
      content: 'registries:\n  default: https://npm.example/\n',
    },
  ])('is refused from $title', ({ fixture, path, content }) => {
    expect(reasonFor(siteWith(fixture, { [path]: content }))).toBe(
      LockfileRefusalReason.PrivateRegistry,
    );
  });

  it('is refused from the lockfile', () => {
    const lockfile = NPM.before.replace('registry.npmjs.org', 'npm.example');

    expect(reasonFor(siteWith(NPM, { [NPM.name]: lockfile }))).toBe(
      LockfileRefusalReason.PrivateRegistry,
    );
  });

  it('is not confused with the public one', () => {
    const contents = siteWith(NPM, {
      [NPMRC]: 'registry=https://registry.npmjs.org/\n',
    });

    expect(reasonFor(contents)).toBeUndefined();
  });
});

describe('a dependency from outside the registry', () => {
  it.each([
    'git+ssh://git@github.com/a/b.git',
    'a/b',
    'https://example.com/a.tgz',
    'file:../a',
    'link:../a',
    'patch:other@1.0.0#a.patch',
  ])('is refused: %s', (range) => {
    const contents = siteWith(NPM, { [PACKAGE_JSON]: dependingOn(range) });

    expect(reasonFor(contents)).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });

  it('is found behind a repeated key', () => {
    const contents = siteWith(NPM, {
      [PACKAGE_JSON]:
        '{"dependencies":{"next":"15.5.29"},"overrides":{},"overrides":{"other":"a/b"}}',
    });

    expect(reasonFor(contents)).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });

  it('is refused from an override in the settings', () => {
    const contents = siteWith(PNPM, {
      [PNPM_WORKSPACE]: 'overrides:\n  other: github:a/b\n',
    });

    expect(reasonFor(contents)).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });

  it.each(['^1.0.0', 'latest', 'npm:@a/b@1.0.0', 'workspace:*', 'catalog:'])(
    'is not confused with %s',
    (range) => {
      const contents = siteWith(NPM, { [PACKAGE_JSON]: dependingOn(range) });

      expect(reasonFor(contents)).toBeUndefined();
    },
  );
});

describe('settings that run code', () => {
  it.each<SettingsCase>([
    {
      title: '.pnpmfile.cjs',
      fixture: PNPM,
      path: '.pnpmfile.cjs',
      content: '',
    },
    {
      title: 'pnpmfile in .npmrc',
      fixture: PNPM,
      path: NPMRC,
      content: 'pnpmfile=hooks.cjs\n',
    },
    {
      title: 'configDependencies',
      fixture: PNPM,
      path: PNPM_WORKSPACE,
      content: 'configDependencies:\n  a: 1.0.0\n',
    },
    {
      title: 'a Yarn plugin of a third party',
      fixture: YARN_BERRY,
      path: YARNRC,
      content: 'plugins:\n  - path: .yarn/plugins/other.cjs\n',
    },
    {
      title: 'a file that is not plain YAML',
      fixture: PNPM,
      path: PNPM_WORKSPACE,
      content: '{packages: [a]}',
    },
  ])('are refused: $title', ({ fixture, path, content }) => {
    expect(reasonFor(siteWith(fixture, { [path]: content }))).toBe(
      LockfileRefusalReason.SettingsUnsupported,
    );
  });

  it('leave yarnPath and variables out of the copy', () => {
    const yarnrc = 'yarnPath: .yarn/releases/yarn.cjs\nnodeLinker: pnp\n';

    const npmrc =
      'legacy-peer-deps=true\nmin-release-age=${DAYS}\nfund=false\n';

    expect(copiedText(siteWith(YARN_BERRY, { [YARNRC]: yarnrc }), YARNRC)).toBe(
      'nodeLinker: pnp\n',
    );

    expect(copiedText(siteWith(NPM, { [NPMRC]: npmrc }), NPMRC)).toBe(
      'legacy-peer-deps=true\n',
    );
  });
});

describe('the files to read', () => {
  it('are the manifests, lockfiles and settings outside node_modules', () => {
    const tree = [
      PACKAGE_JSON,
      'app/page.tsx',
      'apps/shop/yarn.lock',
      'node_modules/a/package.json',
      PNPM_WORKSPACE,
    ];

    expect(listLockfileFiles(tree)).toEqual([
      PACKAGE_JSON,
      'apps/shop/yarn.lock',
      PNPM_WORKSPACE,
    ] satisfies string[]);
  });
});

describe('a proxy in the settings of the repository', () => {
  it.each<SettingsCase>([
    {
      title: 'npm',
      fixture: NPM,
      path: NPMRC,
      content: 'proxy=http://proxy.example\nhttps-proxy=http://proxy.example\n',
    },
    {
      title: 'pnpm',
      fixture: PNPM,
      path: PNPM_WORKSPACE,
      content: 'packages:\n  - .\nhttpsProxy: http://proxy.example\n',
    },
    {
      title: 'classic Yarn',
      fixture: YARN_CLASSIC,
      path: '.yarnrc',
      content: 'https-proxy "http://proxy.example"\n',
    },
    {
      title: 'Yarn',
      fixture: YARN_BERRY,
      path: YARNRC,
      content: 'httpsProxy: "http://proxy.example"\n',
    },
  ])('does not reach the manager: $title', ({ fixture, path, content }) => {
    const copied = copiedText(siteWith(fixture, { [path]: content }), path);

    expect(copied).toBeDefined();
    expect(copied).not.toContain('proxy.example');
  });
});
