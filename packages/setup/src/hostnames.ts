export function hostnamesOf(hosts: readonly string[]): string[] | undefined {
  const names = hosts.map((host) => host.trim().toLowerCase());

  return names.every(isHostname) ? names : undefined;
}

function isHostname(name: string): boolean {
  const address = `https://${name}`;

  // Constraint: a scheme, port, path or user info would never equal the host a request names.
  return URL.canParse(address) && new URL(address).hostname === name;
}
