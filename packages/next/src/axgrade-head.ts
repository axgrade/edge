import { createEdgeHandler, isHeadScript } from '@axgrade/edge-core';
import { createElement, type ReactElement } from 'react';
import {
  HEAD_LINK_ELEMENT,
  HEAD_MANIFEST_WAIT_MS,
  HEAD_SCRIPT_ELEMENT,
} from './contract.js';
import { HeadReader } from './head-reader.js';
import { resolveConfig } from './options.js';

export interface AxgradeHeadProps {
  path: string;
  // Constraint: the page's own CSP nonce; only a site whose script-src needs one passes it.
  nonce?: string | undefined;
}

// Order: one reader per server process, so the manifest is downloaded once and kept fresh between renders.
let reader: HeadReader | undefined;

function readerOnce(): HeadReader {
  const config = resolveConfig({});

  reader ??= new HeadReader({
    edge:
      config === undefined
        ? undefined
        : createEdgeHandler({
            ...config,
            manifestWaitMs: HEAD_MANIFEST_WAIT_MS,
          }),
  });

  return reader;
}

export async function AxgradeHead({
  path,
  nonce,
}: AxgradeHeadProps): Promise<ReactElement[]> {
  const head = await readerOnce().tagsFor(path);

  // Constraint: React 19 hoists a <link> rendered anywhere into the document <head>; a deferred <script> stays where it is
  // rendered and runs all the same.
  return head.map((tag) =>
    isHeadScript(tag)
      ? createElement(HEAD_SCRIPT_ELEMENT, {
          key: tag.src,
          src: tag.src,
          defer: true,
          nonce,
        })
      : createElement(HEAD_LINK_ELEMENT, {
          key: tag.href,
          rel: tag.rel,
          type: tag.type,
          href: tag.href,
        }),
  );
}
