// The store's identity, from the environment, so a deployment can carry a real brand. Every value has a safe default.
const env = (name: string): string | undefined => {
  const value = process.env[name]?.trim() ?? '';

  return value === '' ? undefined : value;
};

const DEFAULT_NAME = 'Northwind Outfitters';
const DEFAULT_URL = 'http://localhost:3000';

export interface PostalAddress {
  street: string;
  locality: string;
  region: string;
  postalCode: string;
  country: string;
}

export interface Site {
  name: string;
  description: string;
  url: string;
  email: string;
  logo: string;
  sameAs: string[];
  address: PostalAddress;
  // A store with its own brand is a real store; the default one says it is fictional.
  isFictional: boolean;
  // The agent files exist only while the edge serves them: without an edge key the middleware passes every request through.
  hasAgentFiles: boolean;
}

const url = (env('NEXT_PUBLIC_SITE_URL') ?? DEFAULT_URL).replace(/\/+$/, '');

export const site: Site = {
  name: env('STORE_NAME') ?? DEFAULT_NAME,
  description:
    env('STORE_DESCRIPTION') ??
    'Outdoor gear for day hikes and long trails: backpacks, apparel and shelter, tested on the trail and shipped free in the US on orders over $100.',
  url,
  email: env('STORE_EMAIL') ?? 'support@example.com',
  logo: env('STORE_LOGO_URL') ?? `${url}/logo.svg`,
  sameAs: (env('STORE_SAME_AS') ?? '')
    .split(',')
    .map((link) => link.trim())
    .filter((link) => link.startsWith('https://')),
  address: {
    street: env('STORE_STREET') ?? '100 Trailhead Road',
    locality: env('STORE_CITY') ?? 'Portland',
    region: env('STORE_REGION') ?? 'OR',
    postalCode: env('STORE_POSTAL_CODE') ?? '97201',
    country: env('STORE_COUNTRY') ?? 'US',
  },
  isFictional: env('STORE_NAME') === undefined,
  hasAgentFiles: env('AXGRADE_EDGE_KEY') !== undefined,
};

export function pageTitle(title: string): string {
  return `${title} · ${site.name}`;
}

// The Organization behind the store, linked by @id from the JSON-LD of every page that carries it.
export const organization = {
  '@type': 'Organization',
  '@id': `${site.url}/#organization`,
  name: site.name,
  description: site.description,
  url: site.url,
  logo: site.logo,
  email: site.email,
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    email: site.email,
  },
  address: {
    '@type': 'PostalAddress',
    streetAddress: site.address.street,
    addressLocality: site.address.locality,
    addressRegion: site.address.region,
    postalCode: site.address.postalCode,
    addressCountry: site.address.country,
  },
  ...(site.sameAs.length > 0 && { sameAs: site.sameAs }),
};

// `<` is escaped so no value can close the script element.
export function jsonLd(graph: object[]): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  }).replace(/</g, '\\u003c');
}

// Homepage JSON-LD: the Organization and the WebSite.
export function structuredData(): string {
  const website = {
    '@type': 'WebSite',
    '@id': `${site.url}/#website`,
    name: site.name,
    url: site.url,
    publisher: { '@id': organization['@id'] },
  };

  return jsonLd([organization, website]);
}
