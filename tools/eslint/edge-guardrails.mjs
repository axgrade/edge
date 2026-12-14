// Custom rules for conventions that no built-in rule expresses.
// Every rule has passing and failing fixtures in check-guardrail-fixtures.mjs.
import conventionGuardrails from './convention-guardrails.mjs';

const VISITOR_IDENTITY_HEADERS = new Set([
  'user-agent',
  'x-forwarded-for',
  'x-real-ip',
  'cf-connecting-ip',
  'true-client-ip',
  'forwarded',
  'cookie',
  'authorization',
]);

const namedObjectContracts = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Object shapes are named (interface or type alias) so they read by name in errors and reviews.',
    },
    messages: {
      inline:
        'Name this object shape with an interface or type alias instead of declaring it inline.',
    },
    schema: [],
  },
  create(context) {
    return {
      TSTypeLiteral(node) {
        if (node.parent.type === 'TSTypeAliasDeclaration') {
          return;
        }

        context.report({ node, messageId: 'inline' });
      },
    };
  },
};

const noVisitorIdentityInTelemetry = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Telemetry never reads raw visitor identity (IP, User-Agent, cookies, credentials); ADR-287 §9.',
    },
    messages: {
      identity:
        'Telemetry must not read "{{header}}": aggregate the classification instead of raw visitor identity.',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        const [firstArgument] = node.arguments;
        const isHeaderRead =
          callee.type === 'MemberExpression' &&
          callee.property.type === 'Identifier' &&
          ['get', 'has'].includes(callee.property.name) &&
          firstArgument?.type === 'Literal' &&
          typeof firstArgument.value === 'string';

        if (!isHeaderRead) {
          return;
        }

        const header = firstArgument.value.toLowerCase();

        if (VISITOR_IDENTITY_HEADERS.has(header)) {
          context.report({ node, messageId: 'identity', data: { header } });
        }
      },
    };
  },
};

const OBJECT_CHECK = {
  '||': { typeof: '!==', null: '===' },
  '&&': { typeof: '===', null: '!==' },
};

function checkedName(node, operator, isTypeofSide, sourceCode) {
  const isTypeofObject =
    node.type === 'BinaryExpression' &&
    node.operator === operator &&
    node.left.type === 'UnaryExpression' &&
    node.left.operator === 'typeof' &&
    node.right.type === 'Literal' &&
    node.right.value === 'object';
  const isNull =
    node.type === 'BinaryExpression' &&
    node.operator === operator &&
    node.right.type === 'Literal' &&
    node.right.value === null;

  if (isTypeofSide) {
    return isTypeofObject ? sourceCode.getText(node.left.argument) : undefined;
  }

  return isNull ? sourceCode.getText(node.left) : undefined;
}

function isObjectNarrowing({ operator, left, right }, sourceCode) {
  const check = OBJECT_CHECK[operator];

  if (check === undefined) {
    return false;
  }

  const pairs = [
    [left, right],
    [right, left],
  ];

  return pairs.some(([typeofSide, nullSide]) => {
    const name = checkedName(typeofSide, check.typeof, true, sourceCode);

    return (
      name !== undefined &&
      name === checkedName(nullSide, check.null, false, sourceCode)
    );
  });
}

const noHandRolledNarrowing = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Untrusted values are parsed at one boundary (a schema or the parse-json helpers), not narrowed with typeof/null chains.',
    },
    messages: {
      narrowing:
        'Do not narrow "{{name}}" with a typeof/null chain: parse it at the boundary (a zod schema, or fieldsOf and the readers in parse-json).',
    },
    schema: [
      {
        type: 'object',
        properties: {
          boundaries: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const boundaries = context.options[0]?.boundaries ?? [];
    const filename = context.filename.replaceAll('\\', '/');

    if (boundaries.some((boundary) => filename.endsWith(boundary))) {
      return {};
    }

    return {
      LogicalExpression(node) {
        if (isObjectNarrowing(node, context.sourceCode)) {
          const name = context.sourceCode.getText(
            node.left.type === 'BinaryExpression' &&
              node.left.left.type === 'UnaryExpression'
              ? node.left.left.argument
              : node.right.left.argument,
          );

          context.report({ node, messageId: 'narrowing', data: { name } });
        }
      },
    };
  },
};

export default {
  meta: { name: 'edge-guardrails' },
  rules: {
    'named-object-contracts': namedObjectContracts,
    'no-visitor-identity-in-telemetry': noVisitorIdentityInTelemetry,
    'no-hand-rolled-narrowing': noHandRolledNarrowing,
    ...conventionGuardrails.rules,
  },
};
