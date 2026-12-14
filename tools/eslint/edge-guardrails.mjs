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

export default {
  meta: { name: 'edge-guardrails' },
  rules: {
    'named-object-contracts': namedObjectContracts,
    'no-visitor-identity-in-telemetry': noVisitorIdentityInTelemetry,
    ...conventionGuardrails.rules,
  },
};
