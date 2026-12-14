import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const SOURCE = new URL('../../src/', import.meta.url).pathname;
const IMPORTED = /\b(?:from|import)\s+["']([^"']+)["']/g;

export function emittedImports(): string[] {
  return readdirSync(SOURCE, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .flatMap((file) => importsOf(readFileSync(join(SOURCE, file), 'utf8')));
}

function importsOf(source: string): string[] {
  // Order: emit as the build does (verbatimModuleSyntax keeps every import that is not `import type`).
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      verbatimModuleSyntax: true,
    },
  });

  return [...outputText.matchAll(IMPORTED)].flatMap(([, name]) =>
    name === undefined ? [] : [name],
  );
}
