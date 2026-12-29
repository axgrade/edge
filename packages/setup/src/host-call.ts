import {
  isCallExpression,
  isIdentifier,
  isImportDeclaration,
  type Node,
  type Program,
  traverseFast,
} from '@babel/types';

export function isHostCall(
  expression: Node,
  importedNames: ReadonlySet<string>,
): boolean {
  return (
    isCallExpression(expression) &&
    isIdentifier(expression.callee) &&
    importedNames.has(expression.callee.name)
  );
}

export function namesImportedFrom(
  { body }: Program,
  packageName: string,
): ReadonlySet<string> {
  return new Set(
    body
      .filter((statement) => isImportDeclaration(statement))
      .filter(({ source }) => source.value === packageName)
      .flatMap(({ specifiers }) => specifiers.map(({ local }) => local.name)),
  );
}

export function mentions(program: Program, name: string): boolean {
  let isFound = false;

  traverseFast(program, (node) => {
    isFound ||= isIdentifier(node, { name });
  });

  return isFound;
}
