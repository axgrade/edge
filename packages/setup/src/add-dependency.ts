import {
  isObjectExpression,
  isObjectProperty,
  type Node,
  type ObjectExpression,
} from '@babel/types';
import { EMPTY, LINE_FEED } from './contract.js';
import { PackageField } from './enums/package-field.enum.js';
import { type AddedDependency } from './setup-plan.js';
import { applyEdits, type SourceEdit } from './source-edits.js';
import {
  endOf,
  nameOf,
  parseJsonObject,
  propertyOf,
  startOf,
} from './syntax.js';

export function addDependency(
  source: string,
  { name, range }: AddedDependency,
): string {
  const root = parseJsonObject(source);

  if (root === undefined) {
    return source;
  }

  const entry = `${JSON.stringify(name)}: ${JSON.stringify(range)}`;
  const dependencies = propertyOf(root, PackageField.Dependencies);

  const edit =
    isObjectExpression(dependencies) && dependencies.properties.length > 0
      ? entryEdit({ source, object: dependencies, name, entry })
      : blockEdit({ source, root, dependencies, entry });

  return applyEdits(source, [edit]);
}

interface BlockPlace {
  source: string;
  root: ObjectExpression;
  dependencies: Node | undefined;
  entry: string;
}

function blockEdit({
  source,
  root,
  dependencies,
  entry,
}: BlockPlace): SourceEdit {
  const gap = gapBeforeFirst(source, root);
  const block = `{${innerGapOf(gap)}${entry}${gap}}`;

  return dependencies === undefined
    ? appended(
        root,
        `${gap}${JSON.stringify(PackageField.Dependencies)}: ${block}`,
      )
    : { start: startOf(dependencies), end: endOf(dependencies), text: block };
}

interface EntryPlace {
  source: string;
  object: ObjectExpression;
  name: string;
  entry: string;
}

function entryEdit({ source, object, name, entry }: EntryPlace): SourceEdit {
  const gap = gapBeforeFirst(source, object);

  const next = object.properties
    .filter((property) => isObjectProperty(property))
    .find(({ key }) => (nameOf(key) ?? EMPTY) > name);

  return next === undefined
    ? appended(object, `${gap}${entry}`)
    : { start: startOf(next), end: startOf(next), text: `${entry},${gap}` };
}

function appended(object: ObjectExpression, text: string): SourceEdit {
  const last = object.properties.at(-1);
  const position = last === undefined ? startOf(object) + 1 : endOf(last);

  return {
    start: position,
    end: position,
    text: last === undefined ? text : `,${text}`,
  };
}

function gapBeforeFirst(source: string, object: ObjectExpression): string {
  const [first] = object.properties;

  return first === undefined
    ? EMPTY
    : source.slice(startOf(object) + 1, startOf(first));
}

function innerGapOf(gap: string): string {
  const indentation = gap.slice(gap.lastIndexOf(LINE_FEED) + 1);

  return gap.includes(LINE_FEED) ? gap + indentation : gap;
}
