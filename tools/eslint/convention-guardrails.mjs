// Code-shape conventions ported from the AxGrade backend guardrails (tools/eslint there), without its
// folder, framework or tenancy rules. Every rule has passing and failing fixtures in check-guardrail-fixtures.mjs.

const functionTypes = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);
const wrapperTypes = new Set([
  'TSAsExpression',
  'TSTypeAssertion',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ChainExpression',
]);

function unwrap(expression) {
  let current = expression;

  while (current && wrapperTypes.has(current.type)) {
    current = current.expression;
  }

  return current;
}

function binding(context, identifier) {
  let scope = context.sourceCode.getScope(identifier);

  while (scope) {
    const variable = scope.set.get(identifier.name);

    if (variable) {
      return variable;
    }

    scope = scope.upper;
  }

  return null;
}

function isPrivateMethod(method) {
  return (
    method.kind === 'method' &&
    (method.accessibility === 'private' ||
      method.key.type === 'PrivateIdentifier')
  );
}

function awaitedCall(expression) {
  const unwrapped = unwrap(expression);

  return unwrapped?.type === 'AwaitExpression'
    ? unwrap(unwrapped.argument)
    : unwrapped;
}

function isDependencyCall(call) {
  const callee = call?.type === 'CallExpression' ? unwrap(call.callee) : null;

  return (
    callee?.type === 'MemberExpression' &&
    callee.object.type === 'MemberExpression' &&
    callee.object.object.type === 'ThisExpression'
  );
}

function forwardsEveryParameter(context, fn, call) {
  return (
    fn.params.length === call.arguments.length &&
    fn.params.every((parameter, index) => {
      const argument = call.arguments[index];

      return (
        parameter.type === 'Identifier' &&
        argument.type === 'Identifier' &&
        binding(context, parameter) === binding(context, argument)
      );
    })
  );
}

function singleReturnedCall(fn) {
  const statements = fn.body?.body ?? [];
  const [only] = statements;

  return statements.length === 1 && only.type === 'ReturnStatement'
    ? awaitedCall(only.argument)
    : null;
}

const noPassThroughPrivateMethods = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      forwarding:
        'This private method only forwards unchanged arguments and return value to a dependency. Keep the call inline or give the method a cohesive validation, transformation or error-handling responsibility.',
    },
  },
  create(context) {
    return {
      MethodDefinition(method) {
        const fn = method.value;
        const isPredicate =
          fn.returnType?.typeAnnotation.type === 'TSTypePredicate';

        if (
          !isPrivateMethod(method) ||
          method.decorators.length > 0 ||
          isPredicate
        ) {
          return;
        }

        const call = singleReturnedCall(fn);

        if (
          isDependencyCall(call) &&
          forwardsEveryParameter(context, fn, call)
        ) {
          context.report({ node: method, messageId: 'forwarding' });
        }
      },
    };
  },
};

function parameterName(param) {
  const target = param.type === 'TSParameterProperty' ? param.parameter : param;
  const named = target.type === 'AssignmentPattern' ? target.left : target;

  return named.type === 'Identifier' ? named.name : null;
}

function destructuresParameter(statement, parameterNames) {
  return (
    statement.type === 'VariableDeclaration' &&
    statement.declarations.some(
      (declaration) =>
        ['ObjectPattern', 'ArrayPattern'].includes(declaration.id.type) &&
        declaration.init?.type === 'Identifier' &&
        parameterNames.has(declaration.init.name),
    )
  );
}

const blankLineAfterInputDestructuring = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    schema: [],
    messages: {
      blankLine:
        'Leave a blank line after the parameter destructuring that opens a function; it is its own phase.',
    },
  },
  create(context) {
    const { sourceCode } = context;

    function check(fn) {
      if (fn.body.type !== 'BlockStatement') {
        return;
      }

      const [first, second] = fn.body.body;
      const parameterNames = new Set(
        fn.params.map(parameterName).filter(Boolean),
      );

      if (!second || !destructuresParameter(first, parameterNames)) {
        return;
      }

      const lastToken = sourceCode.getLastToken(first);
      const nextToken = sourceCode.getTokenAfter(first, {
        includeComments: true,
      });

      if (nextToken.loc.start.line - lastToken.loc.end.line > 1) {
        return;
      }

      context.report({
        node: first,
        messageId: 'blankLine',
        fix: (fixer) => fixer.insertTextAfter(lastToken, '\n'),
      });
    }

    return {
      ArrowFunctionExpression: check,
      FunctionDeclaration: check,
      FunctionExpression: check,
    };
  },
};

