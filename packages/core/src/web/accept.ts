import { ACCEPT_SYNTAX, MEDIA_TYPE } from '../contract.js';

interface MediaRange {
  range: string;
  quality: number;
}

function parseAccept(accept: string): MediaRange[] {
  return accept.split(ACCEPT_SYNTAX.rangeSeparator).map((entry) => {
    const [range, ...parameters] = entry
      .split(ACCEPT_SYNTAX.parameterSeparator)
      .map((part) => part.trim().toLowerCase());

    const quality = parameters.find((parameter) =>
      parameter.startsWith(ACCEPT_SYNTAX.qualityPrefix),
    );

    return {
      range: range ?? '',
      quality:
        quality === undefined
          ? 1
          : Number(quality.slice(ACCEPT_SYNTAX.qualityPrefix.length)) || 0,
    };
  });
}

function qualityOf(ranges: readonly MediaRange[], mediaType: string): number {
  const [type] = mediaType.split(ACCEPT_SYNTAX.typeSeparator);

  // Constraint: RFC 9110 §12.5.1 — the most specific matching range sets the quality.
  const match =
    ranges.find(({ range }) => range === mediaType) ??
    ranges.find(
      ({ range }) => range === `${String(type)}${ACCEPT_SYNTAX.anySubtype}`,
    ) ??
    ranges.find(({ range }) => range === ACCEPT_SYNTAX.anyType);

  return match?.quality ?? 0;
}

export function namesMarkdown(accept: string): boolean {
  // Constraint: only an explicit text/markdown range asks for it; */* or text/* does not.
  return parseAccept(accept).some(
    ({ range, quality }) => range === MEDIA_TYPE.markdown && quality > 0,
  );
}

export function prefersMarkdown(accept: string): boolean {
  const ranges = parseAccept(accept);
  const markdown = qualityOf(ranges, MEDIA_TYPE.markdown);

  // Constraint: ADR-133 — markdown only when Accept ranks it strictly above html.
  return markdown > 0 && markdown > qualityOf(ranges, MEDIA_TYPE.html);
}
