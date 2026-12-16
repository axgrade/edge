/* global Deno */
// Serves the customer's edge function file on Deno, the Netlify Edge Functions runtime, with the smallest shim of
// what Netlify adds around it: the Netlify.env global, the function config's routing and the context.
// Test fixture only: started by serve.mjs, never deployed, never published.

// Constraint: Netlify.env reads the site's environment variables and exists before the function module loads.
globalThis.Netlify = { env: { get: (name) => Deno.env.get(name) } };

const { default: edgeFunction, config } =
  await import('./netlify/edge-functions/axgrade.mjs');

// Constraint: the fixed origin the conformance CLI prints.
const ORIGIN = 'http://127.0.0.1:4801';

// Constraint: Netlify's next() continues to the site, which relays redirects; the function asks it to keep the
// visitor's conditional headers (sendConditionalRequest), so they go as sent.
function toSite(request) {
  const { pathname, search } = new URL(request.url);

  return fetch(new Request(`${ORIGIN}${pathname}${search}`, request), {
    redirect: 'manual',
  });
}

Deno.serve(
  {
    hostname: '127.0.0.1',
    port: 8888,
    onListen: () => {
      console.log('listening');
    },
  },
  (request, info) => {
    // Constraint: Netlify runs the function only for the config's methods (its path ['/'] covers every path);
    // any other request goes to the site without it.
    if (!config.method.includes(request.method)) {
      return toSite(request);
    }

    const context = {
      ip: info.remoteAddr.hostname,
      next: () => toSite(request),
      waitUntil: (work) => work.catch(() => undefined),
    };

    // Constraint: the config's onError 'bypass': a function that throws serves the site instead.
    return edgeFunction(request, context).catch(() => toSite(request));
  },
);
