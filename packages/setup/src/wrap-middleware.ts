import {
  isCallExpression,
  isFunction,
  type Node,
  type Program,
} from '@babel/types';
import { NEXT_HOST } from './contract.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { isHostCall, mentions, namesImportedFrom } from './host-call.js';
import { findMiddlewareExport } from './middleware-export.js';
import { matcherRefusal } from './middleware-matcher.js';
import { applyEdits } from './source-edits.js';
import { parseModule } from './syntax.js';
import { wrapEdits } from './wrap-edits.js';

export interface ExistingMiddleware {
  path: string;
  source: string;
  exportName: string;
  hosts: readonly string[];
}

export interface WrappedMiddleware {
  content: string;
}

export function wrapMiddleware({
  path,
  source,
  exportName,
  hosts,
}: ExistingMiddleware): WrappedMiddleware | RefusalReason {
  const program = parseModule(path, source)?.program;

  if (program === undefined) {
    return RefusalReason.MiddlewareUnreadable;
  }

  const exported = findMiddlewareExport(program, exportName);

  if (typeof exported === 'string') {
    return exported;
  }

  const { definition } = exported;

  if (isHostCall(definition, namesImportedFrom(program, NEXT_HOST.name))) {
    return { content: source };
  }

  return (
    definitionRefusal(definition, program) ??
    matcherRefusal(program) ?? {
      content: applyEdits(
        source,
        wrapEdits({ program, source, exported, hosts }),
      ),
    }
  );
}

function definitionRefusal(
  definition: Node,
  program: Program,
): RefusalReason | undefined {
  if (isCallExpression(definition)) {
    return RefusalReason.MiddlewareAlreadyWrapped;
  }

  // Constraint: a file that already names the wrapper elsewhere was edited by hand; a second import would clash.
  const isWrapperNamed =
    namesImportedFrom(program, NEXT_HOST.name).size > 0 ||
    mentions(program, NEXT_HOST.wrapper);

  return isFunction(definition) && !isWrapperNamed
    ? undefined
    : RefusalReason.MiddlewareExportUnclear;
}
