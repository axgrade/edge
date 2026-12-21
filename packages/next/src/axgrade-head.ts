import { createEdgeHandler } from '@axgrade/edge-core';
import { createElement, type ReactElement } from 'react';
import { HEAD_LINK_ELEMENT } from './contract.js';
import { HeadReader } from './head-reader.js';
import { resolveConfig } from './options.js';

export interface AxgradeHeadProps {
  path: string;
}

// Order: one reader per server process, so the manifest is downloaded once and kept fresh between renders.
let reader: HeadReader | undefined;

function readerOnce(): HeadReader {
  const config = resolveConfig({});

  reader ??= new HeadReader({
    edge: config === undefined ? undefined : createEdgeHandler(config),
  });

  return reader;
}

export async function AxgradeHead({
  path,
}: AxgradeHeadProps): Promise<ReactElement[]> {
  const head = await readerOnce().linksFor(path);

  // Constraint: React 19 hoists a <link> rendered anywhere into the document <head>.
  return head.map(({ rel, type, href }) =>
    createElement(HEAD_LINK_ELEMENT, { key: href, rel, type, href }),
  );
}
