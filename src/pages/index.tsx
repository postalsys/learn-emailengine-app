import type {ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';

import styles from './index.module.css';

function HomepageHeader() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero hero--primary', styles.heroBanner)}>
      <div className="container">
        <Heading as="h1" className={clsx('hero__title', styles.heroTitle)}>
          EmailEngine documentation
        </Heading>
        <p className={clsx('hero__subtitle', styles.heroSubtitle)}>{siteConfig.tagline}</p>
        <div className={styles.buttons}>
          <Link
            className="button button--secondary button--lg"
            to="/docs">
            Get Started
          </Link>
          <Link
            className={clsx('button button--outline button--lg', styles.outlineButton)}
            to="/docs/api-reference">
            API Reference
          </Link>
        </div>
      </div>
    </header>
  );
}

function IntroSection() {
  return (
    <section className={styles.intro}>
      <div className="container">
        <div className={styles.introContent}>
          <img
            src="/img/EmailEngine_logo_vert.png"
            alt="EmailEngine Logo"
            className={styles.introLogo}
          />
          <p className={styles.introText}>
            <strong>EmailEngine</strong> is a self-hosted gateway between your application and the
            mailboxes, calendars and contacts of its users. Instead of implementing IMAP, SMTP,
            OAuth2 and each provider's API, you make HTTP requests and receive webhooks.
            EmailEngine keeps the connections open, syncs messages and authenticates with Gmail,
            Microsoft 365 or any IMAP server.
          </p>
        </div>
      </div>
    </section>
  );
}

type UseCaseCategory = {
  title: string;
  items: {label: string; link: string; description: string}[];
};

const useCaseCategories: UseCaseCategory[] = [
  {
    title: 'Get Started',
    items: [
      {label: 'Install EmailEngine', link: '/docs/installation', description: 'Docker, npm, or binary'},
      {label: 'Quick Start Guide', link: '/docs/getting-started/quick-start', description: 'First account and first message'},
      {label: 'Introduction', link: '/docs/getting-started/introduction', description: 'Core concepts'},
    ],
  },
  {
    title: 'Connect Email Accounts',
    items: [
      {label: 'Connect Gmail', link: '/docs/accounts/gmail/gmail-imap', description: 'OAuth2 for Gmail'},
      {label: 'Connect Outlook', link: '/docs/accounts/microsoft-365/outlook-365', description: 'Microsoft 365'},
      {label: 'Connect IMAP', link: '/docs/accounts/imap-smtp', description: 'Any email provider'},
      {label: 'Service Accounts', link: '/docs/accounts/gmail/google-service-accounts', description: 'Domain-wide access'},
    ],
  },
  {
    title: 'Send Emails',
    items: [
      {label: 'Send Emails', link: '/docs/sending/basic-sending', description: 'REST API basics'},
      {label: 'Mail Merge', link: '/docs/sending/mail-merge', description: 'Bulk personalized emails'},
      {label: 'Reply to Emails', link: '/docs/sending/replies-forwards', description: 'Replies, forwards, threading'},
      {label: 'Email Templates', link: '/docs/sending/templates', description: 'Reusable templates'},
    ],
  },
  {
    title: 'Receive Emails',
    items: [
      {label: 'Set Up Webhooks', link: '/docs/webhooks/overview', description: 'Real-time notifications'},
      {label: 'Search Messages', link: '/docs/receiving/searching', description: 'Find emails by criteria'},
      {label: 'Download Attachments', link: '/docs/receiving/attachments', description: 'Retrieve files'},
      {label: 'Handle Bounces', link: '/docs/sending/deliverability/bounces', description: 'Delivery failures'},
    ],
  },
  {
    title: 'Calendars, Contacts and Tasks',
    items: [
      {label: 'Overview', link: '/docs/calendars-contacts', description: 'Microsoft 365, Google and CalDAV/CardDAV'},
      {label: 'Calendars and Events', link: '/docs/calendars-contacts/calendars-and-events', description: 'Events, invitations, free/busy'},
      {label: 'Contacts', link: '/docs/calendars-contacts/contacts', description: 'Address books and vCard'},
      {label: 'Tasks', link: '/docs/calendars-contacts/tasks', description: 'To Do, Google Tasks, CalDAV'},
    ],
  },
  {
    title: 'Connect AI Agents',
    items: [
      {label: 'MCP Overview', link: '/docs/mcp', description: 'Mailbox tools for AI assistants'},
      {label: 'Connect an Agent', link: '/docs/mcp/connect-clients', description: 'Claude Code, Cursor and other clients'},
      {label: 'Access Control', link: '/docs/mcp/access-control', description: 'Tokens and permissions'},
      {label: 'Tools Reference', link: '/docs/mcp/tools', description: 'What an agent can call'},
    ],
  },
  {
    title: 'Deploy to Production',
    items: [
      {label: 'Docker', link: '/docs/installation/docker', description: 'Container deployment'},
      {label: 'SystemD Service', link: '/docs/deployment/systemd', description: 'Linux service'},
      {label: 'Security', link: '/docs/deployment/security', description: 'Hardening an instance'},
      {label: 'Performance', link: '/docs/advanced/performance-tuning', description: 'Workers and connections'},
    ],
  },
  {
    title: 'Build Integrations',
    items: [
      {label: 'PHP SDK', link: '/docs/integrations/php', description: 'Official PHP library'},
      {label: 'CRM Integration', link: '/docs/integrations/crm', description: 'Connect your CRM'},
      {label: 'AI Processing', link: '/docs/receiving/ai-processing', description: 'Summaries and checks on new mail'},
      {label: 'Low-Code', link: '/docs/integrations/low-code', description: 'n8n, Make, Zapier'},
    ],
  },
  {
    title: 'Plans and Licensing',
    items: [
      {label: 'Compare Plans', link: '/docs/licensing#plans', description: 'Developer plan, Starter, Business'},
      {label: 'Free Trial', link: '/docs/licensing#free-trial', description: '14 days, no limits'},
      {label: 'Developer Plan', link: '/docs/licensing#developer-plan', description: 'Free, for development and testing'},
      {label: 'Activate a License', link: '/docs/licensing#activate-a-license', description: 'Dashboard, environment or API'},
    ],
  },
];

function UseCaseSection() {
  return (
    <section className={styles.useCases}>
      <div className="container">
        <Heading as="h2" className={styles.useCasesTitle}>
          What Would You Like to Do?
        </Heading>
        <div className={styles.useCasesGrid}>
          {useCaseCategories.map((category) => (
            <div key={category.title} className={styles.useCaseCategory}>
              <Heading as="h3" className={styles.categoryTitle}>
                {category.title}
              </Heading>
              <ul className={styles.useCaseList}>
                {category.items.map((item) => (
                  <li key={item.link} className={styles.useCaseItem}>
                    <Link to={item.link} className={styles.useCaseLink}>
                      <span className={styles.useCaseLabel}>{item.label}</span>
                      <span className={styles.useCaseDesc}>{item.description}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Home(): ReactNode {
  return (
    <Layout
      title="Documentation"
      description="Install and configure EmailEngine, connect Gmail, Microsoft 365 and IMAP accounts, and look up every endpoint, webhook, setting and MCP tool.">
      <HomepageHeader />
      <main>
        <IntroSection />
        <UseCaseSection />
      </main>
    </Layout>
  );
}
