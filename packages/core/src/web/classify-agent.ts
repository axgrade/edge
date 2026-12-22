import { HEADER } from '../contract.js';
import { DECLARED_AGENT_TOKENS } from '../declared-agent-tokens.js';
import { AgentClass } from '../enums/agent-class.enum.js';
import { AgentLevel } from '../enums/agent-level.enum.js';
import { headerText } from './headers.js';
import type {
  DirectoryOperator,
  OperatorDirectory,
} from './operator-directory.js';

export interface AgentClassification {
  agentClass: AgentClass;
  level: AgentLevel;
  operator?: string | undefined;
  agent?: string | undefined;
}

const UNCLASSIFIED: AgentClassification = {
  agentClass: AgentClass.Other,
  level: AgentLevel.None,
};

export function userAgentOf(headers: Headers): string {
  return headerText(headers, HEADER.userAgent).toLowerCase();
}

export function namedAgentOf(
  { operatorKey, agents }: DirectoryOperator,
  userAgent: string,
): AgentClassification {
  const agent = agents.find(({ userAgentPatterns }) =>
    userAgentPatterns.some((pattern) => userAgent.includes(pattern)),
  );

  return {
    agentClass: agent?.agentClass ?? AgentClass.Other,
    level: AgentLevel.Declared,
    operator: operatorKey,
    agent: agent?.name,
  };
}

export function classifyAgent(
  headers: Headers,
  directory: OperatorDirectory | undefined,
): AgentClassification {
  const userAgent = userAgentOf(headers);

  // Order: the directory, then the built-in tokens.
  const named = directory?.operators
    .map((operator) => namedAgentOf(operator, userAgent))
    .find(({ agent }) => agent !== undefined);

  const declared = Object.entries(DECLARED_AGENT_TOKENS).find(([token]) =>
    userAgent.includes(token),
  );

  return (
    named ??
    (declared === undefined
      ? UNCLASSIFIED
      : { agentClass: declared[1], level: AgentLevel.Declared })
  );
}
