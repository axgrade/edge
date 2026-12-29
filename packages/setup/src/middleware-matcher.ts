import {
  isArrayExpression,
  isExportNamedDeclaration,
  isExportSpecifier,
  isObjectExpression,
  isObjectProperty,
  type Node,
  type ObjectExpression,
  type Program,
} from '@babel/types';
import { CONFIG_EXPORT, MATCHER_SETTING } from './contract.js';
import { type PlanWarning } from './enums/plan-warning.enum.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { definitionsIn } from './local-definition.js';
import { siteCoverage } from './matcher-scope.js';
import { literalText, nameOf, propertyOf, withoutTypes } from './syntax.js';

export type MatcherCheck = RefusalReason | readonly PlanWarning[];

export function checkMatcher({ body }: Program): MatcherCheck {
  const exports = body.filter((statement) =>
    isExportNamedDeclaration(statement),
  );

  const isListed = exports.some(({ specifiers }) =>
    specifiers.some(
      (specifier) =>
        isExportSpecifier(specifier) &&
        nameOf(specifier.exported) === CONFIG_EXPORT,
    ),
  );

  const [config] = exports.flatMap(({ declaration }) =>
    declaration ? definitionsIn(declaration, CONFIG_EXPORT) : [],
  );

  if (isListed) {
    return RefusalReason.MatcherNotLiteral;
  }

  // Constraint: without a matcher the platform runs the middleware on every request.
  return config === undefined ? [] : checkConfig(config);
}

function checkConfig(config: Node): MatcherCheck {
  if (!isObjectExpression(config) || !hasOnlyPlainKeys(config)) {
    return RefusalReason.MatcherNotLiteral;
  }

  const matcher = propertyOf(config, MATCHER_SETTING);

  if (matcher === undefined) {
    return [];
  }

  const entries = entriesOf(withoutTypes(matcher));

  if (entries === undefined) {
    return RefusalReason.MatcherNotLiteral;
  }

  return siteCoverage(entries) ?? RefusalReason.MatcherTooNarrow;
}

function hasOnlyPlainKeys({ properties }: ObjectExpression): boolean {
  return properties.every(
    (property) => isObjectProperty(property) && !property.computed,
  );
}

function entriesOf(matcher: Node): string[] | undefined {
  const elements = isArrayExpression(matcher) ? matcher.elements : [matcher];

  // Constraint: an object entry may carry conditions (has, missing), so it only adds reach and never proves it.
  const texts = elements
    .filter((element) => !isObjectExpression(element))
    .map((element) => (element ? literalText(element) : undefined));

  const entries = texts.filter((text) => text !== undefined);

  return entries.length === texts.length ? entries : undefined;
}
