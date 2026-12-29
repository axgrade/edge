import { describe, expect, it } from 'vitest';
import { lockfileRequestOf } from '../src/lockfile/lockfile-request.js';
import { LockfileRefusalReason } from '../src/lockfile.js';
import {
  COMMON_BERRY,
  COMMON_CLASSIC,
  COMMON_NPM,
  COMMON_PNPM,
  npmFixtureWith,
} from './support/common-lockfiles.js';
import {
  type LockfileFixture,
  lockfileInput,
  NPM,
  PNPM,
  siteWith,
  YARN_BERRY,
  YARN_CLASSIC,
} from './support/lockfiles.js';
import { type FileContents } from './support/repositories.js';

const URL = 'https://host.example/x.tgz';
const REFUSED = 'is refused: $title';
const INTEGRITY = 'integrity: sha512-AAAA==';

function reasonFor(contents: FileContents): LockfileRefusalReason | undefined {
  const request = lockfileRequestOf(lockfileInput(contents));

  return typeof request === 'string' ? request : undefined;
}

function lockedReason(
  fixture: LockfileFixture,
  lockfile: string,
): LockfileRefusalReason | undefined {
  return reasonFor(siteWith(fixture, { [fixture.name]: lockfile }));
}

describe('a common lockfile', () => {
  it.each([
    { title: 'npm', fixture: NPM, lockfile: COMMON_NPM },
    { title: 'pnpm', fixture: PNPM, lockfile: COMMON_PNPM },
    { title: 'classic Yarn', fixture: YARN_CLASSIC, lockfile: COMMON_CLASSIC },
    { title: 'Yarn', fixture: YARN_BERRY, lockfile: COMMON_BERRY },
  ])('is accepted: $title', ({ fixture, lockfile }) => {
    expect(lockedReason(fixture, lockfile)).toBeUndefined();
  });
});

interface FormCase {
  title: string;
  form: string;
}

describe('a source that npm accepts from its lockfile', () => {
  it.each([
    {
      title: 'a version',
      entry: { resolved: undefined, version: 'git+ssh://host/x' },
    },
    { title: 'a shorthand', entry: { resolved: 'a/b' } },
    { title: 'a dependency', entry: { dependencies: { a: URL } } },
    {
      title: 'an optional dependency',
      entry: { optionalDependencies: { a: 'github:a/b' } },
    },
    { title: 'a peer', entry: { peerDependencies: { a: URL } } },
  ])(REFUSED, ({ entry }) => {
    const fixture = npmFixtureWith(entry);

    expect(lockedReason(fixture, fixture.before)).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });
});

describe('a form that pnpm does not write', () => {
  it.each<FormCase>([
    {
      title: 'a quoted tarball',
      form: `    resolution: {${INTEGRITY}, "tarball": ${URL}}`,
    },
    {
      title: 'a quoted resolution',
      form: `    "resolution": {${INTEGRITY}, tarball: ${URL}}`,
    },
    {
      title: 'a quoted resolution of the registry',
      form: `    'resolution': {${INTEGRITY}}`,
    },
    {
      title: 'a tarball below',
      form: `    resolution:\n      ${INTEGRITY}\n      tarball: ${URL}`,
    },
    {
      title: 'a quoted tarball below',
      form: `    resolution:\n      ${INTEGRITY}\n      "tarball": ${URL}`,
    },
    {
      title: 'a map over two lines',
      form: `    resolution: {${INTEGRITY},\n      tarball: ${URL}}`,
    },
    {
      title: 'an escaped tarball',
      form: `    resolution: {${INTEGRITY}, "t\\x61rball": ${URL}}`,
    },
    {
      title: 'a tag',
      form: `    resolution: !!map {${INTEGRITY}, tarball: ${URL}}`,
    },
    {
      title: 'an anchor',
      form: `    resolution: &a {${INTEGRITY}, tarball: ${URL}}`,
    },
    {
      title: 'a quoted repo',
      form: `    resolution: {commit: aa, "repo": ${URL}, type: git}`,
    },
    {
      title: 'a repo below',
      form: `    resolution:\n      commit: aa\n      repo: ${URL}\n      type: git`,
    },
    {
      title: 'a directory outside the repository',
      form: '    resolution: {directory: ../../x, type: directory}',
    },
    {
      title: 'a carriage return',
      form: `    resolution: {${INTEGRITY}}\r    x: {tarball: ${URL}}`,
    },
    {
      title: 'an explicit key',
      form: `    ? resolution\n    : {${INTEGRITY}, tarball: ${URL}}`,
    },
    {
      title: 'an entry in one line',
      form: `    x: {resolution: {${INTEGRITY}, tarball: ${URL}}}`,
    },
  ])(REFUSED, ({ form }) => {
    const lockfile = PNPM.before.replace(/^ {4}resolution: .*$/m, form);

    expect(lockfile).not.toBe(PNPM.before);

    expect(lockedReason(PNPM, lockfile)).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });
});