function unwrapExport(statement) {
  const isExport = [
    'ExportNamedDeclaration',
    'ExportDefaultDeclaration',
  ].includes(statement.type);

  return isExport && statement.declaration ? statement.declaration : statement;
}

function moduleFunctions(declaration) {
  if (declaration.type === 'FunctionDeclaration') {
    return [declaration];
  }

  if (declaration.type !== 'VariableDeclaration') {
    return [];
  }

  return declaration.declarations.filter((declarator) =>
    ['ArrowFunctionExpression', 'FunctionExpression'].includes(
      declarator.init?.type,
    ),
  );
}

const noFunctionsInClassFiles = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      moveToModule:
        'Class files hold only the class and its contracts: move "{{name}}" to its own module of pure functions next to the class.',
    },
  },
  create(context) {
    return {
      Program(program) {
        const declarations = program.body.map(unwrapExport);

        if (!declarations.some((node) => node.type === 'ClassDeclaration')) {
          return;
        }

        for (const node of declarations.flatMap(moduleFunctions)) {
          context.report({
            node: node.id ?? node,
            messageId: 'moveToModule',
            data: { name: node.id?.name ?? 'function' },
          });
        }
      },
    };
  },
};

const documentedNodeTypes = new Set([
  'FunctionDeclaration',
  'ClassDeclaration',
  'MethodDefinition',
  'TSAbstractMethodDefinition',
]);

function documentedNode(node) {
  const isExport = [
    'ExportNamedDeclaration',
    'ExportDefaultDeclaration',
  ].includes(node.type);

  return isExport ? node.declaration : node;
}

function isFunctionLike(node) {
  if (!node) {
    return false;
  }

  if (node.type === 'VariableDeclaration') {
    return node.declarations.some((declarator) =>
      ['ArrowFunctionExpression', 'FunctionExpression'].includes(
        declarator.init?.type,
      ),
    );
  }

  if (node.type === 'PropertyDefinition') {
    return ['ArrowFunctionExpression', 'FunctionExpression'].includes(
      node.value?.type,
    );
  }

  return documentedNodeTypes.has(node.type);
}

const noFunctionDocComments = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      noDocComment:
        'Do not comment what a function or method does: its name, input and return types are its documentation. Keep a // Constraint:/Workaround:/Order: comment inside the body, next to the statement it explains, only when the code cannot say it.',
    },
  },
  create(context) {
    const { sourceCode } = context;

    function check(node) {
      if (!isFunctionLike(documentedNode(node))) {
        return;
      }

      const [comment] = sourceCode
        .getCommentsBefore(node)
        .filter(
          (candidate) => !/eslint|@ts-|prettier-ignore/.test(candidate.value),
        );

      if (comment) {
        context.report({ loc: comment.loc, messageId: 'noDocComment' });
      }
    }

    return {
      'Program > *': check,
      MethodDefinition: check,
      PropertyDefinition: check,
      TSAbstractMethodDefinition: check,
    };
  },
};

const predicateNamePattern = /^(?:is|has|can|should)[A-Z]/;

function negatedOwnPredicateName(test) {
  if (test.type !== 'UnaryExpression' || test.operator !== '!') {
    return null;
  }

  const call = awaitedCall(test.argument);
  const callee = call?.type === 'CallExpression' ? call.callee : null;
  const isOwnCall =
    callee?.type === 'MemberExpression' &&
    callee.object.type === 'ThisExpression' &&
    callee.property.type === 'Identifier';

  return isOwnCall && predicateNamePattern.test(callee.property.name)
    ? callee.property.name
    : null;
}

const noNegatedOwnPredicate = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      nameTheGuard:
        'Do not negate your own predicate in a guard (`if (!this.{{name}}(...))`): name the predicate for the condition the guard checks (e.g. isUnsupported instead of !isSupported), so the guard reads without `!`.',
    },
  },
  create(context) {
    return {
      IfStatement(node) {
        const name = negatedOwnPredicateName(node.test);

        if (name) {
          context.report({
            node: node.test,
            messageId: 'nameTheGuard',
            data: { name },
          });
        }
      },
    };
  },
};

