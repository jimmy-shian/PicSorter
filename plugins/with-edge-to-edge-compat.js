/**
 * Edge-to-Edge 回溯相容與移除 Android 15+ 已淘汰系統列 XML 屬性。
 * - MainActivity.onCreate() 在 super.onCreate(null) 前呼叫 androidx.activity.enableEdgeToEdge()
 * - 移除 Expo withSystemBars 預設寫入 styles.xml 的 android:statusBarColor 與 android:navigationBarColor
 * - 確保 android/gradle.properties 的 edgeToEdgeEnabled=true
 *
 * 因 android/ 由 `expo prebuild` 產生（.gitignore: /android），所有原生調整必須保留於此 plugin。
 */
const {
  withAppBuildGradle,
  withBaseMod,
  withGradleProperties,
  withMainActivity,
} = require('expo/config-plugins');

const ACTIVITY_KTX_DEP = 'implementation("androidx.activity:activity-ktx:1.11.0")';

const DEPRECATED_STYLE_ITEMS = new Set([
  'android:statusBarColor',
  'android:navigationBarColor',
]);

function withEdgeToEdgeGradleProperty(config) {
  return withGradleProperties(config, (cfg) => {
    const key = 'edgeToEdgeEnabled';
    const existing = cfg.modResults.find((item) => item.type === 'property' && item.key === key);
    if (existing) existing.value = 'true';
    else cfg.modResults.push({ type: 'property', key, value: 'true' });
    return cfg;
  });
}

function withEdgeToEdgeMainActivity(config) {
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') {
      return cfg;
    }
    let contents = cfg.modResults.contents;

    if (!contents.includes('import androidx.activity.enableEdgeToEdge')) {
      if (contents.includes('import android.os.Bundle')) {
        contents = contents.replace(
          'import android.os.Bundle',
          'import android.os.Bundle\nimport androidx.activity.enableEdgeToEdge',
        );
      } else {
        contents = contents.replace(
          /^(package .+\r?\n)/,
          '$1\nimport androidx.activity.enableEdgeToEdge\n',
        );
      }
    }

    if (!contents.includes('enableEdgeToEdge(')) {
      contents = contents.replace(
        /(\s*)super\.onCreate\(null\)/,
        '$1enableEdgeToEdge()$1super.onCreate(null)',
      );
    }

    cfg.modResults.contents = contents;
    return cfg;
  });
}

function stripDeprecatedSystemBarStyleItems(stylesXml) {
  const styles = stylesXml?.resources?.style;
  if (!Array.isArray(styles)) {
    return stylesXml;
  }
  for (const style of styles) {
    if (!Array.isArray(style.item)) continue;
    style.item = style.item.filter((entry) => {
      const name = entry?.$?.name;
      if (DEPRECATED_STYLE_ITEMS.has(name)) {
        return false;
      }
      if (name === 'android:windowLayoutInDisplayCutoutMode' && entry?._ === 'shortEdges') {
        return false;
      }
      return true;
    });
  }
  return stylesXml;
}

function withCleanSystemBarStyles(config) {
  return withBaseMod(config, {
    platform: 'android',
    mod: 'styles',
    isProvider: false,
    async action(cfg) {
      const results = await cfg.modRequest.nextMod(cfg);
      results.modResults = stripDeprecatedSystemBarStyleItems(results.modResults);
      return results;
    },
  });
}

function withEdgeToEdgeActivityDependency(config) {
  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('androidx.activity:activity')) {
      contents = contents.replace(
        'implementation("com.facebook.react:react-android")',
        `implementation("com.facebook.react:react-android")\n    ${ACTIVITY_KTX_DEP}`,
      );
      cfg.modResults.contents = contents;
    }
    return cfg;
  });
}

module.exports = (config) =>
  withCleanSystemBarStyles(
    withEdgeToEdgeActivityDependency(
      withEdgeToEdgeMainActivity(withEdgeToEdgeGradleProperty(config)),
    ),
  );
