const fs = require('node:fs');
const path = require('node:path');

const TARGET = path.join(
  __dirname,
  '..',
  'node_modules',
  '@expo',
  'config-plugins',
  'build',
  'android',
  'Package.js'
);

const OLD_LINE = 'const filePath = (0, _tinyglobby().globSync)(_path().default.join(projectRoot, `android/app/src/${type}/java/**/${fileName}.@(java|kt)`)).sort().reverse()[0];';
const NEW_LINE = 'const filePath = (0, _tinyglobby().globSync)(`android/app/src/${type}/java/**/${fileName}.@(java|kt)`, { cwd: projectRoot, absolute: true }).sort().reverse()[0];';

function main() {
  if (!fs.existsSync(TARGET)) {
    console.log('[patch-expo-package-glob] 略過：找不到 ' + TARGET);
    return;
  }

  const src = fs.readFileSync(TARGET, 'utf8');

  if (src.includes(NEW_LINE)) {
    console.log('[patch-expo-package-glob] 已套用，略過');
    return;
  }

  if (!src.includes(OLD_LINE)) {
    console.warn('[patch-expo-package-glob] 略過：Package.js 內容與預期不符');
    return;
  }

  const replaced = src.replace(OLD_LINE, NEW_LINE);
  fs.writeFileSync(TARGET, replaced, 'utf8');
  console.log('[patch-expo-package-glob] 已修正 ' + TARGET);
}

main();
