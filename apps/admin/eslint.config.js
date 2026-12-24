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
      // Photos come from the API's signed or CDN links, already sized; next/image would proxy them.
      '@next/next/no-img-element': 'off',
    },
    languageOptions: { globals: { ...globals.browser } },
  },
];
