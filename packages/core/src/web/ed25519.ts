import { WEB_BOT_AUTH } from '../contract.js';

export interface SignatureCheck {
  publicKey: string;
  signature: string;
  base: string;
}

export async function isValidEd25519({
  publicKey,
  signature,
  base,
}: SignatureCheck): Promise<boolean> {
  const { algorithm, keyFormat, keyType, usage } = WEB_BOT_AUTH;

  try {
    const key = await crypto.subtle.importKey(
      keyFormat,
      { kty: keyType, crv: algorithm, x: publicKey },
      { name: algorithm },
      false,
      [usage],
    );

    const bytes = Uint8Array.from(atob(signature), (char) =>
      char.charCodeAt(0),
    );

    return await crypto.subtle.verify(
      algorithm,
      key,
      bytes,
      new TextEncoder().encode(base),
    );
  } catch {
    // Constraint: a key or a signature the platform rejects is not verified; the request stays declared.
    return false;
  }
}
