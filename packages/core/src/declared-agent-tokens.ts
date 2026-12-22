import { AgentClass } from './enums/agent-class.enum.js';

// Constraint: User-Agent tokens published by each operator, matched case-insensitively.
export const DECLARED_AGENT_TOKENS: Readonly<Record<string, AgentClass>> = {
  gptbot: AgentClass.TrainingCrawler,
  claudebot: AgentClass.TrainingCrawler,
  ccbot: AgentClass.TrainingCrawler,
  'oai-searchbot': AgentClass.SearchCrawler,
  'claude-searchbot': AgentClass.SearchCrawler,
  perplexitybot: AgentClass.SearchCrawler,
  'chatgpt-user': AgentClass.AssistantUser,
  'claude-user': AgentClass.AssistantUser,
  'perplexity-user': AgentClass.AssistantUser,
  'google-agent': AgentClass.AssistantUser,
  'google-gemininotebook': AgentClass.AssistantUser,
  'google-notebooklm': AgentClass.AssistantUser,
  'meta-externalfetcher': AgentClass.AssistantUser,
  'meta-webindexer': AgentClass.SearchCrawler,
  'meta-externalagent': AgentClass.TrainingCrawler,
};
