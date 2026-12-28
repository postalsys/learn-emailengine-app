/**
 * Writes the Markdown form of one REST operation, from the OpenAPI spec.
 *
 * Used by llms-txt-plugin.js for the .md copy of every generated API page. The HTML pages come
 * from the same spec through docusaurus-plugin-openapi-docs, so the two cannot disagree.
 */

const SERVER = 'https://emailengine.example.com';
// Nested fields below this are left to the OpenAPI document
const MAX_DEPTH = 5;

const oneLine = (text) => String(text || '').replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
const paragraphs = (text) => String(text || '').replace(/(<br\s*\/?>\s*)+/gi, '\n\n').trim();
const cell = (text) => oneLine(text).replace(/\|/g, '\\|');

// A description followed by the limits of the value, as sentences
function describe(description, notes) {
  const text = oneLine(description);
  return [text && notes && !/[.!?:]$/.test(text) ? `${text}.` : text, notes].filter(Boolean).join(' ');
}

function resolve(spec, schema) {
  let current = schema;
  while (current && current.$ref) {
    current = current.$ref.replace(/^#\//, '').split('/').reduce((node, key) => node && node[key], spec);
  }
  return current || {};
}

function typeName(spec, schema) {
  if (schema.anyOf) {
    return [...new Set(schema.anyOf.map((option) => typeName(spec, resolve(spec, option))))].join(' or ');
  }
  if (schema.type === 'array') {
    return `array of ${typeName(spec, resolve(spec, schema.items || {}))}`;
  }
  const name = schema.type || 'any';
  return schema.format && schema.format !== name ? `${name} (${schema.format})` : name;
}

// The limits of a value, in the words of the HTML reference
function limits(schema) {
  const values = (schema.enum || (schema.items && schema.items.enum) || []).filter((value) => value !== null);
  const notes = [];
  if (values.length) {
    notes.push(`One of: ${values.map((value) => `\`${value}\``).join(', ')}.`);
  }
  if (schema.default !== undefined) {
    notes.push(`Default: \`${JSON.stringify(schema.default)}\`.`);
  }
  if (schema.minimum !== undefined) {
    notes.push(`Minimum: ${schema.minimum}.`);
  }
  if (schema.maximum !== undefined) {
    notes.push(`Maximum: ${schema.maximum}.`);
  }
  if (schema.maxLength !== undefined) {
    notes.push(`At most ${schema.maxLength} characters.`);
  }
  return notes.join(' ');
}

// Every field below a schema as a flat list, named by its path: to[].address
function fields(spec, schema, prefix = '', depth = 0, seen = []) {
  const node = resolve(spec, schema);
  if (depth > MAX_DEPTH || seen.includes(node)) {
    return [];
  }
  const within = [...seen, node];
  if (node.type === 'array') {
    return fields(spec, node.items || {}, `${prefix}[]`, depth, within);
  }
  const rows = [];
  for (const option of node.anyOf || []) {
    rows.push(...fields(spec, option, prefix, depth, within));
  }
  const required = node.required || [];
  for (const [name, child] of Object.entries(node.properties || {})) {
    const value = resolve(spec, child);
    const path = prefix ? `${prefix}.${name}` : name;
    rows.push({ path, value, required: required.includes(name) });
    rows.push(...fields(spec, value, path, depth + 1, within));
  }
  const known = new Set();
  return rows.filter((row) => !known.has(row.path) && known.add(row.path));
}

function fieldTable(spec, schema, { withRequired }) {
  const rows = fields(spec, schema);
  if (!rows.length) {
    return [];
  }
  return [
    withRequired ? '| Field | Type | Required | Description |' : '| Field | Type | Description |',
    withRequired ? '| --- | --- | --- | --- |' : '| --- | --- | --- |',
    ...rows.map(({ path, value, required }) => {
      const description = cell(`${value.deprecated ? 'Deprecated. ' : ''}${describe(value.description, limits(value))}`);
      const type = cell(typeName(spec, value));
      return withRequired ? `| \`${path}\` | ${type} | ${required ? 'Yes' : 'No'} | ${description} |` : `| \`${path}\` | ${type} | ${description} |`;
    }),
  ];
}

