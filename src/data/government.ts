// Codes agencies use to find businesses. UEI and CAGE stay off the site until they're assigned.
export const GOV_CODES = [
  { label: 'NAICS', lines: ['541511 Custom computer programming', '541512 Computer systems design', '518210 Computing infrastructure and web hosting'] },
  { label: 'PSC', lines: ['DA01 Application development'] },
];

/** Used by many state and local buyers. Shown on the government page only. */
export const NIGP_CODES = [
  '918-29 Computer software consulting',
  '918-30 Computer network consulting',
  '920-40 Application programming services',
  '920-45 Software maintenance and support',
  '915-83 Web page design, management and maintenance',
  '920-26 E-commerce software development',
  '920-02 Application service provider (web-based, hosted)',
];
