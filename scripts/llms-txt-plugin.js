/**
 * Docusaurus plugin that writes llms.txt and llms-full.txt into the build output.
 *
 * llms.txt follows the llms.txt convention (https://llmstxt.org/): a title, a one-paragraph
 * summary, then sections of links with a one-line description each. The sections and their
 * order come from the docs sidebar (sidebars.ts), and each line from the page's front matter,
 * so the index follows the site without being edited by hand.
 *
 * llms-full.txt is the Markdown source of every authored page, in the same order, each one
 * headed by its title and URL. The pages generated from the OpenAPI spec (docs/api) are left
 * out of both files: the spec itself is the machine-readable form of that reference.
 *
 * Nothing is fetched and no dependency is added: the docs plugin has already loaded every page,
 * and its source file is read from disk as written.
 */

const fs = require('fs');
const path = require('path');

const DOCS_PLUGIN = 'docusaurus-plugin-content-docs';
const SIDEBAR = 'docsSidebar';
const API_DOC_PREFIX = 'api/';

const SUMMARY =
  'EmailEngine is a self-hosted email API gateway. It keeps IMAP/SMTP, Gmail API and Microsoft Graph ' +
  'accounts connected and exposes them through one REST API, webhooks for mailbox changes, and an MCP ' +
  'endpoint for AI agents. This site documents installing, configuring and operating it.';

// Entry points written for AI agents, listed before the generated sections
const AGENT_RESOURCES = [
  {
    title: 'AI Agent Reference',
    href: '/docs/reference/llm-context',
    description: 'Condensed API overview for coding assistants: endpoints, webhook events, error codes and common patterns',
  },
  {
    title: 'EmailEngine Agent Skill',
    href: 'https://github.com/postalsys/emailengine-skills',
    description: 'Agent Skill for coding agents: SKILL.md plus the reference documents the MCP endpoint serves, see /docs/reference/agent-skill',
  },
  {
    title: 'capabilities.json',
    href: '/capabilities.json',
    description: 'Machine-readable manifest of the endpoints, webhook events, account types, MCP tools and error codes',
  },
  {
    title: 'llms-full.txt',
    href: '/llms-full.txt',
    description: 'The Markdown of every authored page of this site in one file, without the generated API pages',
  },
  {
    title: 'OpenAPI specification',
    href: 'https://go.emailengine.app/swagger.json',
    description: 'The OpenAPI document of the latest EmailEngine release, the source of the generated API reference',
  },
  {
    title: 'Documentation MCP Server',
    href: '/docs/mcp/documentation-server',
    description: 'Public MCP server at https://mcp.emailengine.app that searches this documentation, the API reference and the source code',
  },
];

// trailingSlash is false in docusaurus.config.ts, and the host answers a slash-ending address with
// its 404 page, so an index page's permalink (/docs/installation/) is written without the slash
function absoluteUrl(siteUrl, href) {
  if (/^https?:\/\//.test(href)) {
    return href;
  }
  return siteUrl.replace(/\/$/, '') + (href.length > 1 ? href.replace(/\/+$/, '') : href);
}

// One line of the index. Markdown link text cannot hold an unescaped bracket
function indexLine(siteUrl, title, href, description) {
  const text = String(title).replace(/([[\]])/g, '\\$1');
  const line = `- [${text}](${absoluteUrl(siteUrl, href)})`;
  const summary = String(description || '').replace(/\s+/g, ' ').trim();
  return summary ? `${line}: ${summary}` : line;
}

/**
 * Walks the resolved sidebar into sections: one per category that holds pages directly, named by
 * the labels of the categories above it ("Core Features > Webhooks > Message Events"). Pages at
 * the top level of the sidebar form the "Overview" section.
 */
function orderedSections(sidebarItems, docsById) {
  const sections = [];
  // Depth-first so that each section keeps its place in the sidebar
  const walk = (items, trail) => {
    const own = [];
    for (const item of items) {
      if (item.type === 'category') {
        if (own.length) {
          sections.push({ label: trail.join(' > ') || 'Overview', docs: own.splice(0) });
        }
        if (item.link && item.link.type === 'doc' && docsById.has(item.link.id)) {
          own.push(docsById.get(item.link.id));
        }
        walk(item.items || [], trail.concat(item.label));
      } else if ((item.type === 'doc' || item.type === 'ref') && docsById.has(item.id)) {
        own.push(docsById.get(item.id));
      }
    }
    if (own.length) {
      sections.push({ label: trail.join(' > ') || 'Overview', docs: own });
    }
  };
  walk(sidebarItems, []);

  // A category interrupted by a subcategory yields two runs with one label; merge them
  const merged = [];
  const byLabel = new Map();
  for (const section of sections) {
    if (byLabel.has(section.label)) {
      byLabel.get(section.label).docs.push(...section.docs);
    } else {
      byLabel.set(section.label, section);
      merged.push(section);
    }
  }
  return merged;
}

