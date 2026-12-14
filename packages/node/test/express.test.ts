import { describe } from 'vitest';
import { describeNodeHost } from './support/describe-node-host.js';
import { describeNodeSecurity } from './support/describe-node-security.js';
import { startExpress } from './support/framework-hosts.js';

describe('Express middleware', () => {
  describeNodeHost(startExpress);
  describeNodeSecurity(startExpress);
});
