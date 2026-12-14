import { createEdgeHandler } from '@axgrade/edge-core';
import { NodeEdge } from './node-edge.js';
import { type NodeEdgeOptions, resolveConfig } from './options.js';

export function createNodeEdge(options: NodeEdgeOptions): NodeEdge | undefined {
  const { edge, hosts } = resolveConfig(options);

  return edge === undefined
    ? undefined
    : new NodeEdge({ handler: createEdgeHandler(edge), hosts });
}
