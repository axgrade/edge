import { type EdgeManifest, HEADER, MEDIA_TYPE, NO_TEXT } from '../contract.js';
import { HEAD_LINKED_FILES } from '../discovery-paths.js';
import { HeadLinkRelation } from '../enums/head-link-relation.enum.js';
import { headerText } from './headers.js';
import { markdownTwinOf } from './request-path.js';

// Constraint: RFC 9111 §5.2.2.6 — an origin that sends no-transform forbids any change to its body.
const NO_TRANSFORM = /(?:^|,)\s*no-transform\s*(?:,|$)/i;
// Constraint: the edge writes double-quoted attribute values, so these become character references.
const ATTRIBUTE_UNSAFE = /[&"<>]/g;

export interface HeadLink {
  rel: HeadLinkRelation;
  type: string;
  href: string;
}

export interface AnnouncedPage {
  htmlPath: string;
  isListed: boolean;
}

export type InjectHead = (
  response: Response,
  head: readonly HeadLink[],
) => Response;

export interface HeadInjection {
  head: readonly HeadLink[];
  injectHead: InjectHead | undefined;
}

export function headLinksOf(
  { files }: EdgeManifest,
  { htmlPath, isListed }: AnnouncedPage,
): HeadLink[] {
  const twin = markdownTwinOf(htmlPath);

  const served = new Map(
    files.map(({ path, contentType }) => [path, contentType]),
  );

  // Constraint: only a page with a markdown twin the edge serves is announced (a listed path, or the home's /index.md file).
  if (!isListed && !served.has(twin)) {
    return [];
  }

  const linked = [...HEAD_LINKED_FILES].flatMap(([href, rel]) => {
    const contentType = served.get(href);

    return contentType === undefined ? [] : [{ rel, href, type: contentType }];
  });

  return [
    { rel: HeadLinkRelation.Alternate, type: MEDIA_TYPE.markdown, href: twin },
    ...linked,
  ];
}

export function withHead(
  response: Response,
  { head, injectHead }: HeadInjection,
): Response {
  const { headers } = response;

  // Constraint: only a successful html page the origin lets us transform gets tags; anything else stays byte for byte.
  const isInjectable =
    head.length > 0 &&
    response.ok &&
    headerText(headers, HEADER.contentType).startsWith(MEDIA_TYPE.html) &&
    !NO_TRANSFORM.test(headerText(headers, HEADER.cacheControl));

  return isInjectable && injectHead !== undefined
    ? injectHead(response, head)
    : response;
}

export function headHtmlOf(head: readonly HeadLink[]): string {
  return head
    .map(
      ({ rel, type, href }) =>
        `<link rel="${rel}" type="${escapeAttribute(type)}" href="${escapeAttribute(href)}">`,
    )
    .join(NO_TEXT);
}

function escapeAttribute(text: string): string {
  return text.replace(
    ATTRIBUTE_UNSAFE,
    (character) => `&#${String(character.codePointAt(0))};`,
  );
}
