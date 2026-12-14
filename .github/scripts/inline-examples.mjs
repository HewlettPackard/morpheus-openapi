// Inlines `value: {$ref: ../components/examples/*.json}` in a bundled Morpheus spec.
// OpenAPI treats `value` as a literal, so bundlers leave these refs as-is and
// Redocly renders the raw $ref. ReadMe resolves them, which hid the issue upstream.
// It also rewrites ReadMe-style /reference/<operationid> links to Realm anchors.
// shortcut: line-based rewrite of the bundled file; drop this script once
// paths/ stop placing $ref under `value:`.
//
// Usage:
//   npx @redocly/cli bundle openapi.yaml -o redocly/openapi.yaml
//   node .github/scripts/inline-examples.mjs redocly/openapi.yaml paths
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import yaml from 'js-yaml';

const [file, refBase] = process.argv.slice(2);
if (!file || !refBase) {
  console.error('usage: node scripts/inline-examples.mjs <bundled.yaml> <paths-dir>');
  process.exit(1);
}

const lines = readFileSync(file, 'utf8').split('\n');
const refLine = /^(\s*)\$ref: (\.\.\/components\/examples\/\S+\.json)\s*$/;
let count = 0;
const skipped = new Set();

for (let i = 1; i < lines.length; i++) {
  const m = lines[i].match(refLine);
  if (!m || !/^\s*value:\s*$/.test(lines[i - 1])) continue;
  try {
    // js-yaml, not JSON.parse: some upstream example files have trailing commas.
    const example = yaml.load(readFileSync(resolve(refBase, m[2]), 'utf8'));
    lines[i] = m[1] + JSON.stringify(example);
    count++;
  } catch (err) {
    skipped.add(`${m[2]}: ${err.message.split('\n')[0]}`);
  }
}

// ReadMe links operations as /reference/<lowercase operationId>. Realm resolves
// spec links relative to the spec file, so use its #operation/<operationId> anchor.
const opIds = new Map();
for (const ops of Object.values(yaml.load(lines.join('\n')).paths ?? {})) {
  for (const op of Object.values(ops)) {
    if (op?.operationId) opIds.set(op.operationId.toLowerCase(), op.operationId);
  }
}
let links = 0;
const out = lines
  .join('\n')
  .replace(/\]\(\/reference\/([\w-]+)\)/g, (match, id) => {
    const opId = opIds.get(id.toLowerCase());
    if (!opId) return match;
    links++;
    return `](#operation/${opId})`;
  });
yaml.load(out); // throws if the rewrite produced invalid YAML
writeFileSync(file, out);
console.log(`inlined ${count} examples, rewrote ${links} ReadMe links`);
if (skipped.size) console.warn(`skipped ${skipped.size} files:\n  ${[...skipped].join('\n  ')}`);
