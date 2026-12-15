import { type EdgeManifest, HEADER } from './contract.js';
import { type OperatorDirectoryStore } from './operator-directory-store.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import {
  type AgentClassification,
  classifyAgent,
  userAgentOf,
} from './web/classify-agent.js';
import { isValidEd25519 } from './web/ed25519.js';
import { type OperatorDirectory } from './web/operator-directory.js';
import { signedAgentOf, signerOf } from './web/verified-agent.js';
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

export class AgentClassifier {
  constructor(private readonly deps: AgentClassifierDeps) {}

  async classify(
    request: Request,
    { manifest, context }: ClassificationTarget,
  ): Promise<AgentClassification> {
    const declared = classifyAgent(request.headers);
    // Constraint: a request without a signature never waits for the directory.
    const isUnsigned = !request.headers.has(HEADER.signatureInput);

    if (isUnsigned) {
      return declared;
    }

    // Constraint: any directory failure keeps the declared classification; classification never fails a request.
    const directory = await this.deps.directories.read(
      manifest.operatorDirectoryVersion,
      context,
    );

    if (directory === undefined) {
      return declared;
    }

    const signed = await this.signedAgentOf(request, directory);

    return signed ?? declared;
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
      ? signedAgentOf(signer.operator, userAgentOf(request.headers))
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
