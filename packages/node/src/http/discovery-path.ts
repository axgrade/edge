import { DISCOVERY_PATH } from '../contract.js';

export function isDiscoveryPath(pathname: string): boolean {
  return (
    DISCOVERY_PATH.exact.some((path) => path === pathname) ||
    pathname.startsWith(DISCOVERY_PATH.prefix)
  );
}
