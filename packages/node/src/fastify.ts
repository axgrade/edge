import { type FastifyPluginAsync } from 'fastify';
import { FASTIFY } from './contract.js';
import { createNodeEdge } from './create-node-edge.js';
import { DEFAULTS } from './defaults.js';
import { NodeDecisionKind } from './enums/node-decision-kind.enum.js';
import { continuesToOrigin } from './http/apply-decision.js';
import { OriginHold } from './http/origin-hold.js';
import { type NodeEdgeOptions } from './options.js';

interface OriginStart {
  signal: () => undefined;
  done: Promise<undefined>;
}

function originStart(): OriginStart {
  let signal = (): undefined => undefined;

  const done = new Promise<undefined>((resolve) => {
    signal = () => {
      resolve(undefined);

      return undefined;
    };
  });

  return { signal, done };
}

export function axgradeFastify(
  options: NodeEdgeOptions = {},
): FastifyPluginAsync {
  const edge = createNodeEdge(options);

  const plugin: FastifyPluginAsync = (instance) => {
    instance.addHook(FASTIFY.requestHook, async (request, reply) => {
      if (edge === undefined) {
        return;
      }

      const started = originStart();

      const origin = new OriginHold({
        native: reply.raw,
        start: started.signal,
        limitBytes: DEFAULTS.originHoldBytes,
        notFoundLimitBytes: DEFAULTS.notFoundHoldBytes,
      });

      // Order: Fastify runs the route only after this hook returns, so a held origin ends the hook and the hold settles later.
      const decision = await Promise.race([
        edge.route(
          {
            incoming: request.raw,
            method: request.method,
            url: request.url,
            protocol: request.protocol,
            trustedHostname: request.hostname,
            clientIp: request.ip,
          },
          origin,
        ),
        started.done,
      ]);

      if (decision === undefined) {
        return;
      }

      // Order: Fastify must let go of the reply before the core writes to it.
      if (
        decision.kind === NodeDecisionKind.Respond ||
        decision.kind === NodeDecisionKind.Stream
      ) {
        reply.hijack();
      }

      continuesToOrigin(reply.raw, decision);
    });

    return Promise.resolve();
  };

  return Object.assign(plugin, {
    [FASTIFY.skipOverride]: true,
    [FASTIFY.displayName]: FASTIFY.name,
  });
}
