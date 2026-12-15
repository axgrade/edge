// Constraint: the backend's AgentOperatorClass values, also used by manifest.classifiedAgentOptIn.
export enum AgentClass {
  TrainingCrawler = 'training_crawler',
  SearchCrawler = 'search_crawler',
  AssistantUser = 'assistant_user',
  // Constraint: a browser driven by an agent is never opted in to markdown.
  AgentBrowser = 'agent_browser',
  Other = 'other',
}
