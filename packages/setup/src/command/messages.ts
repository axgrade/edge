import { EMPTY, LINE_FEED } from '../contract.js';
import { REFUSAL_MESSAGES, WARNING_MESSAGES } from '../defaults.js';
import { CommandText } from '../enums/command-text.enum.js';
import { type PackageManager } from '../enums/package-manager.enum.js';
import { commandNameOf } from '../lockfile/manager-command.js';
import { type SetupPlan, type SetupRefusal } from '../setup-plan.js';

export function linesOf(texts: readonly string[]): string {
  return texts.join(LINE_FEED);
}

function sectionOf(title: string, entries: readonly string[]): string[] {
  return entries.length === 0
    ? []
    : [EMPTY, title, ...entries.map((entry) => `  ${entry}`)];
}

export function installCommandOf(manager: PackageManager): string {
  return `${commandNameOf(manager)} install`;
}

export function refusalText({
  reason,
  candidates,
  manualSteps,
}: SetupRefusal): string {
  return linesOf([
    REFUSAL_MESSAGES[reason],
    CommandText.Refused,
    ...sectionOf(CommandText.Candidates, candidates),
    ...sectionOf(CommandText.ManualSteps, manualSteps),
  ]);
}

export function reviewText(
  { warnings }: SetupPlan,
  manager: PackageManager,
): string {
  return linesOf([
    ...sectionOf(
      CommandText.Warnings,
      warnings.map((warning) => WARNING_MESSAGES[warning]),
    ),
    ...sectionOf(CommandText.WillRun, [installCommandOf(manager)]),
  ]);
}

export function variablesText({ variables }: SetupPlan): string {
  return linesOf(
    sectionOf(
      CommandText.Variables,
      variables.map(({ name, isSecret }) =>
        isSecret ? `${name} ${CommandText.SecretVariable}` : name,
      ),
    ),
  );
}
