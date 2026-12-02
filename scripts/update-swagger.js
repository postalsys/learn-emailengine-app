#!/usr/bin/env node

/**
 * Update swagger.json from EmailEngine production API
 *
 * This script downloads the latest OpenAPI specification from
 * https://go.emailengine.app/swagger.json and saves it to sources/swagger.json
 *
 * It runs automatically before builds via the 'prebuild' npm script.
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const SWAGGER_URL = 'https://go.emailengine.app/swagger.json';
const OUTPUT_PATH = path.join(__dirname, '..', 'sources', 'swagger.json');
const MAX_REDIRECTS = 5;

// Operations we do not document. The Document Store endpoints left the
// published spec in EmailEngine 2.82.0; the filter stays so that a release
// which brings a deprecated tag back does not regenerate pages for it.
const EXCLUDED_TAGS = ['Deprecated endpoints (Document Store)'];

console.log('📥 Downloading swagger.json from EmailEngine...');
console.log(`   Source: ${SWAGGER_URL}`);
console.log(`   Target: ${OUTPUT_PATH}`);

// The short URL redirects to the release asset on GitHub, so follow redirects
function download(url, redirectsLeft, callback) {
  https
    .get(url, (response) => {
      const { statusCode, headers } = response;

      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        response.resume();
        if (redirectsLeft <= 0) {
          console.error('❌ Failed to download swagger.json: too many redirects');
          process.exit(1);
        }
        return download(new URL(headers.location, url).toString(), redirectsLeft - 1, callback);
      }

      if (statusCode !== 200) {
        console.error(`❌ Failed to download swagger.json: HTTP ${statusCode}`);
        process.exit(1);
      }

      callback(response);
    })
    .on('error', (error) => {
      console.error('❌ Network error downloading swagger.json:', error.message);
      process.exit(1);
    });
}

download(SWAGGER_URL, MAX_REDIRECTS, (response) => {
  let data = '';

  response.on('data', (chunk) => {
    data += chunk;
  });

  response.on('end', () => {
    try {
      // Validate JSON
      const json = JSON.parse(data);

      // Drop excluded operations, and any path left without operations
      let excludedCount = 0;
      for (const [pathKey, pathItem] of Object.entries(json.paths || {})) {
        for (const [method, operation] of Object.entries(pathItem)) {
          const operationTags = (operation && operation.tags) || [];
          if (operationTags.some(tag => EXCLUDED_TAGS.includes(tag))) {
            delete pathItem[method];
            excludedCount++;
          }
        }
        if (!Object.keys(pathItem).length) {
          delete json.paths[pathKey];
        }
      }
      if (excludedCount) {
        console.log(`   Excluded ${excludedCount} operation(s) tagged: ${EXCLUDED_TAGS.join(', ')}`);
      }

      // Replace server URL with example domain
      // EmailEngine is self-hosted, so we use an example domain instead of localhost
      if (json.servers && Array.isArray(json.servers)) {
        json.servers = json.servers.map(server => ({
          ...server,
          url: 'https://emailengine.example.com',
          description: 'Your EmailEngine server (replace with your actual server URL)'
        }));
      }

      // The docs may lead a release: when the committed spec carries a newer version than the
      // published one (documentation written for the next release, generated from EmailEngine's
      // master branch), keep it. Once that release is published its spec is at least as new and
      // replaces the committed one again.
      const committed = readCommittedSpec();
      if (committed && compareVersions(committed.info && committed.info.version, json.info && json.info.version) > 0) {
        console.log(`   Keeping the committed spec ${committed.info.version}, newer than the published ${json.info && json.info.version}`);
        regenerateDocs();
        return;
      }

      // Pretty print with 2-space indentation
      const formatted = JSON.stringify(json, null, 2);

      // Ensure sources directory exists
      const sourcesDir = path.dirname(OUTPUT_PATH);
      if (!fs.existsSync(sourcesDir)) {
        fs.mkdirSync(sourcesDir, { recursive: true });
      }

      // Write to file
      fs.writeFileSync(OUTPUT_PATH, formatted, 'utf8');

      console.log('✅ swagger.json updated successfully');
      console.log(`   Version: ${json.info?.version || 'unknown'}`);
      console.log(`   Endpoints: ${Object.keys(json.paths || {}).length}`);

      regenerateDocs();
    } catch (error) {
      console.error('❌ Failed to parse or write swagger.json:', error.message);
      process.exit(1);
    }
  });
});

function regenerateDocs() {
  // Regenerate API docs and sidebar
  console.log('\n🔄 Regenerating API documentation...');
  const { execSync } = require('child_process');

  try {
    // Remove existing API docs to force regeneration
    // (gen-api-docs skips existing files)
    const apiDocsPath = path.join(__dirname, '..', 'docs', 'api');
    if (fs.existsSync(apiDocsPath)) {
      fs.rmSync(apiDocsPath, { recursive: true });
      console.log('   Removed existing docs/api folder');
    }

    // Regenerate API docs from OpenAPI spec
    execSync('npm run docusaurus gen-api-docs all', { stdio: 'inherit' });
    const repaired = require('./fix-api-frontmatter').fixApiFrontMatter();
    if (repaired.length) {
      console.log(`   Repaired front matter in ${repaired.length} page(s): ${repaired.join(', ')}`);
    }
    console.log('✅ API docs regenerated');

    // Regenerate API sidebar structure
    console.log('\n🔄 Regenerating API sidebar...');
    execSync('npm run generate-api-sidebar', { stdio: 'inherit' });
    console.log('✅ API sidebar regenerated');
    console.log('\n⚠️  NOTE: Review and commit the updated sidebars.ts file');
  } catch (error) {
    console.error('⚠️  Warning: Failed to regenerate API docs/sidebar:', error.message);
    console.error('   You may need to run these commands manually:');
    console.error('   - npm run docusaurus gen-api-docs all');
    console.error('   - npm run generate-api-sidebar');
  }
}

// The spec in sources/, or null when there is none or it does not parse
function readCommittedSpec() {
  try {
    return JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8'));
  } catch (err) {
    return null;
  }
}

// Compares two x.y.z versions; a missing or malformed one sorts lowest
function compareVersions(a, b) {
  const parts = v => (/^\d+\.\d+\.\d+$/.test(v || '') ? v.split('.').map(Number) : [-1, -1, -1]);
  const [pa, pb] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) {
      return pa[i] - pb[i];
    }
  }
  return 0;
}
