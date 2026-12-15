import { AgentClass } from '../enums/agent-class.enum.js';
import { AgentLevel } from '../enums/agent-level.enum.js';
import { type AgentClassification } from './classify-agent.js';
import { type IpAddress, isInRange } from './ip-range.js';
import {
  type DirectoryOperator,
  type OperatorDirectory,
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
  { operatorKey, agents }: DirectoryOperator,
  userAgent: string,
): AgentClassification {
  // Constraint: the key or the range proves the operator; the agent is the one of its agents the User-Agent names, if any.
  const agent = agents.find(({ userAgentPatterns }) =>
    userAgentPatterns.some((pattern) => userAgent.includes(pattern)),
  );

  return {
    agentClass: agent?.agentClass ?? AgentClass.Other,
    level: AgentLevel.Verified,
    operator: operatorKey,
    agent: agent?.name,
  };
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
