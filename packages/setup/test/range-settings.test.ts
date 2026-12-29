import { describe, expect, it } from 'vitest';
import { lockfileRequestOf } from '../src/lockfile/lockfile-request.js';
import {
  copyBerryYarnrc,
  copyPnpmWorkspace,
} from '../src/lockfile/yaml-settings-copy.js';
import { LockfileRefusalReason } from '../src/lockfile.js';
import { lockfileInput, PNPM, siteWith } from './support/lockfiles.js';

const URL = 'https://host.example/x.tgz';

const COMMON = `packages:
  - packages/*
  - '!**/test/**'

catalog:
  react: ^19.0.0 # the site's version
  "@types/react": "^19.0.0"
  'left-pad': '>=1.3.0 <2'

catalogs:
  # the previous major
  react18:
    react: 18.3.1

overrides:
  "@babel/core@<7.1.0": ">=7.1.0"
  'glob>minimatch': 3.1.2
  minimist@<1.2.6: ^1.2.6
  alias: npm:@scope/other@^1.0.0
  removed: '-'
  same: $react

packageExtensions:
  react-redux@1:
    peerDependencies:
      react: '*'
    peerDependenciesMeta:
      react:
        optional: true
`;

interface FormCase {
  title: string;
  form: string;
}

const FORMS: readonly FormCase[] = [
  { title: 'an address', form: `foo: ${URL}` },
  { title: 'a folded text', form: 'foo: >-\n  git+ssh://host/x' },
  { title: 'a literal text', form: 'foo: |\n  git+ssh://host/x' },
  { title: 'the next line', form: `foo:\n  ${URL}` },
  { title: 'the next line in quotes', form: `foo:\n  "${URL}"` },
  { title: 'escapes', form: 'foo: "\\x68ttps\\x3a\\x2f\\x2fhost\\x2fx"' },
  { title: 'an escaped key', form: 'foo: 1.0.0\n"\\x62ar": 1.0.0' },
  { title: 'an anchor', form: `foo: &a ${URL}` },
  { title: 'an anchor below', form: `foo: &a\n  bar: ${URL}` },
  { title: 'an alias', form: 'foo: *a' },
  { title: 'a tag', form: `foo: !!str ${URL}` },
  { title: 'a merge', form: '<<: *a' },
  { title: 'a map in one line', form: `foo: {bar: "${URL}"}` },
  { title: 'a list', form: `foo:\n  - ${URL}` },
  { title: 'an explicit key', form: `? foo\n: ${URL}` },
  { title: 'text over two lines', form: 'foo: 1.0.0 ||\n  2.0.0' },
  { title: 'text in quotes over two lines', form: 'foo: "1.0.0\n  2.0.0"' },
  { title: 'an alias of an address', form: `foo: npm:bar@${URL}` },
];

const SECTIONS = ['catalog', 'catalogs', 'overrides', 'packageExtensions'];

function sectionWith(section: string, form: string): string {
  return `${section}:\n${form.replace(/^/gm, '  ')}\n`;
}

describe.each(SECTIONS)('%s', (section) => {
  it.each(FORMS)('is refused with $title', ({ form }) => {
    expect(copyPnpmWorkspace(sectionWith(section, form)).problem).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });

  it('is refused in one line', () => {
    expect(copyPnpmWorkspace(`${section}: {foo: "${URL}"}\n`).problem).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });

  it.each(['', ' {}', '\n  # nothing yet'])('is accepted empty', (content) => {
    expect(
      copyPnpmWorkspace(`${section}:${content}\n`).problem,
    ).toBeUndefined();
  });
});

describe('the settings', () => {
  it('are accepted in the usual form', () => {
    expect(copyPnpmWorkspace(COMMON).problem).toBeUndefined();

    expect(
      copyPnpmWorkspace(COMMON.replaceAll('\n', '\r\n')).problem,
    ).toBeUndefined();
  });

  it('are refused in .yarnrc.yml too', () => {
    const source = sectionWith('catalog', `foo: >-\n  ${URL}`);

    expect(copyBerryYarnrc(source).problem).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });

  it('are refused when a carriage return hides a line', () => {
    const source = `autoInstallPeers: true #\roverrides:\r  foo: ${URL}\n`;

    expect(copyPnpmWorkspace(source).problem).toBe(
      LockfileRefusalReason.SettingsUnsupported,
    );
  });

  it('are refused from the packageExtensions of package.json', () => {
    const packageJson = JSON.stringify({
      dependencies: { next: '15.5.29' },
      pnpm: { packageExtensions: { a: { dependencies: { b: URL } } } },
    });

    const contents = siteWith(PNPM, { 'package.json': packageJson });

    expect(lockfileRequestOf(lockfileInput(contents))).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });
});