function passesOwnInput(argument, ownParameters) {
  if (argument.type === 'Identifier') {
    return ownParameters.has(argument.name);
  }

  return (
    argument.type === 'ObjectExpression' &&
    argument.properties.some(
      (property) =>
        (property.type === 'SpreadElement' &&
          property.argument.type === 'Identifier' &&
          ownParameters.has(property.argument.name)) ||
        (property.type === 'Property' &&
          property.value.type === 'Identifier' &&
          ownParameters.has(property.value.name)),
    )
  );
}

function forwardedOwnInput(method) {
  const last = method.value.body?.body.at(-1);
  const call =
    last?.type === 'ReturnStatement' ? awaitedCall(last.argument) : null;
  const callee = call?.type === 'CallExpression' ? call.callee : null;
  const callsAnotherOwnMethod =
    callee?.type === 'MemberExpression' &&
    callee.object.type === 'ThisExpression' &&
    callee.property.name !== method.key.name;

  if (!callsAnotherOwnMethod) {
    return false;
  }

  const ownParameters = new Set(
    method.value.params
      .filter((parameter) => parameter.type === 'Identifier')
      .map((parameter) => parameter.name),
  );

  return call.arguments.some((argument) =>
    passesOwnInput(argument, ownParameters),
  );
}

const noPrivateStepChains = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      chain:
        'Private step chain: this private method ends by passing its whole input (`{ ...input, ... }`) to the next private step. Return the step result to the public method and call the next step from there with only the fields it needs, so the public method reads as the workflow.',
    },
  },
  create(context) {
    return {
      MethodDefinition(method) {
        if (isPrivateMethod(method) && forwardedOwnInput(method)) {
          context.report({ node: method.key, messageId: 'chain' });
        }
      },
    };
  },
};

const collectionMethods = new Set([
  'every',
  'filter',
  'find',
  'flatMap',
  'map',
  'reduce',
  'some',
  'sort',
]);
const MIN_PIPELINE_STEPS = 2;
const ignoredShapeKeys = new Set(['parent', 'range', 'loc', 'typeAnnotation']);

function collectionStep(node) {
  const isStep =
    node?.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    collectionMethods.has(node.callee.property.name);

  return isStep ? node : null;
}

function keepsIdentifierName(identifier) {
  const { parent } = identifier;

  return (
    (parent.type === 'MemberExpression' &&
      parent.property === identifier &&
      !parent.computed) ||
    (parent.type === 'Property' &&
      parent.key === identifier &&
      !parent.computed)
  );
}

function shapeOf(node) {
  if (Array.isArray(node)) {
    return `[${node.map(shapeOf).join(',')}]`;
  }

  if (!node || typeof node !== 'object') {
    return String(node);
  }

  if (node.type === 'Identifier') {
    return keepsIdentifierName(node) ? node.name : '_';
  }

  const fields = Object.keys(node)
    .filter((key) => !ignoredShapeKeys.has(key))
    .sort()
    .map((key) => `${key}:${shapeOf(node[key])}`);

  return `{${fields.join(';')}}`;
}

function pipelineShape(call) {
  const steps = [];
  let current = call;

  while (collectionStep(current)) {
    steps.push(
      `${current.callee.property.name}(${shapeOf(current.arguments)})`,
    );
    current = current.callee.object;
  }

  return steps.length >= MIN_PIPELINE_STEPS ? steps.reverse().join('.') : null;
}

function isOutermostStep(call) {
  const { parent } = call;

  return !(
    parent.type === 'MemberExpression' &&
    parent.object === call &&
    collectionStep(parent.parent)
  );
}

const noDuplicatedCollectionPipelines = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      duplicate:
        'Duplicated collection pipeline: the same `.filter/.map/...` chain already appears in this file with another receiver. Extract it once (a function taking the varying collection) and call it from both places.',
    },
  },
  create(context) {
    const seenShapes = new Set();

    return {
      CallExpression(call) {
        if (!collectionStep(call) || !isOutermostStep(call)) {
          return;
        }

        const shape = pipelineShape(call);

        if (!shape) {
          return;
        }

        if (seenShapes.has(shape)) {
          context.report({ node: call, messageId: 'duplicate' });

          return;
        }

        seenShapes.add(shape);
      },
    };
  },
};

