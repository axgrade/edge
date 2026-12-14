import { type Server } from 'node:http';

export function portOf(server: Server): number {
  const address = server.address();

  // Constraint: the one place a listening address is narrowed; a pipe or a closed server has no port.
  if (typeof address !== 'object' || address === null) {
    throw new Error('the server is not listening on a TCP port');
  }

  return address.port;
}
