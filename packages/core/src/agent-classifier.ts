import { type EdgeManifest, HEADER } from './contract.js';
import { AgentLevel } from './enums/agent-level.enum.js';
import type { OperatorDirectoryStore } from './operator-directory-store.js';
import type { EdgeConfig } from './options.js';
import type { EdgeContext } from './ports.js';
import {
  type AgentClassification,
  classifyAgent,
  userAgentOf,
} from './web/classify-agent.js';
import { isValidEd25519 } from './web/ed25519.js';
import { type IpAddress, ipAddressOf } from './web/ip-range.js';
import type { OperatorDirectory } from './web/operator-directory.js';
import {
  rangedAgentOf,
  signerOf,
  verifiedAgentOf,
} from './web/verified-agent.js';
import {
  type WebBotSignature,
  webBotSignatureOf,
} from './web/web-bot-signature.js';

export interface AgentClassifierDeps {
  config: EdgeConfig;
  directories: OperatorDirectoryStore;
}

export interface ClassificationTarget {
  manifest: EdgeManifest;
  context: EdgeContext;
}

interface VerificationTarget {
  directory: OperatorDirectory;
  address: IpAddress | undefined;
}

export class AgentClassifier {
  constructor(private readonly deps: AgentClassifierDeps) {}

  async classify(
    request: Request,
    { manifest, context }: ClassificationTarget,
  ): Promise<AgentClassification> {
    const version = manifest.operatorDirectoryVersion;

    const declared = classifyAgent(
      request.headers,
      this.deps.directories.peek(version, context),
    );

    // Constraint: the visitor IP is parsed here and never leaves the classifier; a malformed one matches no range.
    const address =
      context.clientIp === undefined
        ? undefined
        : ipAddressOf(context.clientIp);

    const isRangeCandidate =
      declared.level === AgentLevel.Declared && address !== undefined;

    // Constraint: only a signed request or a declared agent with an IP waits for the directory; a human never does.
    const isUnverifiable =
      !request.headers.has(HEADER.signatureInput) && !isRangeCandidate;

    if (isUnverifiable) {
      return declared;
    }

    // Constraint: any directory failure keeps the declared classification; classification never fails a request.
    const directory = await this.deps.directories.read(version, context);

    return directory === undefined
      ? declared
      : ((await this.verifiedOf(request, { directory, address })) ??
          classifyAgent(request.headers, directory));
  }

  private async verifiedOf(
    request: Request,
    { directory, address }: VerificationTarget,
  ): Promise<AgentClassification | undefined> {
    const signed = await this.signedAgentOf(request, directory);

    const ranged =
      address === undefined
        ? undefined
        : rangedAgentOf(directory, {
            address,
            userAgent: userAgentOf(request.headers),
          });

    // Order: a valid signature, then a published IP range; the caller falls back to the declared User-Agent.
    return signed ?? ranged;
  }

  private async signedAgentOf(
    request: Request,
    directory: OperatorDirectory,
  ): Promise<AgentClassification | undefined> {
    const signature = webBotSignatureOf(request);
    const signer = signature && signerOf(directory, signature.keyId);

    if (
      signature === undefined ||
      signer === undefined ||
      !this.isFresh(signature)
    ) {
      return undefined;
    }

    const isAuthentic = await isValidEd25519({
      publicKey: signer.publicKey,
      signature: signature.signature,
      base: signature.base,
    });

    return isAuthentic
      ? verifiedAgentOf(signer.operator, userAgentOf(request.headers))
      : undefined;
  }

  private isFresh({ created, expires }: WebBotSignature): boolean {
    const { clock, signatureSkewSeconds } = this.deps.config;
    const nowSeconds = clock.now() / 1000;

    // Constraint: RFC 9421 §3.2.1 — reject a signature created in the future or past its expiry.
    return (
      created <= nowSeconds + signatureSkewSeconds &&
      nowSeconds <= expires + signatureSkewSeconds
    );
  }
}
