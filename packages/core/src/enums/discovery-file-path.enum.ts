// Constraint: the paths the gateway may list in manifest.files, equal to the backend's discovery file formats.
// A host that cannot see the origin's answer from its middleware checks the origin on exactly these.
export enum DiscoveryFilePath {
  LlmsTxt = '/llms.txt',
  AgentsMd = '/agents.md',
  AgentsMdUpper = '/AGENTS.md',
  OpenApi = '/openapi.json',
  Robots = '/robots.txt',
  Sitemap = '/sitemap.xml',
  AuthMd = '/auth.md',
  IndexMd = '/index.md',
  // Constraint: a prefix; every /.well-known/* path is a discovery path.
  WellKnownPrefix = '/.well-known/',
}