function example(spec, schema, depth = 0) {
  const node = resolve(spec, schema);
  if (node.example !== undefined) {
    return node.example;
  }
  if (node.default !== undefined) {
    return node.default;
  }
  if (node.enum) {
    return node.enum.find((value) => value !== null);
  }
  if (node.anyOf) {
    return example(spec, node.anyOf[0], depth);
  }
  if (depth > MAX_DEPTH) {
    return undefined;
  }
  switch (node.type) {
    case 'array': {
      const item = example(spec, node.items || {}, depth + 1);
      return item === undefined ? [] : [item];
    }
    case 'boolean':
      return true;
    case 'integer':
    case 'number':
      return node.minimum || 1;
    case 'string':
      return 'string';
    default: {
      const names = Object.keys(node.properties || {});
      // Without required fields a full sample would set everything at once, so show the first three
      const chosen = (node.required || []).length ? node.required : names.slice(0, 3);
      return Object.fromEntries(chosen.map((name) => [name, example(spec, node.properties[name], depth + 1)]).filter(([, value]) => value !== undefined));
    }
  }
}

function curlSample(spec, operation, method, path) {
  const written = (operation['x-codeSamples'] || []).find((sample) => sample.lang === 'bash');
  if (written) {
    return written.source;
  }
  const parameters = operation.parameters || [];
  const valueOf = (parameter) => parameter.example ?? example(spec, parameter.schema || {});
  let url = path.replace(/\{([^}]+)\}/g, (all, name) => {
    const parameter = parameters.find((entry) => entry.in === 'path' && entry.name === name);
    return parameter ? encodeURIComponent(valueOf(parameter)) : all;
  });
  const query = parameters.filter((entry) => entry.in === 'query' && entry.required);
  if (query.length) {
    url += `?${query.map((entry) => `${encodeURIComponent(entry.name)}=${encodeURIComponent(valueOf(entry))}`).join('&')}`;
  }
  const lines = [`curl -X ${method.toUpperCase()} "${SERVER}${url}"`, '  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"'];
  const body = operation.requestBody && operation.requestBody.content && operation.requestBody.content['application/json'];
  if (body) {
    const sample = body.example ?? example(spec, body.schema || {});
    lines.push('  -H "Content-Type: application/json"');
    // A single quote ends the shell string, so it is closed, escaped and opened again
    lines.push(`  -d '${JSON.stringify(sample, null, 2).replace(/'/g, `'\\''`).split('\n').join('\n  ')}'`);
  }
  return lines.join(' \\\n');
}

/**
 * @param {Object} spec - the OpenAPI document
 * @param {string} method
 * @param {string} path - the path template of the operation
 * @returns {string} Markdown, without the title
 */
function operationMarkdown(spec, method, path) {
  const operation = spec.paths[path][method];
  const out = ['```http', `${method.toUpperCase()} ${path}`, '```', '', paragraphs(operation.description || operation.summary)];

  // Some operations repeat a behavior note word for word in the description
  const described = oneLine(operation.description);
  for (const note of [].concat(operation['x-ee-behavior'] || []).map(oneLine)) {
    if (!described.includes(note)) {
      out.push('', `> ${note}`);
    }
  }

  const groups = [
    ['path', 'Path parameters'],
    ['query', 'Query parameters'],
    ['header', 'Header parameters'],
  ];
  for (const [place, heading] of groups) {
    const list = (operation.parameters || []).filter((entry) => entry.in === place);
    if (list.length) {
      out.push('', `## ${heading}`, '', '| Name | Type | Required | Description |', '| --- | --- | --- | --- |');
      for (const entry of list) {
        const schema = resolve(spec, entry.schema || {});
        out.push(`| \`${entry.name}\` | ${cell(typeName(spec, schema))} | ${entry.required ? 'Yes' : 'No'} | ${cell(describe(entry.description || schema.description, limits(schema)))} |`);
      }
    }
  }

  const body = operation.requestBody && operation.requestBody.content && operation.requestBody.content['application/json'];
  if (body) {
    out.push('', '## Request body', '', 'Content type: `application/json`', '', ...fieldTable(spec, body.schema || {}, { withRequired: true }));
  }

  out.push('', '## Example request', '', '```bash', curlSample(spec, operation, method, path), '```', '', '## Responses');
  for (const [status, response] of Object.entries(operation.responses || {})) {
    const content = resolve(spec, response);
    out.push('', `### ${status}`, '', paragraphs(content.description));
    const schema = content.content && Object.values(content.content)[0] && Object.values(content.content)[0].schema;
    // Failures share one envelope, described in the API reference overview
    if (schema && /^2/.test(status)) {
      const table = fieldTable(spec, schema, { withRequired: false });
      if (table.length) {
        out.push('', ...table);
      }
    }
  }
  return out.join('\n').trim();
}

module.exports = { operationMarkdown, resolve, oneLine };
