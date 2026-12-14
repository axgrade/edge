import { HTTP_RUN } from './defaults.js';
import { defineConformance } from './describe-conformance.js';

defineConformance({
  createAdapter: () => ({ fetch: (request) => fetch(request) }),
  siteUrl: process.env[HTTP_RUN.adapterUrlVariable] ?? '',
  originPort: HTTP_RUN.originPort,
  gatewayPort: HTTP_RUN.gatewayPort,
  resetUrl: process.env[HTTP_RUN.resetUrlVariable] ?? '',
});
