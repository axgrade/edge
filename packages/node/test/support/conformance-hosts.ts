import {
  type AdapterEnvironment,
  type EdgeAdapter,
} from '@axgrade/edge-conformance';
import { type HostStarter } from './framework-hosts.js';
import { type RunningHost, sendRequest } from './host-server.js';
import { forwardingTo } from './origin.js';

export class ConformanceHosts {
  private readonly started: Promise<RunningHost>[] = [];

  constructor(private readonly start: HostStarter) {}

  adapterFor({ originUrl, gatewayUrl, key }: AdapterEnvironment): EdgeAdapter {
    const host = this.start({
      options: { gatewayUrl, key },
      origin: forwardingTo(originUrl),
    });

    this.started.push(host);

    return { fetch: async (request) => sendRequest(await host, request) };
  }

  async closeAll(): Promise<void> {
    const hosts = await Promise.all(this.started);

    await Promise.all(hosts.map((host) => host.close()));
  }
}
