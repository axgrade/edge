import { parse, parseExpression } from '@babel/parser';
import {
  type File,
  isIdentifier,
  isObjectExpression,
  isObjectProperty,
  isStringLiteral,
  isTemplateLiteral,
  isTSAsExpression,
  isTSSatisfiesExpression,
  type Node,
  type ObjectExpression,
} from '@babel/types';
import { EMPTY, ESM_PACKAGE, PARSER_PLUGINS } from './contract.js';
import { extensionOf } from './site-path.js';

export function parseModule(path: string, source: string): File | undefined {
  const plugins = PARSER_PLUGINS.get(extensionOf(path)) ?? [];

  try {
    return parse(source, { sourceType: ESM_PACKAGE, plugins });
  } catch {
    return undefined;
  }
}

export function parseJsonObject(source: string): ObjectExpression | undefined {
  try {
    // Constraint: npm and Vercel read strict JSON; the expression parser alone would accept comments and bare keys.
    JSON.parse(source.replace(/^\uFEFF/, EMPTY));

    const root = parseExpression(source);

    return isObjectExpression(root) ? root : undefined;
  } catch {
    return undefined;
  }
}

export function nameOf(key: Node): string | undefined {
  if (isIdentifier(key)) {
    return key.name;
  }

  return isStringLiteral(key) ? key.value : undefined;
}

export function propertyOf(
  object: ObjectExpression,
  name: string,
): Node | undefined {
  return object.properties
    .filter((property) => isObjectProperty(property))
    .find((property) => !property.computed && nameOf(property.key) === name)
    ?.value;
}

export function literalText(node: Node): string | undefined {
  if (isStringLiteral(node)) {
    return node.value;
  }

  return isTemplateLiteral(node) && node.expressions.length === 0
    ? node.quasis
        .map((quasi) => quasi.value.cooked ?? quasi.value.raw)
        .join(EMPTY)
    : undefined;
}

export function withoutTypes(node: Node): Node {
  return isTSAsExpression(node) || isTSSatisfiesExpression(node)
    ? withoutTypes(node.expression)
    : node;
}

export function startOf(node: Node): number {
  return node.start ?? 0;
}

export function endOf(node: Node): number {
  return node.end ?? 0;
}
