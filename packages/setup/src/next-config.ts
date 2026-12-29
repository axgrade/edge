import {
  type File,
  isArrayExpression,
  isAssignmentExpression,
  isIdentifier,
  isMemberExpression,
  isObjectExpression,
  isObjectProperty,
  type Node,
  traverseFast,
} from '@babel/types';
import { EMPTY, STATIC_EXPORT } from './contract.js';
import { NextSetting } from './enums/next-setting.enum.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { literalText, nameOf, parseModule } from './syntax.js';

export interface NextConfigInput {
  path: string;
  source: string;
  extension: string;
}

export function nextConfigRefusal({
  path,
  source,
  extension,
}: NextConfigInput): RefusalReason | undefined {
  const file = parseModule(path, source);

  if (file === undefined) {
    return RefusalReason.NextConfigUnclear;
  }

  if (
    settingsOf(file, NextSetting.BasePath).some(
      (basePath) => literalText(basePath) !== EMPTY,
    )
  ) {
    return RefusalReason.NextBasePath;
  }

  const isNamedAsUsual = settingsOf(file, NextSetting.PageExtensions).every(
    (extensions) => lists(extensions, extension),
  );

  return isNamedAsUsual
    ? outputRefusal(file)
    : RefusalReason.NextPageExtensions;
}

function outputRefusal(file: File): RefusalReason | undefined {
  // Constraint: webpack's own `output` setting is an object in the same file.
  const outputs = settingsOf(file, NextSetting.Output)
    .filter((output) => !isObjectExpression(output))
    .map(literalText);

  if (outputs.includes(STATIC_EXPORT)) {
    return RefusalReason.NextStaticExport;
  }

  return outputs.includes(undefined)
    ? RefusalReason.NextConfigUnclear
    : undefined;
}

function settingsOf(file: File, name: string): Node[] {
  const settings: Node[] = [];

  traverseFast(file, (node) => {
    if (isObjectProperty(node) && nameOf(node.key) === name) {
      settings.push(node.value);
    }

    if (
      isAssignmentExpression(node) &&
      isMemberExpression(node.left) &&
      isIdentifier(node.left.property, { name })
    ) {
      settings.push(node.right);
    }
  });

  return settings;
}

function lists(extensions: Node, extension: string): boolean {
  return (
    isArrayExpression(extensions) &&
    extensions.elements.some(
      (element) => element && literalText(element) === extension,
    )
  );
}
