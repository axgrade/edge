import { isSupportedContractVersion } from '../contract-version.js';
import { type EdgeManifest, MANIFEST_FIELDS } from '../contract.js';

function isManifest(candidate: unknown): candidate is EdgeManifest {
  if (typeof candidate !== 'object' || candidate === null) {
    return false;
  }

  const fields = candidate as Record<string, unknown>;
  const { text, lists, seconds } = MANIFEST_FIELDS;

  const isList = (field: unknown) =>
    Array.isArray(field) && field.every((entry) => typeof entry === 'string');

  return (
    text.every((name) => typeof fields[name] === 'string') &&
    lists.every((name) => isList(fields[name])) &&
    seconds
      .map((name) => fields[name])
      .every((field) => typeof field === 'number' && field >= 0) &&
    isSupportedContractVersion(String(fields[MANIFEST_FIELDS.contractVersion]))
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
