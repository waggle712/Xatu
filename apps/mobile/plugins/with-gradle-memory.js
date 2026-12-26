// eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo loads this file as CommonJS
const { withGradleProperties } = require('expo/config-plugins');

// Expo's default of 2 GB is too little to shrink the store build (R8 runs out of memory).
module.exports = (config) =>
  withGradleProperties(config, (c) => {
    const key = 'org.gradle.jvmargs';
    c.modResults = c.modResults.filter((p) => !(p.type === 'property' && p.key === key));
    c.modResults.push({ type: 'property', key, value: '-Xmx4096m -XX:MaxMetaspaceSize=1g' });
    return c;
  });
