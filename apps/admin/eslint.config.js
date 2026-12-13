import base from '@xatu/config/eslint';
import next from '@next/eslint-plugin-next';
import globals from 'globals';

export default [
  ...base,
  { ignores: ['.next/**', 'next-env.d.ts'] },
  {
    plugins: { '@next/next': next },
    rules: {
      ...next.configs.recommended.rules,
      // Sign-in, sign-out and session expiry reload the page on purpose: no client state survives.
      '@next/next/no-location-assign-relative-destination': 'off',
    },
    languageOptions: { globals: { ...globals.browser } },
  },
];
