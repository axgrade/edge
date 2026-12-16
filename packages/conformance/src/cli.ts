#!/usr/bin/env node
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { startVitest } from 'vitest/node';
import { KEY, HTTP_RUN, LOOPBACK } from './defaults.js';

const { values, positionals } = parseArgs({
  options: HTTP_RUN.options,
  allowPositionals: true,
});

const [adapterUrl, resetUrl, refreshUrl] = positionals;

if (adapterUrl === undefined || resetUrl === undefined) {
  process.stderr.write(HTTP_RUN.usage);
  process.exit(2);
}

process.env[HTTP_RUN.adapterUrlVariable] = adapterUrl;
process.env[HTTP_RUN.resetUrlVariable] = resetUrl;

if (refreshUrl !== undefined) {
  process.env[HTTP_RUN.refreshUrlVariable] = refreshUrl;
}

if (values.profile !== undefined) {
  process.env[HTTP_RUN.profileVariable] = values.profile;
}

process.stdout.write(
  `Point the adapter at origin http://${LOOPBACK}:${String(HTTP_RUN.originPort)}, gateway http://${LOOPBACK}:${String(HTTP_RUN.gatewayPort)}, key ${KEY}\n`,
);

const vitest = await startVitest([], {
  root: resolve(
    dirname(fileURLToPath(import.meta.url)),
    HTTP_RUN.packageRootFromCli,
  ),
  config: false,
  include: [HTTP_RUN.suiteFile],
  watch: false,
});

await vitest.close();
