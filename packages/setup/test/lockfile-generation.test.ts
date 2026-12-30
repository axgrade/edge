import { homedir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import {
  LockfileGenerator,
  type LockfileGeneratorDeps,
} from '../src/lockfile/lockfile-generator.js';
import { lockfileRequestOf } from '../src/lockfile/lockfile-request.js';
import {
  LockfileKind,
  type LockfileOutcome,
  LockfileRefusalReason,
  updateLockfile,
} from '../src/lockfile.js';
import { FakeManager } from './support/fake-manager.js';
import {
  lockfileInput,
  NPM,
  PNPM,
  siteWith,
  YARN_BERRY,
  YARN_CLASSIC,
} from './support/lockfiles.js';
import { type FileContents } from './support/repositories.js';

const PROXY = 'http://worker:secret@proxy.example:3128/';

const PROXY_VARIABLES = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'YARN_HTTP_PROXY',
  'YARN_HTTPS_PROXY',
];

function generate(
  contents: FileContents,
  runner: FakeManager,
): Promise<LockfileOutcome> {
  return generateWith(contents, { runner });
}

async function generateWith(
  contents: FileContents,
  deps: LockfileGeneratorDeps,
): Promise<LockfileOutcome> {
  const request = lockfileRequestOf(lockfileInput(contents));

  if (typeof request === 'string') {
    throw new Error(`Refused: ${request}`);
  }

  return new LockfileGenerator(deps).generate(request);
}

function refusedFor(reason: LockfileRefusalReason): LockfileOutcome {
  return { kind: LockfileKind.Refused, reason };
}

describe.each([
  ['npm', NPM],
  ['pnpm', PNPM],
  ['classic Yarn', YARN_CLASSIC],
  ['Yarn', YARN_BERRY],
])('the lockfile of %s', (_, fixture) => {
  it('is returned as the manager wrote it when only our packages were added', async () => {
    const manager = FakeManager.writing(fixture, fixture.after);

    const outcome = await generate(siteWith(fixture), manager);

    expect(outcome).toMatchObject({
      kind: LockfileKind.Updated,
      file: { path: fixture.name, content: fixture.after },
    });
  });

  it('is refused when another dependency changed', async () => {
    const texts = Array.from({ length: 4 }, () => fixture.withOtherChange);
    const manager = FakeManager.writing(fixture, ...texts);

    const outcome = await generate(siteWith(fixture), manager);

    expect(outcome).toEqual(
      refusedFor(LockfileRefusalReason.OtherDependencyChanged),
    );
  });

  it('is refused when our package was not added', async () => {
    const texts = Array.from({ length: 4 }, () => fixture.before);
    const manager = FakeManager.writing(fixture, ...texts);

    const outcome = await generate(siteWith(fixture), manager);

    expect(outcome).toEqual(
      refusedFor(LockfileRefusalReason.OtherDependencyChanged),
    );
  });
});

describe('the difference', () => {
  it('is refused when a package that ours does not need was added', async () => {
    const stray = `${YARN_CLASSIC.after}\nstray@^1.0.0:\n  version "1.0.0"\n`;
    const manager = FakeManager.writing(YARN_CLASSIC, stray);

    const outcome = await generate(siteWith(YARN_CLASSIC), manager);

    expect(outcome).toEqual(
      refusedFor(LockfileRefusalReason.OtherDependencyChanged),
    );
  });

  it('is refused when pnpm adds another version of a peer the site owns', async () => {
    const peer = `${PNPM.after}\n  react@19.1.0: {}\n`;
    const manager = FakeManager.writing(PNPM, peer, peer, peer);

    const outcome = await generate(siteWith(PNPM), manager);

    expect(outcome).toEqual(
      refusedFor(LockfileRefusalReason.OtherDependencyChanged),
    );
  });

  it('is accepted from the next release that writes the same format', async () => {
    const manager = FakeManager.writing(PNPM, PNPM.withOtherChange, PNPM.after);

    const outcome = await generate(siteWith(PNPM), manager);

    expect(outcome.kind).toBe(LockfileKind.Updated);
  });

  it('keeps the first document that pnpm 12 writes about itself', async () => {
    const leading = "---\nlockfileVersion: '9.0'\n\n---\n";
    const manager = FakeManager.writing(PNPM, PNPM.after);

    const outcome = await generate(
      siteWith(PNPM, { [PNPM.name]: `${leading}${PNPM.before}` }),
      manager,
    );

    expect(outcome).toMatchObject({
      file: { content: `${leading}${PNPM.after}` },
    });
  });
});

