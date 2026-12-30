import { readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  type ProcessOutcome,
  ProcessRunner,
} from '../src/lockfile/process-runner.js';

function runScript(script: string, limitMs: number): Promise<ProcessOutcome> {
  return new ProcessRunner().run({
    command: process.execPath,
    arguments: ['-e', script],
    directory: tmpdir(),
    environment: { MARK: 'given' },
    signal: AbortSignal.timeout(limitMs),
  });
}

describe('a process', () => {
  it('sees only the environment it was given', async () => {
    const outcome = await runScript(
      'console.log(Object.keys(process.env).join())',
      10_000,
    );

    expect(outcome.isSuccess).toBe(true);
    expect(outcome.output).toContain('MARK');
    expect(outcome.output).not.toContain('HOME');
  });

  it('is stopped with everything it started when the time is over', async () => {
    const started = Date.now();

    const outcome = await runScript(
      "require('node:child_process').spawnSync('sleep', ['30'], { stdio: 'inherit' })",
      300,
    );

    expect(outcome.isSuccess).toBe(false);
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

describe('the check of a lockfile', () => {
  it('reaches no process, disk or network module', async () => {
    const reached = await modulesFrom('lockfile/check-lockfile.ts', new Set());

    expect([...reached].filter((name) => name.startsWith('node:'))).toEqual(
      [] satisfies string[],
    );
  });
});

describe('the planner', () => {
  it('reaches no process, disk or network module', async () => {
    const reached = await modulesFrom('index.ts', new Set());

    expect([...reached].filter((name) => name.startsWith('node:'))).toEqual(
      [] satisfies string[],
    );

    expect(await readdir(new URL('../src/', import.meta.url))).toContain(
      'lockfile.ts',
    );
  });
});

async function modulesFrom(
  path: string,
  reached: Set<string>,
): Promise<Set<string>> {
  if (reached.has(path)) {
    return reached;
  }

  reached.add(path);

  const url = new URL(path, new URL('../src/', import.meta.url));
  const source = await readFile(url, 'utf8');

  const imports = [...source.matchAll(/from '([^']+)'/g)].map(
    ([, name = '']) => name,
  );

  imports
    .filter((name) => !name.startsWith('.'))
    .forEach((name) => reached.add(name));

  await Promise.all(
    imports
      .filter((name) => name.startsWith('.'))
      .map((name) => {
        const target = new URL(name.replace(/\.js$/, '.ts'), url).pathname;

        return modulesFrom(target, reached);
      }),
  );

  return reached;
}
