import { AgentLevel } from '../enums/agent-level.enum.js';
import { type AgentClassification, namedAgentOf } from './classify-agent.js';
import { type IpAddress, isInRange } from './ip-range.js';
import type {
  DirectoryOperator,
  OperatorDirectory,
} from './operator-directory.js';

export interface Signer {
  operator: DirectoryOperator;
  publicKey: string;
}

export function signerOf(
  directory: OperatorDirectory,
  keyId: string,
): Signer | undefined {
  return directory.operators.flatMap((operator) =>
    operator.signatureKeys
      .filter((key) => key.keyId === keyId)
      .map(({ publicKey }) => ({ operator, publicKey })),
  )[0];
}

export function verifiedAgentOf(
  operator: DirectoryOperator,
  userAgent: string,
): AgentClassification {
  // Constraint: the key or the range proves the operator; the agent is the one of its agents the User-Agent names, if any.
  return { ...namedAgentOf(operator, userAgent), level: AgentLevel.Verified };
}

export function agentOfSigner(
  operator: DirectoryOperator,
  userAgent: string,
): AgentClassification {
  const verified = verifiedAgentOf(operator, userAgent);
  const [only, ...others] = operator.agents;

  // Constraint: the key of an operator with one agent proves that agent, even behind an ordinary browser User-Agent;
  // with several agents only the User-Agent tells which, so an unnamed one stays the operator's.
  return verified.agent === undefined &&
    only !== undefined &&
    others.length === 0
    ? { ...verified, agentClass: only.agentClass, agent: only.name }
    : verified;
}

export interface RangeClaim {
  address: IpAddress;
  userAgent: string;
}

export function rangedAgentOf(
  directory: OperatorDirectory,
  { address, userAgent }: RangeClaim,
): AgentClassification | undefined {
  const operator = directory.operators.find(({ agents }) =>
    agents.some(({ ipRanges }) =>
      ipRanges.some((range) => isInRange(address, range)),
    ),
  );

  return operator === undefined
    ? undefined
    : verifiedAgentOf(operator, userAgent);
}
