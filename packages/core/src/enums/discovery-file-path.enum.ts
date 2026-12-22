// Constraint: the paths the gateway may list in manifest.files, equal to the backend's discovery file formats, and
// /mcp, relayed to manifest.mcpUrl. A host that cannot see the origin's answer from its middleware checks the origin on exactly these.
export enum DiscoveryFilePath {
  LlmsTxt = '/llms.txt',
  AgentsMd = '/agents.md',
  AgentsMdUpper = '/AGENTS.md',
  OpenApi = '/openapi.json',
  Robots = '/robots.txt',
  Sitemap = '/sitemap.xml',
  AuthMd = '/auth.md',
  IndexMd = '/index.md',
  Mcp = '/mcp',
  ApiCatalog = '/.well-known/api-catalog',
  Ard = '/.well-known/ard.json',
  McpServerCard = '/.well-known/mcp/server-card.json',
  // Constraint: the one executable file; served and named in <script> only while the manifest carries webMcp.
  WebMcpScript = '/.well-known/axgrade/webmcp.js',
  // Constraint: a prefix; every /.well-known/* path is a discovery path.
  WellKnownPrefix = '/.well-known/',
}