function findNullishFallback(node) {
  if (!node || typeof node.type !== 'string') {
    return undefined;
  }

  if (node.type === 'LogicalExpression' && node.operator === '??') {
    return node;
  }

  if (['ArrowFunctionExpression', 'FunctionExpression'].includes(node.type)) {
    return undefined;
  }

  return Object.entries(node)
    .filter(([key]) => key !== 'parent')
    .flatMap(([, child]) => (Array.isArray(child) ? child : [child]))
    .map(findNullishFallback)
    .find(Boolean);
}

const noFallbackInGuard = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      extractFallback:
        'Do not inline a `??` fallback in a guard condition: assign it to a named const first (`const maxAge = cacheControl?.maxAge ?? NO_MAX_AGE;`) and guard on that name.',
    },
  },
  create(context) {
    return {
      IfStatement(node) {
        const fallback = findNullishFallback(node.test);

        if (fallback) {
          context.report({ node: fallback, messageId: 'extractFallback' });
        }
      },
    };
  },
};

const EQUALITY_MATCHERS = new Set(['toEqual', 'toStrictEqual']);

function startsWithExpect(node) {
  if (node?.type === 'CallExpression') {
    return node.callee.type === 'Identifier'
      ? node.callee.name === 'expect'
      : startsWithExpect(node.callee);
  }

  return node?.type === 'MemberExpression' && startsWithExpect(node.object);
}

function isUntypedLiteral(node) {
  return (
    node?.type === 'ObjectExpression' ||
    (node?.type === 'ArrayExpression' &&
      node.elements.some((element) => element?.type === 'ObjectExpression'))
  );
}

const typedTestExpectations = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      nameTheContract:
        'Type the expected value with the production contract it checks: `toEqual({ ... } satisfies EdgeDecision)`, importing that type instead of re-declaring it in the test. Vitest does not check the literal against the received value, so a renamed or missing field only fails at runtime.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        const [expected] = node.arguments;

        if (
          callee.type === 'MemberExpression' &&
          EQUALITY_MATCHERS.has(callee.property.name) &&
          startsWithExpect(callee.object) &&
          isUntypedLiteral(expected)
        ) {
          context.report({ node: expected, messageId: 'nameTheContract' });
        }
      },
    };
  },
};

// This minimum denylist detects placeholders, not semantic name quality.
const placeholderName =
  /^_*(?:data|value|result|item|tmp|temp|foo|bar|baz|obj|req|res)[_\d]*$/i;
const namedDefinitionTypes = new Set(['Variable', 'Parameter', 'CatchClause']);

function isReportablePlaceholder(context, definition) {
  if (!namedDefinitionTypes.has(definition.type)) {
    return false;
  }

  const ancestors = context.sourceCode.getAncestors(definition.name);

  if (ancestors.some((ancestor) => ancestor.type === 'TSParameterProperty')) {
    return false;
  }

  if (definition.type !== 'Parameter') {
    return true;
  }

  const fn = ancestors.findLast((ancestor) => functionTypes.has(ancestor.type));

  return Boolean(fn?.body);
}

const domainBindingNames = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      placeholder:
        'Name binding "{{name}}" for the concept it represents. For wire properties, preserve the key and alias the binding (for example, { data: manifest }).',
    },
  },
  create(context) {
    return {
      'Program:exit'() {
        const placeholders = context.sourceCode.scopeManager.scopes
          .flatMap((scope) => scope.variables)
          .filter((variable) => placeholderName.test(variable.name))
          .flatMap((variable) => variable.defs)
          .filter((definition) => isReportablePlaceholder(context, definition));

        for (const definition of placeholders) {
          context.report({
            node: definition.name,
            messageId: 'placeholder',
            data: { name: definition.name.name },
          });
        }
      },
    };
  },
};

export default {
  rules: {
    'no-pass-through-private-methods': noPassThroughPrivateMethods,
    'blank-line-after-input-destructuring': blankLineAfterInputDestructuring,
    'no-functions-in-class-files': noFunctionsInClassFiles,
    'no-function-doc-comments': noFunctionDocComments,
    'no-negated-own-predicate': noNegatedOwnPredicate,
    'no-private-step-chains': noPrivateStepChains,
    'no-duplicated-collection-pipelines': noDuplicatedCollectionPipelines,
    'no-fallback-in-guard': noFallbackInGuard,
    'typed-test-expectations': typedTestExpectations,
    'domain-binding-names': domainBindingNames,
  },
};
