import { EMPTY, LINE_FEED } from '../contract.js';
import { captured } from './captured.js';

export interface TextBlock {
  line: string;
  name: string;
  children: readonly TextBlock[];
}

interface IndentedLine {
  indent: number;
  line: string;
}

const CLOSING = /^[}\]]+,?$/;
const LINE_ENDING = /[[{,]$/;
const QUOTED_NAME = /^(["'])(.*?)\1(?::|\s|$)/;
const BARE_NAME = /^(.*?)(?::\s|:$|\s|$)/;
const OPENING = '{';
const COMMENT = '#';

export function parseBlocks(text: string): TextBlock[] {
  // Constraint: every manager writes one entry per line and nests by indentation, so this reads its lockfiles without a YAML dependency.
  const lines = text
    .split(LINE_FEED)
    .map((raw) => ({
      indent: raw.length - raw.trimStart().length,
      line: raw.trim(),
    }))
    .filter(({ line }) => !isNoise(line))
    .map(({ indent, line }) => ({
      indent,
      line: line.replace(LINE_ENDING, EMPTY).trimEnd(),
    }));

  return blocksOf(lines);
}

function isNoise(line: string): boolean {
  return (
    line === EMPTY ||
    line === OPENING ||
    line.startsWith(COMMENT) ||
    CLOSING.test(line)
  );
}

function blocksOf(lines: readonly IndentedLine[]): TextBlock[] {
  const level = lines.reduce(
    (lowest, { indent }) => Math.min(lowest, indent),
    Infinity,
  );

  const starts = lines.flatMap(({ indent }, index) =>
    indent === level ? [index] : [],
  );

  return starts.map((start, index) => {
    const line = lines[start]?.line ?? EMPTY;

    return {
      line,
      name: blockNameOf(line),
      children: blocksOf(lines.slice(start + 1, starts[index + 1])),
    };
  });
}

function blockNameOf(line: string): string {
  return QUOTED_NAME.exec(line)?.[2] ?? captured(BARE_NAME, line) ?? EMPTY;
}

export function textOf(blocks: readonly TextBlock[]): string {
  return JSON.stringify(blocks);
}

export function childrenOf(
  blocks: readonly TextBlock[],
  name: string,
): readonly TextBlock[] {
  return blocks
    .filter((block) => block.name === name)
    .flatMap(({ children }) => children);
}
