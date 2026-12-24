import type * as Config from './config';

/**
 * Test switches (feature flags on, Firebase test numbers) work in development and in staging
 * builds. A production build must ignore them, whatever is set when it is built.
 */
type Lib = { flags: string[]; testNumbersOnly: boolean };

function load(appEnv: string | undefined, dev: boolean): Lib {
  const g = globalThis as unknown as { __DEV__: boolean };
  const before = { env: { ...process.env }, dev: g.__DEV__ };
  if (appEnv === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
  else process.env.EXPO_PUBLIC_APP_ENV = appEnv;
  process.env.EXPO_PUBLIC_FLAG_OVERRIDES = 'checkout, catalog';
  process.env.EXPO_PUBLIC_FIREBASE_TEST_NUMBERS_ONLY = 'true';
  g.__DEV__ = dev;
  try {
    let out: Lib = { flags: [], testNumbersOnly: false };
    jest.isolateModules(() => {
      const config = jest.requireActual<typeof Config>('./config');
      out = { flags: config.FLAG_OVERRIDES, testNumbersOnly: config.FIREBASE_TEST_NUMBERS_ONLY };
    });
    return out;
  } finally {
    process.env = before.env;
    g.__DEV__ = before.dev;
  }
}

const ON: Lib = { flags: ['checkout', 'catalog'], testNumbersOnly: true };
const OFF: Lib = { flags: [], testNumbersOnly: false };

describe('test switches', () => {
  it('work in development', () => expect(load('development', true)).toEqual(ON));
  it('work in a staging release build', () => expect(load('staging', false)).toEqual(ON));
  it('are ignored in a production build', () => expect(load('production', false)).toEqual(OFF));
  it('are ignored in a release build with no environment set', () =>
    expect(load(undefined, false)).toEqual(OFF));
});
