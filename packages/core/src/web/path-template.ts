import { PATH_SEPARATOR, PATH_TEMPLATE } from '../contract.js';

const DIGITS = /^\d+$/;

const IDENTIFIER =
  /^(?:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|[\da-f]{16,})$/i;

function segmentTemplate(segment: string): string {
  if (DIGITS.test(segment)) {
    return PATH_TEMPLATE.number;
  }

  return IDENTIFIER.test(segment) ? PATH_TEMPLATE.identifier : segment;
}

export function pathTemplateOf(htmlPath: string): string {
  return htmlPath
    .split(PATH_SEPARATOR)
    .map(segmentTemplate)
    .join(PATH_SEPARATOR)
    .slice(0, PATH_TEMPLATE.maxLength);
}
