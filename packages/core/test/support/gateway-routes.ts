export const REPRESENTATIONS_PATH = '/v1/edge/representations/';

export function routeOf(path: string): string {
  // Order: a representation route ends with its path hash; the fake answers it by its prefix.
  return path.startsWith(REPRESENTATIONS_PATH) ? REPRESENTATIONS_PATH : path;
}