describe('a manager that fails', () => {
  it('is told apart when the release is still in the waiting period', async () => {
    const manager = FakeManager.writing(PNPM);

    manager.failWith('[ERR_PNPM_NO_MATURE_MATCHING_VERSION] too new');

    const outcome = await generate(siteWith(PNPM), manager);

    expect(outcome).toEqual(refusedFor(LockfileRefusalReason.ReleaseTooRecent));
  });

  it('is refused without its output', async () => {
    const manager = FakeManager.writing(PNPM);

    manager.failWith('registry down');

    const outcome = await generate(siteWith(PNPM), manager);

    expect(outcome).toEqual(refusedFor(LockfileRefusalReason.ManagerFailed));
  });
});

describe('security', () => {
  it('starts the manager without scripts and without the environment of the caller', async () => {
    const manager = FakeManager.writing(NPM, NPM.after);

    await generate(siteWith(NPM), manager);

    const [, install] = manager.requests;

    expect(install?.arguments).toContain('--ignore-scripts');
    expect(install?.environment).not.toHaveProperty('USER');
    expect(install?.environment).not.toHaveProperty('HOME', homedir());
  });

  it('downloads its own release of the manager, not the one the repository names', async () => {
    const manager = FakeManager.writing(PNPM, PNPM.after);

    const packageJson = JSON.stringify({
      packageManager: 'pnpm@9.0.1',
      dependencies: { next: '15.5.29' },
    });

    await generate(siteWith(PNPM, { 'package.json': packageJson }), manager);

    expect(manager.requests[0]?.arguments.at(-1)).toBe('pnpm@9.15.9');
  });
});

describe('the proxy', () => {
  it('reaches the download of the manager and the manager', async () => {
    const manager = FakeManager.writing(NPM, NPM.after);

    await generateWith(siteWith(NPM), {
      runner: manager,
      proxy: PROXY,
    });

    const given = manager.requests.map(({ environment }) =>
      PROXY_VARIABLES.map((name) => environment[name]),
    );

    const everywhere = PROXY_VARIABLES.map(() => PROXY);

    expect(given).toEqual([everywhere, everywhere]);
  });

  it('is never in the arguments, which other users of the machine can read', async () => {
    const manager = FakeManager.writing(NPM, NPM.after);

    await generateWith(siteWith(NPM), {
      runner: manager,
      proxy: PROXY,
    });

    const given = manager.requests.flatMap((request) => request.arguments);

    expect(given.join()).not.toContain('proxy.example');
  });

  it('is not taken from the environment of the caller', async () => {
    const manager = FakeManager.writing(NPM, NPM.after);

    PROXY_VARIABLES.forEach((name) => vi.stubEnv(name, PROXY));
    await generate(siteWith(NPM), manager);
    vi.unstubAllEnvs();

    const given = manager.requests.map(({ environment }) => environment);

    expect(given).toHaveLength(2);
    expect(JSON.stringify(given)).not.toContain('proxy.example');
  });

  it('stays out of a refusal when the manager prints it', async () => {
    const manager = FakeManager.writing(NPM);

    manager.failWith(`connect ECONNREFUSED ${PROXY}`);

    const outcome = await generateWith(siteWith(NPM), {
      runner: manager,
      proxy: PROXY,
    });

    expect(outcome).toEqual(refusedFor(LockfileRefusalReason.ManagerFailed));
  });

  it.each(['', 'worker:secret@proxy.example:3128', 'socks5://worker:secret@h'])(
    'is an error of the caller, without the address, when it is not a web URL: %s',
    async (proxy) => {
      const input = lockfileInput(siteWith(NPM));

      const failure = updateLockfile({ ...input, proxy });

      await expect(failure).rejects.toThrow(
        new TypeError(
          'The proxy given to updateLockfile is not a valid http or https URL.',
        ),
      );
    },
  );
});
