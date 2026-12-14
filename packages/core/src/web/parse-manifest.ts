import { isSupportedContractVersion } from '../contract-version.js';
import { type EdgeManifest, MANIFEST_FIELDS } from '../contract.js';

function isManifest(candidate: unknown): candidate is EdgeManifest {
  if (typeof candidate !== 'object' || candidate === null) {
    return false;
  }

  const fields = new Map<string, unknown>(Object.entries(candidate));
  const { text, lists, seconds } = MANIFEST_FIELDS;

  const isList = (field: unknown) =>
    Array.isArray(field) && field.every((entry) => typeof entry === 'string');

  return (
    text.every((name) => typeof fields.get(name) === 'string') &&
    lists.every((name) => isList(fields.get(name))) &&
    seconds
      .map((name) => fields.get(name))
      .every((field) => typeof field === 'number' && field >= 0) &&
    isSupportedContractVersion(
      String(fields.get(MANIFEST_FIELDS.contractVersion)),
    )
  );
}

export function parseManifest(text: string): EdgeManifest | undefined {
  try {
    const candidate: unknown = JSON.parse(text);

    return isManifest(candidate) ? candidate : undefined;
  } catch {
    return undefined;
  }
}
