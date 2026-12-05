const { withGradleProperties } = require('expo/config-plugins');

function withAndroidAbis(config) {
  return withGradleProperties(config, (cfg) => {
    const abis = (process.env.REACT_NATIVE_ARCHITECTURES || '').trim() || 'arm64-v8a';
    const items = cfg.modResults;
    const existing = items.find(
      (item) => item.type === 'property' && item.key === 'reactNativeArchitectures',
    );
    if (existing) {
      existing.value = abis;
    } else {
      items.push({ type: 'property', key: 'reactNativeArchitectures', value: abis });
    }
    return cfg;
  });
}

module.exports = withAndroidAbis;
