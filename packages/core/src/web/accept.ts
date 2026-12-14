import { MEDIA_TYPE } from '../contract.js';

interface MediaRange {
  range: string;
  quality: number;
}

function parseAccept(accept: string): MediaRange[] {
  return accept.split(',').map((entry) => {
    const [range = '', ...parameters] = entry
      .split(';')
      .map((part) => part.trim().toLowerCase());
    const quality = parameters.find((parameter) => parameter.startsWith('q='));

    return {
      range,
      quality: quality === undefined ? 1 : Number(quality.slice(2)) || 0,
    };
  });
}

function qualityOf(ranges: readonly MediaRange[], mediaType: string): number {
  const [type] = mediaType.split('/');
  // Constraint: RFC 9110 §12.5.1 — the most specific matching range sets the quality.
  const match =
    ranges.find(({ range }) => range === mediaType) ??
    ranges.find(({ range }) => range === `${String(type)}/*`) ??
    ranges.find(({ range }) => range === '*/*');

  return match?.quality ?? 0;
}

export function prefersMarkdown(accept: string): boolean {
  const ranges = parseAccept(accept);
  const markdown = qualityOf(ranges, MEDIA_TYPE.markdown);

  // Constraint: ADR-133 — markdown only when Accept ranks it strictly above html.
  return markdown > 0 && markdown > qualityOf(ranges, MEDIA_TYPE.html);
}
