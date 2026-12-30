export function captured(pattern: RegExp, text: string): string | undefined {
  return pattern.exec(text)?.[1];
}
