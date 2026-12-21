import { type FakeGateway } from './fake-gateway.js';
import { SITE, siteRequest, START_PATH } from './fixtures.js';

export interface BotKey {
  keyId: string;
  publicKey: string;
  privateKey: CryptoKey;
}

export interface WireAgent {
  name: string;
  agentClass: string;
  userAgentPatterns: string[];
  ipRangesSourceUrl: string | null;
  ipRanges: string[];
}

export interface WireOperator {
  operatorKey: string;
  displayName: string;
  documentationUrl: string;
  signatureDirectoryUrl: string | null;
  signatureKeys: Pick<BotKey, 'keyId' | 'publicKey'>[];
  agents: WireAgent[];
}

export interface WireDirectory {
  version: number;
  contentHash: string;
  operators: WireOperator[];
  disabledOperators: string[];
}

export interface SignedRequestInput {
  key: BotKey;
  userAgent: string;
  createdSeconds: number;
  lifetimeSeconds?: number;
  components?: string[];
  signedAuthority?: string;
  keyId?: string;
}

export const DIRECTORY_VERSION = '7';
export const DIRECTORY_PATH = `/v1/edge/operator-directory/${DIRECTORY_VERSION}`;
export const ASSISTANT_UA = 'Mozilla/5.0 (compatible; ChatGPT-User/1.0)';
export const BROWSER_AGENT_UA = 'Mozilla/5.0 (compatible; OpenAI-Operator/1.0)';
export const SIGNATURE_AGENT =
  '"https://chatgpt.com/.well-known/http-message-signatures-directory"';
export const WEB_BOT_COMPONENTS = ['"@authority"', '"signature-agent"'];
const HOUR_SECONDS = 3600;

export async function createBotKey(keyId = 'bot-key-1'): Promise<BotKey> {
  const pair = await crypto.subtle.generateKey('Ed25519', true, [
    'sign',
    'verify',
  ]);

  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);

  return { keyId, publicKey: String(jwk.x), privateKey: pair.privateKey };
}

export function directoryFor(key: BotKey): WireDirectory {
  return {
    version: Number(DIRECTORY_VERSION),
    contentHash: 'a'.repeat(64),
    operators: [
      {
        operatorKey: 'openai',
        displayName: 'OpenAI',
        documentationUrl: 'https://platform.openai.com/docs/bots',
        signatureDirectoryUrl:
          'https://chatgpt.com/.well-known/http-message-signatures-directory',
        signatureKeys: [{ keyId: key.keyId, publicKey: key.publicKey }],
        agents: [
          {
            name: 'ChatGPT-User',
            agentClass: 'assistant_user',
            userAgentPatterns: ['ChatGPT-User'],
            ipRangesSourceUrl: 'https://openai.com/chatgpt-user.json',
            ipRanges: ['23.98.142.176/28', '2a01:4f8::/32'],
          },
          {
            name: 'OpenAI-Operator',
            agentClass: 'agent_browser',
            userAgentPatterns: ['OpenAI-Operator'],
            ipRangesSourceUrl: null,
            ipRanges: [],
          },
          {
            name: 'GPTBot',
            agentClass: 'training_crawler',
            userAgentPatterns: ['GPTBot'],
            ipRangesSourceUrl: null,
            ipRanges: [],
          },
          {
            name: 'OAI-SearchBot',
            agentClass: 'search_crawler',
            userAgentPatterns: ['OAI-SearchBot'],
            ipRangesSourceUrl: null,
            ipRanges: [],
          },
        ],
      },
      {
        operatorKey: 'anthropic',
        displayName: 'Anthropic',
        documentationUrl: 'https://support.anthropic.com',
        signatureDirectoryUrl: null,
        signatureKeys: [],
        agents: [
          {
            name: 'ClaudeBot',
            agentClass: 'training_crawler',
            userAgentPatterns: ['ClaudeBot'],
            ipRangesSourceUrl: null,
            ipRanges: [],
          },
        ],
      },
      {
        operatorKey: 'microsoft',
        displayName: 'Microsoft',
        documentationUrl: 'https://www.bing.com/webmasters',
        signatureDirectoryUrl: null,
        signatureKeys: [],
        agents: [
          {
            name: 'bingbot',
            agentClass: 'search_crawler',
            userAgentPatterns: ['BingBot'],
            ipRangesSourceUrl: null,
            ipRanges: [],
          },
        ],
      },
    ],
    disabledOperators: [],
  };
}

export function serveDirectory(
  gateway: FakeGateway,
  directory: WireDirectory,
): void {
  gateway.answerWith(DIRECTORY_PATH, () =>
    Promise.resolve(Response.json(directory)),
  );
}

export async function signedRequest(
  input: SignedRequestInput,
): Promise<Request> {
  const {
    key,
    userAgent,
    createdSeconds,
    lifetimeSeconds = HOUR_SECONDS,
    components = WEB_BOT_COMPONENTS,
    signedAuthority = new URL(SITE).host,
    keyId = key.keyId,
  } = input;

  const parameters = `(${components.join(' ')});created=${String(createdSeconds)};expires=${String(createdSeconds + lifetimeSeconds)};keyid="${keyId}";alg="ed25519";tag="web-bot-auth"`;

  const values = new Map([
    ['"@authority"', signedAuthority],
    ['"signature-agent"', SIGNATURE_AGENT],
  ]);

  const base = [
    ...components.map(
      (component) => `${component}: ${String(values.get(component))}`,
    ),
    `"@signature-params": ${parameters}`,
  ].join('\n');

  const signature = new Uint8Array(
    await crypto.subtle.sign(
      'Ed25519',
      key.privateKey,
      new TextEncoder().encode(base),
    ),
  );

  return siteRequest(START_PATH, {
    headers: {
      'user-agent': userAgent,
      'signature-agent': SIGNATURE_AGENT,
      'signature-input': `sig1=${parameters}`,
      signature: `sig1=:${btoa(String.fromCharCode(...signature))}:`,
    },
  });
}
