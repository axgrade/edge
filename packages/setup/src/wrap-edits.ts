import {
  type ImportDeclaration,
  isFunctionDeclaration,
  isImportDeclaration,
  type Program,
} from '@babel/types';
import {
  EMPTY,
  LINE_FEED,
  NEXT_HOST,
  SINGLE_QUOTE,
  STATEMENT_END,
} from './contract.js';
import { WrapKind } from './enums/wrap-kind.enum.js';
import { type MiddlewareExport } from './middleware-export.js';
import { wrapperCall } from './middleware-source.js';
import { type HostOptions } from './setup-plan.js';
import { lineBreakOf, quoted, type SourceEdit } from './source-edits.js';
import { endOf, startOf } from './syntax.js';

export interface WrapInput {
  program: Program;
  source: string;
  exported: MiddlewareExport;
  options: HostOptions;
}

export function wrapEdits(input: WrapInput): SourceEdit[] {
  const { program, source, exported } = input;

  const imports = program.body.filter((statement) =>
    isImportDeclaration(statement),
  );

  const [first] = imports;
  const quote = first ? source.charAt(startOf(first.source)) : SINGLE_QUOTE;

  const endsBare =
    first !== undefined &&
    !source.slice(0, endOf(first)).endsWith(STATEMENT_END);

  const terminator = endsBare ? EMPTY : STATEMENT_END;
  const importLine = `import { ${NEXT_HOST.wrapper} } from ${quoted(NEXT_HOST.name, quote)}${terminator}`;
  const last = imports.at(-1);

  return [
    last
      ? afterImports({ source, last, importLine })
      : beforeCode({ program, source, importLine }),
    ...(exported.kind === WrapKind.Around
      ? [aroundEdit(input, quote)]
      : detachEdits(input, { quote, terminator })),
  ];
}

interface ImportPlace {
  source: string;
  last: ImportDeclaration;
  importLine: string;
}

function afterImports({ source, last, importLine }: ImportPlace): SourceEdit {
  const end = endOf(last);
  // Constraint: a comment on the last import's line stays on that line.
  const comment = /^[ \t]*(?:\/\/[^\r\n]*)?(?=\r?\n)/.exec(source.slice(end));
  const position = end + (comment?.[0].length ?? 0);

  return {
    start: position,
    end: position,
    text: `${lineBreakOf(source)}${importLine}`,
  };
}

interface CodeStart {
  program: Program;
  source: string;
  importLine: string;
}

function beforeCode({ program, source, importLine }: CodeStart): SourceEdit {
  const [statement] = program.body;
  const position = statement ? startOf(statement) : 0;

  return {
    start: position,
    end: position,
    text: `${importLine}${lineBreakOf(source).repeat(2)}`,
  };
}

function aroundEdit(
  { source, exported, options }: WrapInput,
  quote: string,
): SourceEdit {
  const { target } = exported;
  const start = startOf(target);
  const end = endOf(target);

  const call = wrapperCall({
    middleware: source.slice(start, end),
    options,
    quote,
  });

  // Constraint: a function declaration ends by itself; the call that replaces it needs its own end.
  return {
    start,
    end,
    text: isFunctionDeclaration(target) ? `${call};` : call,
  };
}

interface CodeStyle {
  quote: string;
  terminator: string;
}

function detachEdits(
  { source, exported, options }: WrapInput,
  { quote, terminator }: CodeStyle,
): SourceEdit[] {
  const { statement, target, name } = exported;
  const lineBreak = lineBreakOf(source);
  const gap = source.endsWith(LINE_FEED) ? lineBreak : lineBreak.repeat(2);
  const call = wrapperCall({ middleware: name, options, quote });

  return [
    { start: startOf(statement), end: startOf(target), text: EMPTY },
    {
      start: source.length,
      end: source.length,
      text: `${gap}export default ${call}${terminator}${lineBreak}`,
    },
  ];
}
