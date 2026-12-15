import { HEADER, WEB_BOT_AUTH } from '../contract.js';
import { headerText } from './headers.js';
import { completeOf, secondsOf } from './parse-json.js';

export interface WebBotSignature {
  keyId: string;
  created: number;
  expires: number;
  signature: string;
  base: string;
}

const { parameter, valueSeparator } = WEB_BOT_AUTH;

const SYNTAX = {
  // Constraint: RFC 8941 dictionary member; an inner list or a byte sequence keeps its parameters.
  member: /([a-z*][\w.*-]*)=("[^"]*"|\([^)]*\)[^,]*|[^,]*)/g,
  innerList: /^\(([^)]*)\)/,
  component: /"[^"]*"(?:;[a-z]+="[^"]*")*/g,
  parameterValue: /;([a-z]+)=(?:"([^"]*)"|(\d+))/g,
  byteSequence: /^:([A-Za-z\d+/]+={0,2}):$/,
  // Constraint: RFC 9421 §2.1 — a field component is a lowercase field name, optionally one dictionary member by key.
  field: /^"([a-z\d!#$%&'*+.^_`|~-]+)"$/,
  fieldMember: /^"([a-z\d!#$%&'*+.^_`|~-]+)";key="([^"]*)"$/,
} as const;

function dictionaryOf(header: string): Map<string, string> {
  return new Map(
    Array.from(header.matchAll(SYNTAX.member), (match): [string, string] => [
      match[1] ?? '',
      (match[2] ?? '').trim(),
    ]),
  );
}

function parametersOf(input: string): Map<string, string> {
  const list = SYNTAX.innerList.exec(input)?.[0] ?? '';

  return new Map(
    Array.from(
      input.slice(list.length).matchAll(SYNTAX.parameterValue),
      (match): [string, string] => [match[1] ?? '', match[2] ?? match[3] ?? ''],
    ),
  );
}

function componentValueOf(
  request: Request,
  component: string,
): string | undefined {
  if (component === WEB_BOT_AUTH.authority) {
    return new URL(request.url).host;
  }

  const [, dictionary, key] = SYNTAX.fieldMember.exec(component) ?? [];

  if (dictionary !== undefined && key !== undefined) {
    return dictionaryOf(headerText(request.headers, dictionary)).get(key);
  }

  const field = SYNTAX.field.exec(component)?.[1];

  return field === undefined ? undefined : request.headers.get(field)?.trim();
}

function signatureBaseOf(request: Request, input: string): string | undefined {
  const list = SYNTAX.innerList.exec(input)?.[1] ?? '';
  const components: string[] = list.match(SYNTAX.component) ?? [];

  // Constraint: draft-ietf-webbotauth-httpsig-protocol-01 §4 — @authority and Signature-Agent are always signed.
  const isCovered =
    components.includes(WEB_BOT_AUTH.authority) &&
    components.some((component) =>
      component.startsWith(WEB_BOT_AUTH.signatureAgent),
    );

  const lines = components
    .map((component) => [component, componentValueOf(request, component)])
    .filter((line): line is [string, string] => line[1] !== undefined)
    .map((line) => line.join(valueSeparator));

  return isCovered && lines.length === components.length
    ? [...lines, WEB_BOT_AUTH.signatureParams + valueSeparator + input].join(
        WEB_BOT_AUTH.lineSeparator,
      )
    : undefined;
}

export function webBotSignatureOf(
  request: Request,
): WebBotSignature | undefined {
  const inputs = dictionaryOf(
    headerText(request.headers, HEADER.signatureInput),
  );

  const [label, input] =
    [...inputs].find(
      ([, member]) =>
        parametersOf(member).get(parameter.tag) === WEB_BOT_AUTH.tag,
    ) ?? [];

  if (label === undefined || input === undefined) {
    return undefined;
  }

  const parameters = parametersOf(input);

  const signatures = dictionaryOf(
    headerText(request.headers, HEADER.signature),
  );

  return completeOf({
    keyId: parameters.get(parameter.keyId),
    created: secondsOf(Number(parameters.get(parameter.created))),
    expires: secondsOf(Number(parameters.get(parameter.expires))),
    signature: SYNTAX.byteSequence.exec(signatures.get(label) ?? '')?.[1],
    base: signatureBaseOf(request, input),
  });
}
