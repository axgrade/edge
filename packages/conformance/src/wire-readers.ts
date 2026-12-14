import { WIRE_EXPECTATION } from './defaults.js';

export type Reader<Shape> = (wire: unknown, path: string) => Shape;

export type FieldReader = <Shape>(name: string, read: Reader<Shape>) => Shape;

export interface WireMismatch {
  path: string;
  expected: string;
  wire: unknown;
}

function fail({ path, expected, wire }: WireMismatch): never {
  throw new Error(`${path}: expected ${expected}, got ${JSON.stringify(wire)}`);
}

export const text: Reader<string> = (wire, path) =>
  typeof wire === 'string'
    ? wire
    : fail({ path, expected: WIRE_EXPECTATION.text, wire });

export const integer: Reader<number> = (wire, path) =>
  typeof wire === 'number' && Number.isInteger(wire)
    ? wire
    : fail({ path, expected: WIRE_EXPECTATION.integer, wire });

export const flag: Reader<boolean> = (wire, path) =>
  typeof wire === 'boolean'
    ? wire
    : fail({ path, expected: WIRE_EXPECTATION.flag, wire });

export const nullableText: Reader<string | null> = (wire, path) =>
  wire === null ? null : text(wire, path);

export function optional<Shape>(
  read: Reader<Shape>,
): Reader<Shape | undefined> {
  return (wire, path) => (wire === undefined ? undefined : read(wire, path));
}

export function listOf<Shape>(read: Reader<Shape>): Reader<Shape[]> {
  return (wire, path) =>
    Array.isArray(wire)
      ? wire.map((entry, index) => read(entry, `${path}[${String(index)}]`))
      : fail({ path, expected: WIRE_EXPECTATION.list, wire });
}

function fieldsAt(wire: unknown, path: string): Map<string, unknown> {
  // Constraint: the one place in the suite where an unknown wire value is narrowed to an object.
  if (typeof wire !== 'object' || wire === null || Array.isArray(wire)) {
    return fail({ path, expected: WIRE_EXPECTATION.object, wire });
  }

  return new Map(Object.entries(wire));
}

export function objectOf<Shape>(
  build: (field: FieldReader) => Shape,
  isStrict = false,
): Reader<Shape> {
  return (wire, path) => {
    const fields = fieldsAt(wire, path);
    const read = new Set<string>();

    const shape = build((name, readField) => {
      read.add(name);

      return readField(fields.get(name), `${path}.${name}`);
    });

    const unknown = [...fields.keys()].filter((name) => !read.has(name));

    // Constraint: a strict shape rejects keys the collector would reject.
    if (isStrict && unknown.length > 0) {
      fail({ path, expected: WIRE_EXPECTATION.knownKeys, wire: unknown });
    }

    return shape;
  };
}
