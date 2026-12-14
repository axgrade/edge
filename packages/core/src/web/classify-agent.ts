import { DECLARED_AGENT_TOKENS, HEADER } from '../contract.js';
import { AgentClass } from '../enums/agent-class.enum.js';
import { AgentLevel } from '../enums/agent-level.enum.js';
import { headerText } from './headers.js';

export interface AgentClassification {
  agentClass: AgentClass;
  level: AgentLevel;
}

const UNCLASSIFIED: AgentClassification = {
  agentClass: AgentClass.Unclassified,
  level: AgentLevel.None,
};

export function classifyAgent(headers: Headers): AgentClassification {
  const userAgent = headerText(headers, HEADER.userAgent).toLowerCase();

  const declared = Object.entries(DECLARED_AGENT_TOKENS).find(([token]) =>
    userAgent.includes(token),
  );

  return declared === undefined
    ? UNCLASSIFIED
    : { agentClass: declared[1], level: AgentLevel.Declared };
}