describe('a form that classic Yarn does not write', () => {
  it.each<FormCase>([
    { title: 'a quoted key', form: `  "resolved" "${URL}"` },
    { title: 'an escaped key', form: `  "resolv\\u0065d" "${URL}"` },
    { title: 'a colon', form: `  resolved: "${URL}"` },
    { title: 'an escaped address', form: '  resolved "\\u0068ttps://host/x"' },
    { title: 'two spaces', form: `  resolved  "${URL}"` },
    { title: 'a deeper line', form: `      resolved "${URL}"` },
    {
      title: 'an address in a dependency',
      form: `  dependencies:\n    a "${URL}"`,
    },
    {
      title: 'a quoted section',
      form: `  "dependencies":\n    a "${URL}"`,
    },
  ])(REFUSED, ({ form }) => {
    const lockfile = YARN_CLASSIC.before.replace(/^ {2}resolved .*$/m, form);

    expect(lockfile).not.toBe(YARN_CLASSIC.before);
    expect(lockedReason(YARN_CLASSIC, lockfile)).toBeDefined();
  });

  it('is refused: a file in YAML', () => {
    const lockfile = `# yarn lockfile v1\n"a@1": {version: 1.0.0, resolved: '${URL}'}\n`;

    expect(lockedReason(YARN_CLASSIC, lockfile)).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });
});

describe('a form that Yarn does not write', () => {
  it.each<FormCase>([
    { title: 'a quoted key', form: `  "resolution": "react@${URL}"` },
    { title: 'no quotes', form: `  resolution: react@${URL}` },
    { title: 'single quotes', form: `  resolution: 'react@${URL}'` },
    { title: 'an escape', form: '  resolution: "react@\\x68ttps://host/x"' },
    { title: 'a folded text', form: `  resolution: >-\n    react@${URL}` },
    { title: 'the next line', form: `  resolution:\n    "react@${URL}"` },
    { title: 'a deeper line', form: `    resolution: "react@${URL}"` },
    {
      title: 'a patch of an address',
      form: '  resolution: "react@patch:react@https%3A//host/x#builtin<compat/a>"',
    },
    {
      title: 'an address in a dependency',
      form: `  resolution: "react@npm:19.0.0"\n  dependencies:\n    a: "${URL}"`,
    },
    {
      title: 'a quoted section',
      form: `  resolution: "react@npm:19.0.0"\n  "dependencies":\n    a: "${URL}"`,
    },
    {
      title: 'an anchor',
      form: `  resolution: &a "react@${URL}"`,
    },
  ])(REFUSED, ({ form }) => {
    const lockfile = YARN_BERRY.before.replace(
      '  resolution: "react@npm:19.0.0"',
      form,
    );

    expect(lockfile).not.toBe(YARN_BERRY.before);

    expect(lockedReason(YARN_BERRY, lockfile)).toBe(
      LockfileRefusalReason.DependencySourceUnsupported,
    );
  });
});
