const fs = require('node:fs');
const path = require('node:path');

const TARGET = path.join(
  __dirname,
  '..',
  'node_modules',
  'metro',
  'src',
  'DeltaBundler',
  'buildSubgraph.js'
);

const OLD_LINE = 'const from = _nodePath.default.join(parentPath, "..", dep.name);';
const NEW_LINE = 'const from = _nodePath.default.resolve(parentPath, "..", dep.name);';

function main() {
  if (!fs.existsSync(TARGET)) {
    console.log('[patch-metro-context-resolve] skip: missing ' + TARGET);
    return;
  }

  const src = fs.readFileSync(TARGET, 'utf8');

  if (src.includes(NEW_LINE)) {
    console.log('[patch-metro-context-resolve] already applied');
    return;
  }

  if (!src.includes(OLD_LINE)) {
    console.warn('[patch-metro-context-resolve] skip: unexpected buildSubgraph.js content');
    return;
  }

  const replaced = src.replace(OLD_LINE, NEW_LINE);
  fs.writeFileSync(TARGET, replaced, 'utf8');
  console.log('[patch-metro-context-resolve] patched ' + TARGET);
}

main();
