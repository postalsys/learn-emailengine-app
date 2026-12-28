import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import swagger from './sources/swagger.json';

const imagesPlugin = require('./scripts/images-plugin.js');

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const config: Config = {
  // Appended to every page title, so it is short: the page's own name has to fit in a search result
  title: 'EmailEngine Docs',
  tagline: 'Self-hosted API for the email, calendars and contacts in Gmail, Microsoft 365 and IMAP accounts',
  favicon: 'img/favicon.ico',

  // Plausible Analytics, loaded from a.emailengine.app rather than direct.
  //
  // EasyPrivacy, which uBlock Origin and AdGuard both enable by default, carries
  // ://plausible.*/js/script. and ://plausible.*/api/event|. Both match on the
  // hostname prefix, so the direct plausible.emailengine.dev URLs load for nobody
  // running a blocker. a.emailengine.app proxies them first-party (its Caddy vhost
  // on srv-04 maps /pv.js and /e to Plausible), the same as the emailengine.app
  // pages use. emailengine.app itself is on GitHub Pages and has no /a/ routes
  // any more: pointing here at emailengine.app/a/ silently stops the analytics.
  //
  // This site is a subdomain of emailengine.app, so a blocker treats those
  // requests as first-party: uBlock, AdGuard and EasyList all define third-party
  // by registrable domain (eTLD+1), not by hostname. No $third-party rule applies.
  //
  // data-api must be absolute. A relative path would resolve against
  // learn.emailengine.app, which has no such route.
  scripts: [
    {
      src: 'https://a.emailengine.app/pv.js',
      defer: true,
      // use aggregated domain
      'data-domain': 'emailengine.app',
      'data-api': 'https://a.emailengine.app/e',
    },
    // The docs assistant (the "Ask AI" button). Served by the emailengine-docs-chat service,
    // which renders inside its own shadow root, so no styles leak in either direction.
    {
      src: 'https://chat.emailengine.app/widget.js',
      defer: true,
    },
  ],

  // Site verification and SEO meta tags
  headTags: [
    // trailingSlash is false, so every page is a flat .html file and a slash-ending URL
    // (/docs/mcp/tools/) is served by GitHub Pages as the 404 page. GitHub Pages cannot
    // redirect, so this sends a browser on to the canonical address before the app boots,
    // keeping the query and the #anchor. Clients that run no JavaScript still see the 404.
    {
      tagName: 'script',
      attributes: {},
      innerHTML:
        "(function(){var p=location.pathname;if(p.length>1&&p.charAt(p.length-1)==='/'){location.replace(p.replace(/\\/+$/,'')+location.search+location.hash);}})();",
    },
    {
      tagName: 'meta',
      attributes: {
        name: 'algolia-site-verification',
        content: '0846214CC3D8705B',
      },
    },
    {
      tagName: 'meta',
      attributes: {
        property: 'og:type',
        content: 'website',
      },
    },
    {
      tagName: 'meta',
      attributes: {
        property: 'og:site_name',
        content: 'EmailEngine Documentation',
      },
    },
    {
      tagName: 'meta',
      attributes: {
        name: 'twitter:card',
        content: 'summary_large_image',
      },
    },
    {
      tagName: 'meta',
      attributes: {
        name: 'twitter:site',
        content: '@emailengine',
      },
    },
  ],

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
    // The Git reader v4 defaults to looks files up by absolute path, while the sitemap plugin asks
    // with a relative one, so with it no page gets a lastmod (Docusaurus 3.10.2)
    experimental_vcs: 'default-v1',
  },

  // Set the production url of your site here
  url: 'https://learn.emailengine.app',
  // Set the /<baseUrl>/ pathname under which your site is served
  baseUrl: '/',

  // GitHub pages deployment config.
  organizationName: 'postalsys',
  projectName: 'learn-emailengine-app',
  trailingSlash: false,
  deploymentBranch: 'gh-pages',

  onBrokenLinks: 'warn',

  markdown: {
    mermaid: true,
    // The v4 future flags switch the MDX 1 compatibility options off. Explicit heading IDs
    // ({#anchor}) are used across the docs, so that one stays on.
    mdx1Compat: {
      headingIds: true,
    },
    hooks: {
      onBrokenMarkdownLinks: 'warn',
      onBrokenMarkdownImages: 'warn',
    },
  },

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          // Remove edit URL for now
          editUrl: undefined,
          docItemComponent: "@theme/ApiItem", // Derived from docusaurus-theme-openapi-docs
          // Sizes 2x screenshots correctly and links every image to its full-size file
          remarkPlugins: [imagesPlugin],
        },
        // The blog is https://blog.emailengine.app/
        blog: false,
        sitemap: {
          // From git, so the deploy workflow checks out the full history
          lastmod: 'date',
          changefreq: null,
          priority: null,
          ignorePatterns: ['/search'],
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    // Writes a Markdown copy of every page (<page>.md), build/llms.txt and build/llms-full.txt
    './scripts/llms-txt-plugin.js',
    [
      'docusaurus-plugin-openapi-docs',
      {
        id: "api",
        docsPluginId: "classic",
        config: {
          emailengine: {
            specPath: "sources/swagger.json",
            outputDir: "docs/api",
            sidebarOptions: {
              groupPathsBy: "tag",
              sidebarCollapsed: true,
              sidebarCollapsible: true,
            },
            hideSendButton: true, // Disable "Send API Request" button
            version: swagger.info.version,
            label: `v${swagger.info.version}`,
            baseUrl: "/docs/api",
            versions: {},
          } satisfies any,
        } satisfies any,
      },
    ],
    [
      '@docusaurus/plugin-client-redirects',
      {
        redirects: [
          {
            from: '/docs/receiving/webhooks',
            to: '/docs/webhooks/overview',
          },
          {
            from: '/docs/advanced/delivery-testing',
            to: '/docs/sending/deliverability/inbox-placement-testing',
          },
          {
            from: '/docs/sending/smtp-gateway',
            to: '/docs/sending/smtp-interface',
          },
          {
            from: '/docs/integrations/gmail-over-imap',
            to: '/docs/accounts/gmail/gmail-imap',
          },
          {
            from: '/docs/integrations/gmail-api',
            to: '/docs/accounts/gmail/gmail-api',
          },
          {
            from: '/docs/integrations/outlook-and-ms-365',
            to: '/docs/accounts/microsoft-365/outlook-365',
          },
          {
            from: '/docs/integrations/google-service-accounts',
            to: '/docs/accounts/gmail/google-service-accounts',
          },
          {
            from: '/docs/integrations/shared-mailboxes-in-ms-365',
            to: '/docs/accounts/microsoft-365/shared-mailboxes',
          },
          {
            from: '/docs/llm-context',
            to: '/docs/reference/llm-context',
          },
          {
            from: '/docs/accounts/gmail-imap',
            to: '/docs/accounts/gmail/gmail-imap',
          },
          {
            from: '/docs/accounts/gmail-api',
            to: '/docs/accounts/gmail/gmail-api',
          },
          {
            from: '/docs/accounts/gmail-api-scopes',
            to: '/docs/accounts/gmail/gmail-api-scopes',
          },
          {
            from: '/docs/accounts/gmail-pubsub',
            to: '/docs/accounts/gmail/gmail-pubsub',
          },
          {
            from: '/docs/accounts/google-service-accounts',
            to: '/docs/accounts/gmail/google-service-accounts',
          },
          {
            from: '/docs/accounts/outlook-365',
            to: '/docs/accounts/microsoft-365/outlook-365',
          },
          {
            from: '/docs/accounts/outlook-client-credentials',
            to: '/docs/accounts/microsoft-365/outlook-client-credentials',
          },
          {
            from: '/docs/accounts/shared-mailboxes',
            to: '/docs/accounts/microsoft-365/shared-mailboxes',
          },
          {
            from: '/docs/configuration/feature-flags',
            to: '/docs/configuration/environment-variables',
          },
          {
            from: '/docs/configuration/oauth2-configuration',
            to: '/docs/accounts/oauth2-setup',
          },
          {
            from: '/docs/reference/configuration-options',
            to: '/docs/configuration/settings',
          },
          {
            from: '/docs/reference/error-codes',
            to: '/docs/api-reference/error-codes',
          },
          {
            from: '/docs/integrations/ai-chatgpt',
            to: '/docs/receiving/ai-processing',
          },
          {
            from: '/docs/accounts/proxying-connections',
            to: '/docs/receiving/imap-proxy-server',
          },
          {
            from: ['/docs/advanced/pre-processing', '/docs/webhooks/pre-processing'],
            to: '/docs/webhooks/webhook-routing#moving-from-scripts-to-the-event-filter',
          },
          {
            from: '/docs/advanced/bounces',
            to: '/docs/sending/deliverability/bounces',
          },
          {
            from: '/docs/advanced/inbox-placement-testing',
            to: '/docs/sending/deliverability/inbox-placement-testing',
          },
          {
            from: '/docs/advanced/email-authentication-testing',
            to: '/docs/sending/deliverability/email-authentication-testing',
          },
          {
            from: '/docs/advanced/virtual-lists',
            to: '/docs/sending/deliverability/suppression-lists',
          },
          {
            from: '/docs/advanced/blocklists',
            to: '/docs/sending/deliverability/suppression-lists',
          },
          {
            from: '/docs/advanced/encryption',
            to: '/docs/deployment/encryption',
          },
          {
            from: '/docs/advanced/local-addresses',
            to: '/docs/configuration/local-addresses',
          },
          {
            from: '/docs/advanced/translations',
            to: '/docs/configuration/translations',
          },
          {
            from: '/docs/advanced/ids-explained',
            to: '/docs/receiving/ids-explained',
          },
          {
            from: '/docs/sending/threading/overview',
            to: '/docs/sending/threading',
          },
        ],
      },
    ],
  ],

  themes: [
    "docusaurus-theme-openapi-docs",
    "@docusaurus/theme-mermaid",
  ],

  themeConfig: {
    // Code samples of the API reference, in the order of their tabs. The first one is shown by
    // default, and it is the one the rest of the docs uses
    languageTabs: [
      {highlight: 'bash', language: 'curl', logoClass: 'curl'},
      {highlight: 'javascript', language: 'nodejs', logoClass: 'nodejs'},
      {highlight: 'python', language: 'python', logoClass: 'python'},
      {highlight: 'php', language: 'php', logoClass: 'php'},
      {highlight: 'java', language: 'java', logoClass: 'java', variant: 'unirest'},
      {highlight: 'csharp', language: 'csharp', logoClass: 'csharp'},
      {highlight: 'go', language: 'go', logoClass: 'go'},
      {highlight: 'ruby', language: 'ruby', logoClass: 'ruby'},
      {highlight: 'powershell', language: 'powershell', logoClass: 'powershell'},
    ],
    // Social card for sharing, 1200x630. Rendered by scripts/social-card/capture.js
    image: 'img/social-card.png',
    colorMode: {
      defaultMode: 'light',
      disableSwitch: true,
      respectPrefersColorScheme: false,
    },
    navbar: {
      title: 'EmailEngine',
      logo: {
        alt: 'EmailEngine Logo',
        src: 'img/logo.png',
        href: 'https://emailengine.app',
        target: '_self',
      },
      items: [
        {
          type: 'dropdown',
          label: 'Documentation',
          position: 'left',
          items: [
            {type: 'doc', docId: 'getting-started/introduction', label: 'Getting Started'},
            {type: 'doc', docId: 'accounts/index', label: 'Email Accounts'},
            {type: 'doc', docId: 'sending/index', label: 'Sending Emails'},
            {type: 'doc', docId: 'receiving/index', label: 'Receiving Emails'},
            {type: 'doc', docId: 'webhooks/overview', label: 'Webhooks'},
            {type: 'doc', docId: 'mcp/index', label: 'MCP for AI Agents'},
            {type: 'doc', docId: 'configuration/index', label: 'Configuration'},
            {type: 'doc', docId: 'deployment/index', label: 'Deployment'},
            {type: 'doc', docId: 'reference/webhook-events', label: 'Reference'},
          ],
        },
        {
          type: 'docSidebar',
          sidebarId: 'apiSidebar',
          position: 'left',
          label: 'API Reference',
        },
        {
          href: 'https://github.com/postalsys/emailengine',
          label: 'GitHub',
          position: 'right',
        },
        {
          href: 'https://emailengine.app/pricing',
          label: 'Pricing',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Documentation',
          items: [
            {
              label: 'Getting Started',
              to: '/docs/getting-started/introduction',
            },
            {
              label: 'Installation',
              to: '/docs/installation',
            },
            {
              label: 'API Reference',
              to: '/docs/api-reference',
            },
          ],
        },
        {
          title: 'Community',
          items: [
            {
              label: 'Support',
              to: '/docs/support',
            },
            {
              label: 'GitHub',
              href: 'https://github.com/postalsys/emailengine',
            },
          ],
        },
        {
          title: 'More',
          items: [
            {
              label: 'EmailEngine Website',
              href: 'https://emailengine.app',
            },
            {
              label: 'Pricing',
              href: 'https://emailengine.app/pricing',
            },
            {
              label: 'Get a License',
              href: 'https://postalsys.com/plans',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Postal Systems OÜ. Built with Docusaurus.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: [
        'bash',
        'json',
        'javascript',
        'typescript',
        'yaml',
        'toml',
        'ini',
        'nginx',
        'docker',
        'powershell',
        'python',
        'php',
        'diff',
      ],
    },
    algolia: {
      appId: 'HL9UU5VXN0',
      apiKey: 'c142e0ee535a50968d526dff722ed6d5',
      indexName: 'EmailEngine Documentation',
      contextualSearch: true,
      searchPagePath: 'search',
      insights: false,
      // askAi disabled due to marked v16 bug in @docsearch/react@4.4.0
      // askAi: 'TurOtO4ccG7p',
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
