import { type DiscoveryFileEntry } from './contract.js';
import { OriginStatus } from './enums/origin-report.enum.js';
import { type OriginReporter } from './origin-reporter.js';
import { type EdgeContext } from './ports.js';

// Constraint: PUT /v1/edge/discovery-origin accepts at most 32 files.
const MAX_REPORTED_FILES = 32;

export interface DiscoverySite {
  host: string;
  files: readonly DiscoveryFileEntry[];
  context: EdgeContext;
}

export interface DiscoveryOutcome {
  path: string;
  originStatus: number;
  isServed: boolean;
}

export interface ReportedFile {
  path: string;
  status: OriginStatus;
}

export class DiscoveryOrigins {
  private readonly statuses = new Map<string, OriginStatus>();
  private host = '';
  private files: readonly DiscoveryFileEntry[] = [];
  private body = '';

  constructor(private readonly reporter: OriginReporter) {}

  observe(
    { host, files, context }: DiscoverySite,
    outcome?: DiscoveryOutcome,
  ): void {
    const known = outcome && DiscoveryOrigins.knownOf(outcome);

    const isChanged =
      host !== this.host ||
      files !== this.files ||
      (known !== undefined && this.statuses.get(known.path) !== known.status);

    if (known !== undefined) {
      this.statuses.set(known.path, known.status);
    }

    if (isChanged) {
      this.host = host;
      this.files = files;
      this.body = this.snapshot();
    }

    // Constraint: nothing is reported before a status is known; an unknown path is omitted, never guessed.
    if (this.statuses.size > 0) {
      this.reporter.report(this.body, context);
    }
  }

  owns(path: string): boolean {
    return this.statuses.get(path) === OriginStatus.OriginOwned;
  }

  private static knownOf({
    path,
    originStatus,
    isServed,
  }: DiscoveryOutcome): ReportedFile | undefined {
    // Constraint: the origin's non-404 owns the path; our file replacing its 404 is served; a failed download tells nothing.
    if (originStatus !== 404) {
      return { path, status: OriginStatus.OriginOwned };
    }

    return isServed ? { path, status: OriginStatus.Served } : undefined;
  }

  private snapshot(): string {
    // Constraint: PUT /v1/edge/discovery-origin replaces the installation's report with who answered each path seen.
    // Constraint: only the manifest's current paths, each once; a path the manifest dropped leaves the report.
    const paths = [...new Set(this.files.map(({ path }) => path))]
      .filter((path) => this.statuses.has(path))
      .slice(0, MAX_REPORTED_FILES);

    return JSON.stringify({
      host: this.host,
      files: paths.map((path) => ({ path, status: this.statuses.get(path) })),
    });
  }
}
