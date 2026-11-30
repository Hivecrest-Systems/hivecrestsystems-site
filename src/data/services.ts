// The services, grouped under Plan, Build and Support. The homepage rows
// (ServiceRows.astro) and the structured data (seo.ts) both use this list, in this order.

/** Names of the line drawings in ServiceCell.astro. */
export type ServiceIcon = 'cloud' | 'browser' | 'bag' | 'phone' | 'workflow' | 'pulse';

export interface Service {
  icon: ServiceIcon;
  title: string;
  text: string;
  tags: string;
}

export interface ServiceGroup {
  id: 'plan' | 'build' | 'support';
  word: string;
  summary: string;
  services: Service[];
}

export const SERVICE_GROUPS: ServiceGroup[] = [
  {
    id: 'plan',
    word: 'Plan',
    summary: 'Practical guidance on cloud and IT.',
    services: [
      {
        icon: 'cloud',
        title: 'Cloud & IT consulting',
        text: 'Cloud setup, migrations and practical technical guidance for growing teams.',
        tags: 'AWS · Azure · Microsoft 365 · Google Workspace',
      },
    ],
  },
  {
    id: 'build',
    word: 'Build',
    summary: 'Websites, stores, apps and automation.',
    services: [
      {
        icon: 'browser',
        title: 'Websites & web apps',
        text: 'Fast, accessible websites and web applications that are easy to find and easy to update.',
        tags: 'Redesigns · Accessibility · SEO',
      },
      {
        icon: 'bag',
        title: 'E-commerce & Shopify',
        text: 'Shopify stores, theme customization and custom Shopify apps that make selling simpler.',
        tags: 'Store builds · Custom apps · Integrations',
      },
      {
        icon: 'phone',
        title: 'Mobile & custom software',
        text: 'iOS and Android apps from one codebase, plus internal tools and dashboards for your team.',
        tags: 'React Native · Internal tools · APIs',
      },
      {
        icon: 'workflow',
        title: 'AI & automation',
        text: 'Assistants and automated workflows that answer questions, book appointments and follow up for you.',
        tags: 'Chat assistants · Workflows · Integrations',
      },
    ],
  },
  {
    id: 'support',
    word: 'Support',
    summary: 'Care that continues after launch.',
    services: [
      {
        icon: 'pulse',
        title: 'Care & support plans',
        text: 'Hosting, updates, monitoring and fixes on a predictable monthly plan.',
        tags: 'Hosting · Monitoring · Maintenance',
      },
    ],
  },
];

/** The six services, in the page's order. */
export const SERVICES: Service[] = SERVICE_GROUPS.flatMap((group) => group.services);
