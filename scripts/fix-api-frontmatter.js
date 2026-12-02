#!/usr/bin/env node

/**
 * Repairs the front matter of the generated API pages (docs/api/*.api.mdx).
 *
 * docusaurus-plugin-openapi-docs writes an operation's title and description into a double-quoted
 * YAML string without escaping backslashes, so a description that names a special-use path such as
 * "\All" produces "\A", an unknown YAML escape sequence, and the whole build fails on that page.
 * This doubles the backslashes on those lines, and only on a page whose front matter does not
 * parse as it is, so a page the generator got right is never touched.
 *
 * Runs from update-swagger.js after the pages are generated; run it by hand after
 * `npx docusaurus gen-api-docs all`.
 */

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const API_DIR = path.join(__dirname, '..', 'docs', 'api');
const QUOTED_LINE = /^(title|description|sidebar_label): "(.*)"$/;

function fixFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) {
    return false;
  }
  try {
    yaml.load(match[1]);
    return false;
  } catch (err) {
    // Falls through to the repair below
  }

  const repaired = match[1]
    .split('\n')
    .map((line) => line.replace(QUOTED_LINE, (all, key, value) => `${key}: "${value.replace(/\\/g, '\\\\')}"`))
    .join('\n');
  yaml.load(repaired); // throws if the repair was not enough, naming the problem
  fs.writeFileSync(file, `---\n${repaired}\n---\n${text.slice(match[0].length)}`, 'utf8');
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
  console.log(fixed.length ? `Repaired front matter in ${fixed.join(', ')}` : 'API page front matter is valid');
}

module.exports = { fixApiFrontMatter };
