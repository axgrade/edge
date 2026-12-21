export enum NodeDecisionKind {
  Origin = 'origin',
  Respond = 'respond',
  // Constraint: an MCP answer may be an event stream; it is piped to the visitor, never held.
  Stream = 'stream',
  Settled = 'settled',
}
