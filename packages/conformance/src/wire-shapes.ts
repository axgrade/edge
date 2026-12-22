import { WIRE_FIELD } from './contract.js';
import { WIRE_ROOT } from './defaults.js';
import { DiscoveryReport } from './enums/origin-report.enum.js';
import { WebMcpScript } from './enums/web-mcp-script.enum.js';
import {
  type DiscoveryFileEntry,
  type EdgeManifest,
  type StepAsideSignal,
  type WebMcp,
} from './gateway-types.js';
import {
  flag,
  integer,
  listOf,
  nullableText,
  objectOf,
  optional,
  text,
} from './wire-readers.js';

// Constraint: the wire shapes the suite reads, declared once; a malformed shape fails with its field path.
export interface VisitPayload {
  class: string;
  operator: string | undefined;
  agent: string | undefined;
  confidence: string;
  pathTemplate: string;
  representation: string;
  status: number;
  bytes: number;
  count: number;
  windowSeconds: number;
}

export interface VisitEvent {
  eventId: string;
  occurredAt: string;
  payload: VisitPayload;
}

export interface TelemetryBatch {
  adapterVersion: string;
  events: VisitEvent[];
}

export interface ReportedFile {
  path: string;
  status: string;
}

export interface DiscoveryOriginReport {
  host: string;
  files: ReportedFile[];
}

export interface WireBody {
  body: string;
}

const visitPayload = objectOf<VisitPayload>(
  (field) => ({
    class: field(WIRE_FIELD.class, text),
    operator: field(WIRE_FIELD.operator, optional(text)),
    agent: field(WIRE_FIELD.agent, optional(text)),
    confidence: field(WIRE_FIELD.confidence, text),
    pathTemplate: field(WIRE_FIELD.pathTemplate, text),
    representation: field(WIRE_FIELD.representation, text),
    status: field(WIRE_FIELD.status, integer),
    bytes: field(WIRE_FIELD.bytes, integer),
    count: field(WIRE_FIELD.count, integer),
    windowSeconds: field(WIRE_FIELD.windowSeconds, integer),
  }),
  true,
);

const visitEvent = objectOf<VisitEvent>(
  (field) => ({
    eventId: field(WIRE_FIELD.eventId, text),
    occurredAt: field(WIRE_FIELD.occurredAt, text),
    payload: field(WIRE_FIELD.payload, visitPayload),
  }),
  true,
);

const telemetryBatch = objectOf<TelemetryBatch>(
  (field) => ({
    adapterVersion: field(WIRE_FIELD.adapterVersion, text),
    events: field(WIRE_FIELD.events, listOf(visitEvent)),
  }),
  true,
);

const stepAsideSignal = objectOf<StepAsideSignal>((field) => ({
  quotaExhausted: field(WIRE_FIELD.quotaExhausted, flag),
  renewsAt: field(WIRE_FIELD.renewsAt, nullableText),
}));

const discoveryFile = objectOf<DiscoveryFileEntry>((field) => ({
  path: field(WIRE_FIELD.path, text),
  url: field(WIRE_FIELD.url, text),
  contentType: field(WIRE_FIELD.contentType, text),
}));

const webMcp = objectOf<WebMcp>((field) => ({
  scriptPath: field(WebMcpScript.PathField, text),
}));

const edgeManifest = objectOf<EdgeManifest>((field) => ({
  contractVersion: field(WIRE_FIELD.contractVersion, text),
  installationId: field(WIRE_FIELD.installationId, text),
  generationId: field(WIRE_FIELD.generationId, text),
  approvedPrefixes: field(WIRE_FIELD.approvedPrefixes, listOf(text)),
  pathHashes: field(WIRE_FIELD.pathHashes, listOf(text)),
  ttlSeconds: field(WIRE_FIELD.ttlSeconds, integer),
  staleWindowSeconds: field(WIRE_FIELD.staleWindowSeconds, integer),
  classifiedAgentOptIn: field(WIRE_FIELD.classifiedAgentOptIn, listOf(text)),
  operatorDirectoryVersion: field(WIRE_FIELD.operatorDirectoryVersion, text),
  mcpUrl: field(WIRE_FIELD.mcpUrl, optional(text)),
  webMcp: field(WebMcpScript.ManifestField, optional(webMcp)),
  files: field(WIRE_FIELD.files, listOf(discoveryFile)),
  stepAside: field(WIRE_FIELD.stepAside, stepAsideSignal),
}));

// Constraint: PUT /v1/edge/discovery-origin — the backend rejects unknown fields.
const discoveryOriginReport = objectOf<DiscoveryOriginReport>(
  (field) => ({
    host: field(DiscoveryReport.HostField, text),
    files: field(
      WIRE_FIELD.files,
      listOf(
        objectOf<ReportedFile>(
          (entry) => ({
            path: entry(WIRE_FIELD.path, text),
            status: entry(WIRE_FIELD.status, text),
          }),
          true,
        ),
      ),
    ),
  }),
  true,
);

export function discoveryOriginReportOf({
  body,
}: WireBody): DiscoveryOriginReport {
  return discoveryOriginReport(JSON.parse(body), DiscoveryReport.Route);
}

export function telemetryBatchOf({ body }: WireBody): TelemetryBatch {
  return telemetryBatch(JSON.parse(body), WIRE_ROOT.batch);
}

export function receiptOf({ body }: WireBody): StepAsideSignal {
  return stepAsideSignal(JSON.parse(body), WIRE_ROOT.receipt);
}

export function manifestOf({ body }: WireBody): EdgeManifest {
  return edgeManifest(JSON.parse(body), WIRE_ROOT.manifest);
}
