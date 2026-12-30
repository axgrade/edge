import {
  isCallExpression,
  isFunction,
  type Node,
  type Program,
} from '@babel/types';
import { NEXT_HOST } from './contract.js';
import { PlanWarning } from './enums/plan-warning.enum.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { isHostCall, mentions, namesImportedFrom } from './host-call.js';
import { findMiddlewareExport } from './middleware-export.js';
import { checkMatcher } from './middleware-matcher.js';
import { type HostOptions } from './setup-plan.js';
import { applyEdits } from './source-edits.js';
import { parseModule } from './syntax.js';
import { type WrapInput, wrapEdits } from './wrap-edits.js';

export interface ExistingMiddleware {
  path: string;
  source: string;
  exportName: string;
  options: HostOptions;
}

export interface WrappedMiddleware {
  content: string;
  warnings: readonly PlanWarning[];
}

export function wrapMiddleware({
  path,
  source,
  exportName,
  options,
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
    return { content: source, warnings: [] };
  }

  return (
    definitionRefusal(definition, program) ??
    wrapExport({ program, source, exported, options })
  );
}

function wrapExport(input: WrapInput): WrappedMiddleware | RefusalReason {
  const matcher = checkMatcher(input.program);

  if (typeof matcher === 'string') {
    return matcher;
  }

  return {
    content: applyEdits(input.source, wrapEdits(input)),
    warnings: isCallExpression(input.exported.definition)
      ? [...matcher, PlanWarning.LibraryMiddleware]
      : matcher,
  };
}

function definitionRefusal(
  definition: Node,
  program: Program,
): RefusalReason | undefined {
  // Constraint: a file that already names the wrapper elsewhere was edited by hand; a second import would clash.
  const isWrapperNamed =
    namesImportedFrom(program, NEXT_HOST.name).size > 0 ||
    mentions(program, NEXT_HOST.wrapper);

  if (isWrapperNamed) {
    return RefusalReason.MiddlewareExportUnclear;
  }

  return isFunction(definition) || isCallExpression(definition)
    ? undefined
    : RefusalReason.MiddlewareExportUnclear;
}
