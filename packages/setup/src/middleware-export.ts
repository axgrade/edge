import {
  type ExportNamedDeclaration,
  isExportAllDeclaration,
  isExportDefaultDeclaration,
  isExportNamedDeclaration,
  isExportSpecifier,
  isFunctionDeclaration,
  isImportDeclaration,
  isStringLiteral,
  type Node,
  type Program,
  type Statement,
} from '@babel/types';
import { DEFAULT_EXPORT, EMPTY } from './contract.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { WrapKind } from './enums/wrap-kind.enum.js';
import { definitionOf, definitionsIn } from './local-definition.js';
import { nameOf, withoutTypes } from './syntax.js';

export interface MiddlewareExport {
  kind: WrapKind;
  definition: Node;
  // Constraint: Around wraps `target` in place; Detach drops the export keywords before `target` and exports `name` wrapped.
  statement: Node;
  target: Node;
  name: string;
}

export function findMiddlewareExport(
  { body }: Program,
  name: string,
): MiddlewareExport | RefusalReason {
  const refusal = moduleRefusal(body, name);

  if (refusal !== undefined) {
    return refusal;
  }

  const found = body.flatMap((statement) => exportsIn(statement, name));
  const [only] = found;

  if (only === undefined || found.length > 1) {
    return RefusalReason.MiddlewareExportUnclear;
  }

  const definition = definitionOf(body, only.definition);

  return definition === undefined
    ? RefusalReason.MiddlewareReexported
    : { ...only, definition };
}

function moduleRefusal(
  body: readonly Statement[],
  name: string,
): RefusalReason | undefined {
  if (!body.some(isModuleSyntax)) {
    return RefusalReason.MiddlewareCommonJs;
  }

  const listed = body.filter((statement) => listsHandler(statement, name));

  if (listed.length === 0) {
    return undefined;
  }

  return listed.every(hasSource)
    ? RefusalReason.MiddlewareReexported
    : RefusalReason.MiddlewareExportUnclear;
}

function isModuleSyntax(statement: Statement): boolean {
  return (
    isImportDeclaration(statement) ||
    isExportNamedDeclaration(statement) ||
    isExportDefaultDeclaration(statement) ||
    isExportAllDeclaration(statement)
  );
}

function listsHandler(statement: Statement, name: string): boolean {
  if (isExportAllDeclaration(statement)) {
    return true;
  }

  return (
    isExportNamedDeclaration(statement) &&
    statement.specifiers.some(
      (specifier) =>
        !isExportSpecifier(specifier) ||
        [name, DEFAULT_EXPORT].includes(nameOf(specifier.exported) ?? EMPTY),
    )
  );
}

function hasSource(statement: Statement): boolean {
  return (
    isExportAllDeclaration(statement) ||
    (isExportNamedDeclaration(statement) && isStringLiteral(statement.source))
  );
}

function exportsIn(statement: Statement, name: string): MiddlewareExport[] {
  if (isExportNamedDeclaration(statement)) {
    return namedExportsIn(statement, name);
  }

  if (!isExportDefaultDeclaration(statement)) {
    return [];
  }

  const { declaration } = statement;

  const ownName = isFunctionDeclaration(declaration)
    ? declaration.id?.name
    : undefined;

  return [
    {
      kind: ownName === undefined ? WrapKind.Around : WrapKind.Detach,
      definition: withoutTypes(declaration),
      statement,
      target: declaration,
      name: ownName ?? EMPTY,
    },
  ];
}

function namedExportsIn(
  statement: ExportNamedDeclaration,
  name: string,
): MiddlewareExport[] {
  const { declaration } = statement;

  if (!declaration) {
    return [];
  }

  return definitionsIn(declaration, name).map((definition) => ({
    kind: WrapKind.Detach,
    definition,
    statement,
    target: declaration,
    name,
  }));
}
