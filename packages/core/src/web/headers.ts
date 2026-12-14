export function headerText(headers: Headers, name: string): string {
  return headers.get(name) ?? '';
}
