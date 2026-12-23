// The whole integration: the package's default export is the Worker. The route in wrangler.toml puts it in front of
// the site, and the AXGRADE_EDGE_KEY secret turns it on; without the key every request goes to the site unchanged.
export { default } from '@axgrade/edge-cloudflare';
