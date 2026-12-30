import { EMPTY, LINE_FEED } from '../contract.js';
import { type LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { isPublicRegistry } from './registry.js';

export interface SettingsCopy {
  content: string;
  problem: LockfileRefusalReason | undefined;
}

export interface Setting {
  name: string;
  text: string;
}

const ADDRESS = /https?:[^\s"',}]+/g;

export function namesPublicRegistry({ text }: Setting): boolean {
  const addresses = text.match(ADDRESS) ?? [];

  return addresses.length > 0 && addresses.every(isPublicRegistry);
}

const COMMENT_LINE = /^\s*(?:[#;].*)?$/;

export function contentLinesOf(source: string): string[] {
  return source.split(/\r?\n/).filter((line) => !COMMENT_LINE.test(line));
}

export function copyOf(settings: readonly Setting[]): SettingsCopy {
  return {
    content: settings.map(({ text }) => `${text}${LINE_FEED}`).join(EMPTY),
    problem: undefined,
  };
}

export function refused(problem: LockfileRefusalReason): SettingsCopy {
  return { content: EMPTY, problem };
}
