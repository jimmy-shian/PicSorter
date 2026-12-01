/**
 * 讓 R8（程式碼縮減、混淆、資源縮減）與 keep 規則在 `expo prebuild`（含 --clean）後仍存在。
 * `android/` 為產生資料夾（.gitignore: /android），所以規則的唯一來源是 plugins/r8/proguard-rules.pro。
 * 改規則只改那個檔；build.py 的 prebuild 指紋會納入 plugins/，變更後會自動重跑 prebuild。
 */
const fs = require('node:fs');
const path = require('node:path');
const {
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
} = require('expo/config-plugins');

const RULES_SOURCE = path.join(__dirname, 'r8', 'proguard-rules.pro');

const GRADLE_PROPERTIES = {
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
  'android.r8.optimizedResourceShrinking': 'true',
};

function withR8Properties(config) {
  return withGradleProperties(config, (cfg) => {
    const items = cfg.modResults;
    for (const [key, value] of Object.entries(GRADLE_PROPERTIES)) {
      const existing = items.find((item) => item.type === 'property' && item.key === key);
      if (existing) existing.value = value;
      else items.push({ type: 'property', key, value });
    }
    return cfg;
  });
}

function withR8BuildGradle(config) {
  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    // 範本預設為 false，屬性遺失時仍預設開啟
    contents = contents.replace(
      /findProperty\('android\.enableMinifyInReleaseBuilds'\) \?: false/,
      "findProperty('android.enableMinifyInReleaseBuilds') ?: true",
    );
    contents = contents.replace(
      /findProperty\('android\.enableShrinkResourcesInReleaseBuilds'\) \?: 'false'/,
      "findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'true'",
    );
    contents = contents.replace(
      /getDefaultProguardFile\("proguard-android\.txt"\)/,
      'getDefaultProguardFile("proguard-android-optimize.txt")',
    );
    cfg.modResults.contents = contents;
    return cfg;
  });
}

function withR8ProguardRules(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const target = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(RULES_SOURCE, target);
      return cfg;
    },
  ]);
}

module.exports = (config) => withR8ProguardRules(withR8BuildGradle(withR8Properties(config)));
