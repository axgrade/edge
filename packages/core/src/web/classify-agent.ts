import { HEADER } from '../contract.js';

export type AgentClass =
  'training_crawler' | 'search_crawler' | 'assistant_fetcher' | 'unclassified';

export type ClassificationLevel = 'declared' | 'none';

export interface AgentClassification {
  agentClass: AgentClass;
  level: ClassificationLevel;
}

// Constraint: User-Agent tokens published by each operator, matched case-insensitively.
const DECLARED_AGENTS: Readonly<Record<string, AgentClass>> = {
  gptbot: 'training_crawler',
  claudebot: 'training_crawler',
  ccbot: 'training_crawler',
  'oai-searchbot': 'search_crawler',
  'claude-searchbot': 'search_crawler',
  perplexitybot: 'search_crawler',
  'chatgpt-user': 'assistant_fetcher',
  'claude-user': 'assistant_fetcher',
  'perplexity-user': 'assistant_fetcher',
};

export function classifyAgent(headers: Headers): AgentClassification {
  const userAgent = headers.get(HEADER.userAgent)?.toLowerCase() ?? '';
  const declared = Object.entries(DECLARED_AGENTS).find(([token]) =>
    userAgent.includes(token),
  );

  return declared === undefined
    ? { agentClass: 'unclassified', level: 'none' }
    : { agentClass: declared[1], level: 'declared' };
}
