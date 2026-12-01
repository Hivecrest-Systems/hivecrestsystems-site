// Search-engine data: the services offered and the areas served, used for the
// structured data (JSON-LD) that tells search engines what the business does.
// Visitors don't see this; the page text only says the business is in Maryland and
// works across the Mid-Atlantic and remotely nationwide.

import { SERVICES } from './services';

export const SITE_URL = 'https://hivecrestsystems.com';

/** Major cities from Virginia Beach to New York, and the states around them. */
const CITIES: [city: string, region: string][] = [
  ['Virginia Beach', 'Virginia'],
  ['Norfolk', 'Virginia'],
  ['Richmond', 'Virginia'],
  ['Arlington', 'Virginia'],
  ['Alexandria', 'Virginia'],
  ['Washington', 'District of Columbia'],
  ['Baltimore', 'Maryland'],
  ['Annapolis', 'Maryland'],
  ['Wilmington', 'Delaware'],
  ['Philadelphia', 'Pennsylvania'],
  ['Trenton', 'New Jersey'],
  ['Newark', 'New Jersey'],
  ['New York', 'New York'],
];
const STATES = ['Maryland', 'Virginia', 'District of Columbia', 'Delaware', 'Pennsylvania', 'New Jersey', 'New York'];

export const AREA_SERVED = [
  ...STATES.map((name) => ({ '@type': 'State', name })),
  ...CITIES.map(([name, region]) => ({ '@type': 'City', name, containedInPlace: { '@type': 'State', name: region } })),
  // Remote work for clients anywhere in the country.
  { '@type': 'Country', name: 'United States' },
];

export const ORGANIZATION_ID = `${SITE_URL}/#organization`;

/** Structured data for the homepage: the organization, the business and the website. */
export function homepageStructuredData() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': ORGANIZATION_ID,
        name: 'Hivecrest Systems',
        legalName: 'Hivecrest Systems LLC',
        description: 'Hivecrest Systems is a Maryland IT and software company.',
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/assets/icon-512.png`,
        email: 'hello@hivecrestsystems.com',
        naics: '541511',
        address: { '@type': 'PostalAddress', addressRegion: 'MD', addressCountry: 'US' },
      },
      {
        '@type': 'ProfessionalService',
        '@id': `${SITE_URL}/#business`,
        name: 'Hivecrest Systems',
        description:
          'Hivecrest Systems designs, builds and supports the websites, software, cloud and automation that businesses and public agencies run on.',
        url: `${SITE_URL}/`,
        image: `${SITE_URL}/assets/og-image.png`,
        email: 'hello@hivecrestsystems.com',
        parentOrganization: { '@id': ORGANIZATION_ID },
        address: { '@type': 'PostalAddress', addressRegion: 'MD', addressCountry: 'US' },
        areaServed: AREA_SERVED,
        knowsAbout: SERVICES.map((s) => s.title),
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Services',
          itemListElement: SERVICES.map((s) => ({
            '@type': 'Offer',
            itemOffered: { '@type': 'Service', name: s.title, description: s.text, areaServed: AREA_SERVED },
          })),
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: 'Hivecrest Systems',
        // Google's suggested backup if it can't use the name above.
        alternateName: 'hivecrestsystems.com',
        publisher: { '@id': ORGANIZATION_ID },
      },
    ],
  };
}

/** Structured data for a main page: what it is, and its place under the homepage. */
export function pageStructuredData(type: string, name: string, path: string, title: string, description: string) {
  const url = `${SITE_URL}${path}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': type, '@id': url, url, name: title, description, isPartOf: { '@id': `${SITE_URL}/#website` }, about: { '@id': ORGANIZATION_ID } },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name, item: url },
        ],
      },
    ],
  };
}
