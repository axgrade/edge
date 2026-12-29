import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PNPM } from './support/lockfiles.js';
import { nextPackage } from './support/repositories.js';
import { createSite, git, runCommand } from './support/site-repository.js';

const PACKAGE_JSON = 'package.json';
const MIDDLEWARE = 'middleware.js';

let root = '';

beforeEach(async () => {
  root = await createSite();
});

afterEach(async () => {
  await rm(root, { recursive: true });
});

describe('the command', () => {
  it('shows the difference and writes nothing without a yes', async () => {
    const run = await runCommand(root, false);

    expect(run.isDone).toBe(false);
    expect(run.installs).toBe(0);
    expect(run.text).toContain('+    "@axgrade/edge-next"');
    expect(run.text).toContain('pnpm install');

    expect(await readFile(join(root, PACKAGE_JSON), 'utf8')).toBe(
      nextPackage(),
    );
  });

  it('writes the files, runs the manager and names the variable after a yes', async () => {
    const run = await runCommand(root, true);

    expect(run.isDone).toBe(true);
    expect(run.installs).toBe(1);
    expect(run.text).toContain('AXGRADE_EDGE_KEY');

    expect(await readFile(join(root, MIDDLEWARE), 'utf8')).toContain(
      'withAxgrade',
    );
  });

  it('refuses when a file it would touch has changes that are not committed', async () => {
    await writeFile(join(root, PNPM.name), `${PNPM.before}\n`);

    const run = await runCommand(root, true);

    expect(run.isDone).toBe(false);
    expect(run.installs).toBe(0);
    expect(run.text).toContain(PNPM.name);
  });

  it('accepts changes in a file it does not touch', async () => {
    await writeFile(join(root, 'app/page.jsx'), 'export default () => null;');

    const run = await runCommand(root, true);

    expect(run.isDone).toBe(true);
  });

  it('changes nothing in a site that is already installed', async () => {
    await runCommand(root, true);
    git(root, 'add .');

    const run = await runCommand(root, true);

    expect(run.isDone).toBe(true);
    expect(run.installs).toBe(0);
  });
});

describe('security', () => {
  it('never shows the value of the key', async () => {
    const secret = 'axk_secret_value';

    vi.stubEnv('AXGRADE_EDGE_KEY', secret);

    const run = await runCommand(root, true);

    vi.unstubAllEnvs();

    expect(run.text).not.toContain(secret);
  });
});
