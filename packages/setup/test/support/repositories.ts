import {
  PlanKind,
  planSetup,
  type RefusalReason,
  type SetupInput,
  type SetupPlan,
  type SourceFile,
} from '../../src/index.js';

export const HOST = 'shop.example';

export type FileContents = Record<string, string>;

export function filesOf(contents: FileContents): SourceFile[] {
  return Object.entries(contents).map(([path, content]) => ({ path, content }));
}

export function nextPackage(next = '15.5.29'): string {
  return `{
  "name": "shop",
  "dependencies": {
    "next": "${next}",
    "react": "19.0.0"
  }
}
`;
}

export function nextSite(changes: FileContents = {}): FileContents {
  return {
    'package.json': nextPackage(),
    'tsconfig.json': '{}',
    'app/page.tsx': '',
    ...changes,
  };
}

export function middlewareWith(matcher: string): FileContents {
  return nextSite({
    'middleware.ts': `export function middleware() {}\nexport const config = { matcher: ${matcher} };\n`,
  });
}

export function vercelSite(changes: FileContents = {}): FileContents {
  return {
    'package.json':
      '{\n  "type": "module",\n  "devDependencies": {\n    "vite": "^8.0.0"\n  }\n}\n',
    'index.html': '',
    'vercel.json': '{}',
    ...changes,
  };
}

export function planOf(
  contents: FileContents,
  options: Partial<SetupInput> = {},
): SetupPlan {
  const outcome = planSetup({
    files: filesOf(contents),
    hosts: [HOST],
    ...options,
  });

  if (outcome.kind === PlanKind.Refused) {
    throw new Error(`Refused: ${outcome.reason}`);
  }

  return outcome;
}

export function reasonOf(
  contents: FileContents,
  options: Partial<SetupInput> = {},
): RefusalReason | undefined {
  const outcome = planSetup({
    files: filesOf(contents),
    hosts: [HOST],
    ...options,
  });

  return outcome.kind === PlanKind.Refused ? outcome.reason : undefined;
}

export function contentIn(plan: SetupPlan, path: string): string | undefined {
  return plan.files.find((file) => file.path === path)?.content;
}

export function afterApplying(
  contents: FileContents,
  plan: SetupPlan,
): FileContents {
  return {
    ...contents,
    ...Object.fromEntries(
      plan.files.map(({ path, content }) => [path, content]),
    ),
  };
}
