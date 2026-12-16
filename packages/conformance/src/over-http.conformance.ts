import { HEADER, IDENTITY_ENCODING } from './contract.js';
import { HTTP_RUN } from './defaults.js';
import { defineConformance } from './describe-conformance.js';
import { ConformanceProfile } from './enums/conformance-profile.enum.js';

defineConformance({
  createAdapter: () => ({
    fetch: (request) => {
      const headers = new Headers(request.headers);

      headers.set(
        HEADER.acceptEncoding,
        headers.get(HEADER.acceptEncoding) ?? IDENTITY_ENCODING,
      );

      return fetch(new Request(request, { headers }));
    },
  }),
  profile: ConformanceProfile.Default,
  siteUrl: process.env[HTTP_RUN.adapterUrlVariable] ?? '',
  originPort: HTTP_RUN.originPort,
  gatewayPort: HTTP_RUN.gatewayPort,
  resetUrl: process.env[HTTP_RUN.resetUrlVariable] ?? '',
  refreshUrl: process.env[HTTP_RUN.refreshUrlVariable],
});
