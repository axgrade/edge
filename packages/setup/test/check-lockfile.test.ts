import { describe, expect, it } from 'vitest';
import {
  checkLockfile,
  LockfileKind,
  type LockfileOutcome,
  LockfileRefusalReason,
} from '../src/lockfile.js';
import {
  type LockfileFixture,
  lockfileInput,
  NPM,
  PNPM,
  siteWith,
  YARN_BERRY,
  YARN_CLASSIC,
} from './support/lockfiles.js';
import { nextSite } from './support/repositories.js';

const OTHER_CHANGED = {
  kind: LockfileKind.Refused,
  reason: LockfileRefusalReason.OtherDependencyChanged,
} satisfies LockfileOutcome;

function check(fixture: LockfileFixture, lockfile: string): LockfileOutcome {
  return checkLockfile({ ...lockfileInput(siteWith(fixture)), lockfile });
}

describe.each([
  ['npm', NPM],
  ['pnpm', PNPM],
  ['classic Yarn', YARN_CLASSIC],
  ['Yarn', YARN_BERRY],
])('a lockfile of %s made by another process', (_, fixture) => {
  it('is returned with its path when only our packages were added', () => {
    expect(check(fixture, fixture.after)).toMatchObject({
      kind: LockfileKind.Updated,
      file: { path: fixture.name, content: fixture.after },
    });
  });

  it('is refused when another dependency changed', () => {
    expect(check(fixture, fixture.withOtherChange)).toEqual(OTHER_CHANGED);
  });

  it('is refused when our package was not added', () => {
    expect(check(fixture, fixture.before)).toEqual(OTHER_CHANGED);
  });

  it('is refused when it is not a lockfile', () => {
    expect(check(fixture, 'not a lockfile')).toEqual(OTHER_CHANGED);
  });
});

describe('the check', () => {
  it.each([
    ['npm', NPM],
    ['classic Yarn', YARN_CLASSIC],
  ])(
    'refuses our package from an address outside the registries: %s',
    (_, fixture) => {
      const lockfile = fixture.after.replace(
        /https:\/\/[^/]+\/@axgrade\/edge-next/,
        'https://host.example/@axgrade/edge-next',
      );

      expect(lockfile).not.toBe(fixture.after);
      expect(check(fixture, lockfile)).toEqual(OTHER_CHANGED);
    },
  );

  it('refuses a change in the first document that pnpm 12 writes', () => {
    const leading = "---\nlockfileVersion: '9.0'\n\n---\n";

    const input = lockfileInput(
      siteWith(PNPM, { [PNPM.name]: `${leading}${PNPM.before}` }),
    );

    const kept = checkLockfile({
      ...input,
      lockfile: `${leading}${PNPM.after}`,
    });

    const dropped = checkLockfile({ ...input, lockfile: PNPM.after });

    expect(kept.kind).toBe(LockfileKind.Updated);
    expect(dropped).toEqual(OTHER_CHANGED);
  });

  it('refuses the repository for the reason updateLockfile gives', () => {
    const outcome = checkLockfile({
      ...lockfileInput(nextSite()),
      lockfile: NPM.after,
    });

    expect(outcome).toEqual({
      kind: LockfileKind.Refused,
      reason: LockfileRefusalReason.LockfileMissing,
    } satisfies LockfileOutcome);
  });

  it('has nothing to write when the plan adds no dependency', () => {
    const { files, plan } = lockfileInput(siteWith(NPM));

    const outcome = checkLockfile({
      files,
      plan: { ...plan, dependencies: [] },
      lockfile: NPM.after,
    });

    expect(outcome).toEqual({
      kind: LockfileKind.Unchanged,
    } satisfies LockfileOutcome);
  });
});
