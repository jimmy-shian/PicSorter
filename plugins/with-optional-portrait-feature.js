/**
 * 宣告 android.hardware.screen.portrait 為選用（android:required="false"）。
 * MainActivity 因 app.config.js 的 orientation: 'portrait' 帶有 android:screenOrientation="portrait"，
 * Android / Google Play 會隱含推導 android.hardware.screen.portrait 為必填，導致平板、桌機與 Android XR
 * 無法安裝。保留 portrait 鎖定體驗的同時，顯式標記為非必要硬體功能。
 *
 * 因 android/ 由 `expo prebuild` 產生（.gitignore: /android），此調整須保留於 config plugin。
 */
const { withAndroidManifest } = require('expo/config-plugins');

const FEATURE_PORTRAIT = 'android.hardware.screen.portrait';

function withOptionalPortraitFeature(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    if (!Array.isArray(manifest['uses-feature'])) {
      manifest['uses-feature'] = [];
    }

    const existing = manifest['uses-feature'].find(
      (entry) => entry?.$?.['android:name'] === FEATURE_PORTRAIT,
    );

    if (existing) {
      existing.$['android:required'] = 'false';
    } else {
      manifest['uses-feature'].push({
        $: {
          'android:name': FEATURE_PORTRAIT,
          'android:required': 'false',
        },
      });
    }

    return cfg;
  });
}

module.exports = withOptionalPortraitFeature;
