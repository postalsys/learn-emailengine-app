#!/usr/bin/env node

/**
 * Repairs the front matter of the generated API pages (docs/api/*.api.mdx).
 *
 * docusaurus-plugin-openapi-docs writes an operation's title and description into a double-quoted
 * YAML string without escaping backslashes, so a description that names a special-use path such as
 * "\All" produces "\A", an unknown YAML escape sequence, and the whole build fails on that page.
 * This doubles the backslashes on those lines, and only on a page whose front matter does not
 * parse as it is.
 *
 * It also shortens the front matter description to plain text of at most MAX_DESCRIPTION
 * characters. The generator copies the whole operation description there, markup included, and
 * Docusaurus prints it as the meta description, where a search result showed literal <br/> tags.
 * The page body carries the full text separately and is not touched.
 *
 * Runs from update-swagger.js after the pages are generated; run it by hand after
 * `npx docusaurus gen-api-docs all`.
 */

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const API_DIR = path.join(__dirname, '..', 'docs', 'api');
const QUOTED_LINE = /^(title|description|sidebar_label): "(.*)"$/;

// What a search result shows before it cuts the text off
const MAX_DESCRIPTION = 160;

/**
 * The opening of an operation description as plain text: whole sentences while they fit, and a
 * first sentence that is too long on its own is cut between words.
 */
function metaDescription(text) {
  const plain = String(text)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`|\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= MAX_DESCRIPTION) {
    return plain;
  }
  let kept = '';
  for (const sentence of plain.match(/.+?[.!?](?=\s|$)|.+$/g) || []) {
    const next = kept ? `${kept} ${sentence.trim()}` : sentence.trim();
    if (next.length > MAX_DESCRIPTION) {
      break;
    }
    kept = next;
  }
  return kept || `${plain.slice(0, MAX_DESCRIPTION - 3).replace(/\s+\S*$/, '').replace(/[,;:.-]+$/, '')}...`;
}

function shortenDescription(frontMatter) {
  const { description } = yaml.load(frontMatter);
  if (!description) {
    return frontMatter;
  }
  return frontMatter
    .split('\n')
    .map((line) => (/^description: /.test(line) ? `description: ${JSON.stringify(metaDescription(description))}` : line))
    .join('\n');
}

function repairQuotes(frontMatter) {
  try {
    yaml.load(frontMatter);
    return frontMatter;
  } catch (err) {
    // Falls through to the repair below
  }
  const repaired = frontMatter
    .split('\n')
    .map((line) => line.replace(QUOTED_LINE, (all, key, value) => `${key}: "${value.replace(/\\/g, '\\\\')}"`))
    .join('\n');
  yaml.load(repaired); // throws if the repair was not enough, naming the problem
  return repaired;
}

function fixFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) {
    return false;
  }
  const fixed = shortenDescription(repairQuotes(match[1]));
  if (fixed === match[1]) {
    return false;
  }
  fs.writeFileSync(file, `---\n${fixed}\n---\n${text.slice(match[0].length)}`, 'utf8');
  return true;
}

function fixApiFrontMatter() {
  if (!fs.existsSync(API_DIR)) {
    return [];
  }
  return fs
    .readdirSync(API_DIR)
    .filter((name) => name.endsWith('.mdx'))
    .filter((name) => fixFile(path.join(API_DIR, name)));
}

if (require.main === module) {
  const fixed = fixApiFrontMatter();
  console.log(fixed.length ? `Fixed the front matter of ${fixed.length} page(s)` : 'API page front matter needs no fix');
}

module.exports = { fixApiFrontMatter };
