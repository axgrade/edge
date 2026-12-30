const WEB_PROTOCOL = /^https?:$/;

const INVALID_PROXY =
  'The proxy given to updateLockfile is not a valid http or https URL.';

export function proxyAddressOf(proxy: string): string {
  // Constraint: the address may hold a credential, so the error never repeats it.
  if (!URL.canParse(proxy) || !WEB_PROTOCOL.test(new URL(proxy).protocol)) {
    throw new TypeError(INVALID_PROXY);
  }

  return new URL(proxy).href;
}
