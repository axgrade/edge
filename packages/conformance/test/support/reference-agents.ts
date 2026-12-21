import { AgentClass } from '../../src/enums/agent-class.enum.js';
import { listOf, objectOf, text } from '../../src/wire-readers.js';

export interface ReferenceAgent {
  class: string;
  operator?: string;
  agent?: string;
}

interface WireAgent {
  name: string;
  agentClass: string;
  userAgentPatterns: string[];
}

interface WireOperator {
  operatorKey: string;
  agents: WireAgent[];
}

interface WireDirectory {
  operators: WireOperator[];
}

const PUBLISHED_VERSION = /^[1-9]\d*$/;

const wireAgent = objectOf<WireAgent>((field) => ({
  name: field('name', text),
  agentClass: field('agentClass', text),
  userAgentPatterns: field('userAgentPatterns', listOf(text)),
}));

const wireOperator = objectOf<WireOperator>((field) => ({
  operatorKey: field('operatorKey', text),
  agents: field('agents', listOf(wireAgent)),
}));

const wireDirectory = objectOf<WireDirectory>((field) => ({
  operators: field('operators', listOf(wireOperator)),
}));

export function isPublishedVersion(version: string): boolean {
  return PUBLISHED_VERSION.test(version);
}

export function referenceAgentOf(
  directory: string | undefined,
  userAgent: string,
): ReferenceAgent {
  // Constraint: test-only; a directory pattern matches the User-Agent case-insensitively, as in the core.
  const { operators } =
    directory === undefined
      ? { operators: [] }
      : wireDirectory(JSON.parse(directory), 'directory');

  const lowered = userAgent.toLowerCase();

  const named = operators.flatMap(({ operatorKey, agents }) =>
    agents
      .filter(({ userAgentPatterns }) =>
        userAgentPatterns.some((pattern) =>
          lowered.includes(pattern.toLowerCase()),
        ),
      )
      .map(({ name, agentClass }) => ({
        class: agentClass,
        operator: operatorKey,
        agent: name,
      })),
  );

  return named[0] ?? { class: AgentClass.Other };
}
