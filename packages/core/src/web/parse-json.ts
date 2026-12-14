export type Complete<Fields> = {
  [Name in keyof Fields]-?: Exclude<Fields[Name], undefined>;
};

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function fieldsOf<Name extends string>(
  candidate: unknown,
): Partial<Record<Name, unknown>> {
  // Constraint: the one place an untrusted value is narrowed to an object; everything else reads its fields.
  const isObject = typeof candidate === 'object' && candidate !== null;

  const fields: Partial<Record<string, unknown>> = isObject
    ? Object.fromEntries(Object.entries(candidate))
    : {};

  return fields;
}

export function textOf(field: unknown): string | undefined {
  return typeof field === 'string' ? field : undefined;
}

export function flagOf(field: unknown): boolean | undefined {
  return typeof field === 'boolean' ? field : undefined;
}

export function secondsOf(field: unknown): number | undefined {
  return typeof field === 'number' && field >= 0 ? field : undefined;
}

export function textsOf(field: unknown): string[] | undefined {
  const list: unknown[] = Array.isArray(field) ? field : [];
  const texts = list.filter((entry) => typeof entry === 'string');

  return Array.isArray(field) && texts.length === list.length
    ? texts
    : undefined;
}

export function entriesOf<Entry>(
  list: unknown,
  entryOf: (entry: unknown) => Entry | undefined,
): Entry[] | undefined {
  // Constraint: a malformed entry is dropped; only a missing list is fatal.
  return Array.isArray(list)
    ? list.map(entryOf).filter((entry) => entry !== undefined)
    : undefined;
}

function isComplete<Fields extends object>(
  fields: Fields,
): fields is Fields & Complete<Fields> {
  return Object.values(fields).every((field) => field !== undefined);
}

export function completeOf<Fields extends object>(
  fields: Fields,
): Complete<Fields> | undefined {
  // Constraint: a record read from the gateway is usable only when every field passed its reader.
  return isComplete(fields) ? fields : undefined;
}
