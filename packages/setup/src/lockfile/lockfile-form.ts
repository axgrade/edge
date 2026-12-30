import { EMPTY, LINE_FEED } from '../contract.js';
import { PackageManager } from '../enums/package-manager.enum.js';
import { hidesBreak } from './line-breaks.js';

// Constraint: these are the lines each manager writes. Its parser accepts more forms than that, and an address in one of them would pass unseen, so any other line refuses the lockfile instead of being understood.
const CLASSIC_FORMS = [
  /^#.*$/,
  /^(?:"[^"\\]+"|[a-zA-Z][^\s":,\\]*)(?:, (?:"[^"\\]+"|[a-zA-Z][^\s":,\\]*))*:$/,
  /^ {2}[a-zA-Z]+(?::| "[^"\\]*"| [a-zA-Z][^\s":,\\]*)$/,
  /^ {4}(?:"[^"\\]+"|[a-zA-Z][^\s":,\\]*) (?:"[^"\\]*"|[a-zA-Z][^\s":,\\]*)$/,
];

const BERRY_FORMS = [
  /^#.*$/,
  /^__metadata:$/,
  /^(?:\? )?"[^"\\]+"$|^"[^"\\]+":$|^:$/,
  /^ {2}resolution: "[^"\\]+"$/,
  /^ {2}(?!resolution:)[a-zA-Z]+:(?: "[^"\\]*"| [^\s"'&*!|>%@`{}[\]#?,:-][^"\\]*)?$/,
  /^ {4,6}(?!resolution:$)(?:"[^"\\]+"|[\w.][^\s":\\]*):(?: "[^"\\]*"| [^\s"'&*!|>%@`{}[\]#?,:-][^"\\]*)?$/,
];

const PNPM_FORMS = [
  /^ {4}resolution: \{(?:integrity: [\w+/= -]+(?:, tarball: [^\s"'{},]+)?|tarball: [^\s"'{},]+(?:, integrity: [\w+/= -]+)?|directory: [\w@-][\w@.-]*(?:\/[\w@-][\w@.-]*)*, type: directory)\}$/,
  /^ {4}engines: \{[^{}]*\}$/,
  /^ {4}deprecated: (?:'(?:[^']|'')*'|"(?:[^"\\]|\\.)*"|[^\s"'&*!|>%@`{}[\]#?,:-].*)$/,
  /^ *- (?:[\w./][^\s:'"#]*|'[^':]*')$/,
  // A key alone, or a key with a plain value that is not an address.
  /^ *(?!resolution:$)(?:[\w./~$](?:[^\s:'"#]|:(?=(?<=@file:|^ *file:)[\w@]))*(?: [^\s:'"#]+)*|'(?![a-zA-Z]+')(?:[^':\\]|:(?<=@file:)(?=[\w@]))+'|'(?:true|false|null|yes|no|on|off|y|n)'):(?! .*:\/\/)(?: (?:'(?:[^']|'')*'|\{\}|\[[^{}]*\]|[^\s"'&*!|>%@`{}[\]#?,:-].*))?$/i,
];

const FORMS: Readonly<Record<PackageManager, readonly RegExp[]>> = {
  // Constraint: npm's lockfile is JSON, rewritten in one form before it is read.
  [PackageManager.Npm]: [/^/],
  [PackageManager.Pnpm]: PNPM_FORMS,
  [PackageManager.YarnClassic]: CLASSIC_FORMS,
  [PackageManager.YarnBerry]: BERRY_FORMS,
};

// Constraint: pnpm writes a message of several lines as a block, whose text can look like anything.
const MESSAGE_BLOCK = /^ {4}deprecated: \|\d?[+-]?\n(?:(?: {5}.*| *)\n)+/gm;

export function withoutMessages(lockfile: string): string {
  return lockfile.replace(MESSAGE_BLOCK, EMPTY);
}

const INDENT = 2;
const KEY_END = ':';

export function hasWrittenForm(
  manager: PackageManager,
  lockfile: string,
): boolean {
  if (manager === PackageManager.Npm) {
    return true;
  }

  const lines = lockfile.split(LINE_FEED).filter((line) => line !== EMPTY);

  return (
    !hidesBreak(lockfile) &&
    lines.every(
      (line, index) =>
        FORMS[manager].some((form) => form.test(line)) &&
        nestsUnder(line, lines[index - 1] ?? EMPTY),
    )
  );
}

function nestsUnder(line: string, previous: string): boolean {
  const step = previous.endsWith(KEY_END) ? INDENT : 0;

  return (
    indentOf(line) % INDENT === 0 && indentOf(line) <= indentOf(previous) + step
  );
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}
