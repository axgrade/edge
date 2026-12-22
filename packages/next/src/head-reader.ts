import { type EdgeHandler, type HeadTag } from '@axgrade/edge-core';
import {
  CONTENT_TYPE_HEADER,
  HEAD_SITE,
  ROUTE_CONTENT_TYPE,
} from './contract.js';

export interface HeadReaderDeps {
  edge: EdgeHandler | undefined;
}

export class HeadReader {
  constructor(private readonly deps: HeadReaderDeps) {}

  async tagsFor(path: string): Promise<readonly HeadTag[]> {
    const { edge } = this.deps;

    if (edge === undefined) {
      return [];
    }

    const heads: (readonly HeadTag[])[] = [];

    // Constraint: the pathname setter keeps the host fixed, so a path such as //other never leaves the site.
    const url = new URL(HEAD_SITE);

    url.pathname = path;

    // Order: the core decides as for a person's html request; its answer is discarded, only the head tags are kept.
    await edge.handle(new Request(url), {
      next: () =>
        Promise.resolve(
          new Response(null, {
            headers: { [CONTENT_TYPE_HEADER]: ROUTE_CONTENT_TYPE },
          }),
        ),
      injectHead: (response, head) => {
        heads.push(head);

        return response;
      },
    });

    return heads[0] ?? [];
  }
}
