import {
  isExportNamedDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isImportDeclaration,
  isTSDeclareFunction,
  isVariableDeclaration,
  type Node,
  type Statement,
} from '@babel/types';
import { CONSTANT } from './contract.js';
import { withoutTypes } from './syntax.js';

export function definitionOf(
  body: readonly Statement[],
  exported: Node,
): Node | undefined {
  if (!isIdentifier(exported)) {
    return exported;
  }

  const isImported = body
    .filter((statement) => isImportDeclaration(statement))
    .some(({ specifiers }) =>
      specifiers.some(({ local }) => local.name === exported.name),
    );

  if (isImported) {
    return undefined;
  }

  const definitions = body.flatMap((statement) =>
    definitionsIn(
      isExportNamedDeclaration(statement) && statement.declaration
        ? statement.declaration
        : statement,
      exported.name,
    ),
  );

  // Constraint: anything but one plain definition stays an identifier, which the caller refuses.
  return definitions.length === 1 ? definitions[0] : exported;
}

export function definitionsIn(declaration: Statement, name: string): Node[] {
  if (isFunctionDeclaration(declaration) || isTSDeclareFunction(declaration)) {
    return isIdentifier(declaration.id, { name }) ? [declaration] : [];
  }

  if (!isVariableDeclaration(declaration)) {
    return [];
  }

  const { declarations, kind } = declaration;
  const isFixed = kind === CONSTANT && declarations.length === 1;

  // Constraint: a variable that can change, or that shares its statement, yields the statement, which the caller refuses.
  return declarations
    .filter(({ id }) => isIdentifier(id, { name }))
    .map(({ init }) => (isFixed && init ? withoutTypes(init) : declaration));
}
