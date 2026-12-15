// Constraint: agent.visit confidence values; None is a person, counted only when it asks for markdown.
export enum AgentLevel {
  Verified = 'verified',
  Declared = 'declared',
  None = 'none',
}
