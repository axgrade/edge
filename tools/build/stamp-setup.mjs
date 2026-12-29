// Writes into the built @axgrade/setup the versions of the host packages it adds to a site.
import { readFileSync, writeFileSync } from 'node:fs';

const CONTRACT = 'dist/contract.js';
const HOSTS = ['next', 'vercel'];

const stamped = HOSTS.reduce(
  (code, directory) => {
    const { version } = JSON.parse(
      readFileSync(`../${directory}/package.json`, 'utf8'),
    );
    const placeholder = `'^0.0.0-${directory}'`;

    if (code.split(placeholder).length !== 2) {
      throw new Error(`Expected one ${placeholder} in ${CONTRACT}`);
    }

    return code.replace(placeholder, `'^${version}'`);
  },
  readFileSync(CONTRACT, 'utf8'),
);

writeFileSync(CONTRACT, stamped);
