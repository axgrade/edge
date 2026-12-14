import { describe } from 'vitest';
import { describeNodeHost } from './support/describe-node-host.js';
import { describeNodeSecurity } from './support/describe-node-security.js';
import { startKoa } from './support/framework-hosts.js';

describe('Koa middleware', () => {
  describeNodeHost(startKoa);
  describeNodeSecurity(startKoa);
});
