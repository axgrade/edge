import { OPERATOR_DIRECTORY } from '../contract.js';
import { AgentClass } from '../enums/agent-class.enum.js';
import { type IpRange, ipRangeOf } from './ip-range.js';
import {
  completeOf,
  entriesOf,
  fieldsOf,
  parseJson,
  secondsOf,
  textOf,
  textsOf,
} from './parse-json.js';

export interface SignatureKey {
  keyId: string;
  publicKey: string;
}

export interface DirectoryAgent {
  name: string;
  agentClass: AgentClass;
  userAgentPatterns: string[];
  ipRanges: IpRange[];
}

export interface DirectoryOperator {
  operatorKey: string;
  signatureKeys: SignatureKey[];
  agents: DirectoryAgent[];
}

export interface OperatorDirectory {
  operators: DirectoryOperator[];
}

interface DirectoryFields {
  version: unknown;
  operators: unknown;
  disabledOperators: unknown;
}

function tokenOf(field: unknown): string | undefined {
  const token = textOf(field);

  return token !== undefined && OPERATOR_DIRECTORY.token.test(token)
    ? token
    : undefined;
}

function keyOf(entry: unknown): SignatureKey | undefined {
  const { keyId, publicKey } = fieldsOf<keyof SignatureKey>(entry);
  const key = textOf(publicKey);

  return completeOf({
    keyId: textOf(keyId),
    publicKey:
      key !== undefined && OPERATOR_DIRECTORY.publicKey.test(key)
        ? key
        : undefined,
  });
}

function agentOf(entry: unknown): DirectoryAgent | undefined {
  const { name, agentClass, userAgentPatterns, ipRanges } =
    fieldsOf<keyof DirectoryAgent>(entry);

  return completeOf({
    name: tokenOf(name),
    agentClass: Object.values(AgentClass).find((known) => known === agentClass),
    // Constraint: User-Agent patterns match case-insensitively, like the declared tokens.
    userAgentPatterns: textsOf(userAgentPatterns)
      ?.filter((pattern) => pattern.length > 0)
      .map((pattern) => pattern.toLowerCase()),
    // Constraint: a malformed CIDR is dropped, so it never matches.
    ipRanges: textsOf(ipRanges)
      ?.map(ipRangeOf)
      .filter((range) => range !== undefined),
  });
}

function operatorOf(entry: unknown): DirectoryOperator | undefined {
  const { operatorKey, signatureKeys, agents } =
    fieldsOf<keyof DirectoryOperator>(entry);

  return completeOf({
    operatorKey: tokenOf(operatorKey),
    signatureKeys: entriesOf(signatureKeys, keyOf),
    agents: entriesOf(agents, agentOf),
  });
}

export function parseOperatorDirectory(
  text: string,
  version: string,
): OperatorDirectory | undefined {
  const fields = fieldsOf<keyof DirectoryFields>(parseJson(text));
  const disabled = textsOf(fields.disabledOperators);
  const operators = entriesOf(fields.operators, operatorOf);

  // Constraint: a directory of another version, or one without its lists, is not used at all.
  const isRequested =
    String(secondsOf(fields.version)) === version &&
    disabled !== undefined &&
    operators !== undefined;

  return isRequested
    ? {
        operators: operators.filter(
          ({ operatorKey }) => !disabled.includes(operatorKey),
        ),
      }
    : undefined;
}
