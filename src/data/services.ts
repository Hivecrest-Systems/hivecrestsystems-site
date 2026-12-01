// The services, grouped under Plan, Build and Support. The homepage rows
// (ServiceRows.astro) and the structured data (seo.ts) both use this list, in this order.

/** Names of the line drawings in ServiceCell.astro. */
export type ServiceIcon = 'cloud' | 'browser' | 'bag' | 'phone' | 'workflow' | 'pulse';

export interface Service {
  icon: ServiceIcon;
  title: string;
  text: string;
  tags: string;
  /** What the service can include, for the services page. */
  includes: string[];
  /** The guide that goes with it, if there is one. */
  guide?: string;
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
        includes: ['Cloud setup on AWS or Azure', 'Moves to Microsoft 365 or Google Workspace', 'Practical technical guidance for your team'],
        guide: 'google-workspace-vs-microsoft-365',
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
        includes: ['New websites and redesigns', 'Web applications', 'Accessibility and search (SEO)'],
        guide: 'small-business-website-cost',
      },
      {
        icon: 'bag',
        title: 'E-commerce & Shopify',
        text: 'Shopify stores, theme customization and custom Shopify apps that make selling simpler.',
        tags: 'Store builds · Custom apps · Integrations',
        includes: ['Shopify store builds', 'Theme customization', 'Custom apps and integrations'],
        guide: 'shopify-store-cost',
      },
      {
        icon: 'phone',
        title: 'Mobile & custom software',
        text: 'iOS and Android apps from one codebase, plus internal tools and dashboards for your team.',
        tags: 'React Native · Internal tools · APIs',
        includes: ['iOS and Android apps from one codebase', 'Internal tools and dashboards', 'APIs that connect your systems'],
        guide: 'app-development-cost',
      },
      {
        icon: 'workflow',
        title: 'AI & automation',
        text: 'Assistants and automated workflows that answer questions, book appointments and follow up for you.',
        tags: 'Chat assistants · Workflows · Integrations',
        includes: ['Assistants that answer questions', 'Appointment booking and follow-up', 'Workflows that connect your tools'],
        guide: 'ai-automation-small-business',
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
        includes: ['Hosting and monitoring', 'Updates and fixes', 'A predictable monthly plan'],
      },
    ],
  },
];

/** The six services, in the page's order. */
export const SERVICES: Service[] = SERVICE_GROUPS.flatMap((group) => group.services);