function sourcePath(siteDir, doc) {
  return path.join(siteDir, doc.source.replace(/^@site\//, ''));
}

// MDX imports of site components (@theme/..., @site/...), wherever the page puts them. Lines
// inside code fences are left alone, since an import there is part of an example
function stripMdxImports(text) {
  let fence = null;
  return text
    .split('\n')
    .filter((line) => {
      const marker = /^\s*(```+|~~~+)/.exec(line);
      if (marker) {
        if (!fence) {
          fence = marker[1][0];
        } else if (marker[1][0] === fence) {
          fence = null;
        }
        return true;
      }
      return fence || !/^import\s.+\sfrom\s+['"]@(?:theme|site)\//.test(line);
    })
    .join('\n');
}

// The Markdown of a page without its front matter, its MDX imports and its leading H1, which
// the header written above it replaces
function pageBody(siteDir, doc) {
  let text = fs.readFileSync(sourcePath(siteDir, doc), 'utf8').replace(/\r\n/g, '\n');
  text = text.replace(/^---\n[\s\S]*?\n---\n/, '');
  text = stripMdxImports(text);
  // Rendered only in the browser (see CLAUDE.md, Price component); nothing stands in for it here
  text = text.replace(/<Price(\s+monthly)?\s*\/>/g, '');
  text = text.trim();
  text = text.replace(/^# .+\n+/, '');
  return text.trim();
}

module.exports = function llmsTxtPlugin(context) {
  const { siteDir, siteConfig } = context;
  let pages = null;

  return {
    name: 'llms-txt',

    async allContentLoaded({ allContent }) {
      const docsContent = allContent[DOCS_PLUGIN] && allContent[DOCS_PLUGIN].default;
      if (!docsContent) {
        throw new Error('llms-txt: the docs plugin content was not found');
      }
      const version = docsContent.loadedVersions[0];
      const docsById = new Map(
        version.docs
          .filter((doc) => !doc.id.startsWith(API_DOC_PREFIX) && !doc.unlisted && !(doc.frontMatter && doc.frontMatter.draft))
          .map((doc) => [doc.id, doc]),
      );
      const sidebar = version.sidebars[SIDEBAR];
      if (!sidebar) {
        throw new Error(`llms-txt: sidebar ${SIDEBAR} was not found`);
      }

      const sections = orderedSections(sidebar, docsById);
      const listed = new Set(sections.flatMap((section) => section.docs.map((doc) => doc.id)));

      // Authored pages that no sidebar reaches (landing pages with their own slug)
      const others = [...docsById.values()].filter((doc) => !listed.has(doc.id)).sort((a, b) => a.permalink.localeCompare(b.permalink));
      if (others.length) {
        sections.push({ label: 'Other pages', docs: others });
      }

      pages = sections;
    },

    async postBuild({ outDir }) {
      if (!pages) {
        throw new Error('llms-txt: no content was loaded');
      }
      const siteUrl = siteConfig.url;

      const index = [
        '# EmailEngine Documentation',
        '',
        `> ${SUMMARY}`,
        '',
        'Every page below is HTML. llms-full.txt holds the Markdown of all of them in one file. The REST endpoints are documented one page per operation under /docs/api, generated from the OpenAPI specification, which is linked below instead of listing each page.',
        '',
        '## AI agent resources',
        '',
        ...AGENT_RESOURCES.map((entry) => indexLine(siteUrl, entry.title, entry.href, entry.description)),
      ];

      for (const section of pages) {
        index.push('', `## ${section.label}`, '');
        for (const doc of section.docs) {
          index.push(indexLine(siteUrl, doc.title, doc.permalink, doc.description));
        }
      }

      index.push(
        '',
        '## Optional',
        '',
        indexLine(siteUrl, 'API endpoint reference', '/docs/api', 'One generated page per REST operation, with parameters, request bodies and responses'),
        '',
      );

      const full = [
        '# EmailEngine Documentation',
        '',
        `> ${SUMMARY}`,
        '',
        `The Markdown source of every authored page of ${siteUrl}, in sidebar order. The generated API reference pages are not included; see ${absoluteUrl(siteUrl, '/docs/api')} or the OpenAPI specification at https://go.emailengine.app/swagger.json.`,
      ];
      for (const section of pages) {
        for (const doc of section.docs) {
          full.push('', '---', '', `# ${doc.title}`, '', `URL: ${absoluteUrl(siteUrl, doc.permalink)}`, '', pageBody(siteDir, doc));
        }
      }
      full.push('');

      fs.writeFileSync(path.join(outDir, 'llms.txt'), index.join('\n'), 'utf8');
      fs.writeFileSync(path.join(outDir, 'llms-full.txt'), full.join('\n'), 'utf8');
    },
  };
};
