import { headHtmlOf, type HeadLink } from '@axgrade/edge-core';
import { HEAD_SELECTOR } from './contract.js';

export function injectHead(
  response: Response,
  head: readonly HeadLink[],
): Response {
  const present = new Set<string>();
  let isInjected = false;

  // Order: HTMLRewriter streams in document order, so every <link> of the head is seen before its end tag.
  return new HTMLRewriter()
    .on(HEAD_SELECTOR.link, {
      element: (link) => {
        const href = link.getAttribute(HEAD_SELECTOR.href);

        if (href !== null) {
          present.add(href);
        }
      },
    })
    .on(HEAD_SELECTOR.head, {
      element: (element) => {
        element.onEndTag((end) => {
          // Constraint: no double injection; a second <head>, or a tag the page (or an earlier pass) already has, is skipped.
          const missing = head.filter(({ href }) => !present.has(href));

          if (isInjected || missing.length === 0) {
            return;
          }

          isInjected = true;
          end.before(headHtmlOf(missing), { html: true });
        });
      },
    })
    .transform(response);
}
