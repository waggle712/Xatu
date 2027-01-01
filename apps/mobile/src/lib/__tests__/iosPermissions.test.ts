// Apple reads these texts in review: each one must say why Varor asks, in our own words.
type Plugin = string | [string, Record<string, unknown>];

const plugins = (): Plugin[] => {
  let found: Plugin[] = [];
  jest.isolateModules(() => {
    found = jest.requireActual('../../../app.config').default({ config: {} }).plugins;
  });
  return found;
};
const optionsOf = (name: string) =>
  plugins().find(
    (p): p is [string, Record<string, unknown>] => Array.isArray(p) && p[0] === name,
  )?.[1];

describe('iPhone permission texts', () => {
  it('explain every location request and never use the library stock text', () => {
    const location = optionsOf('expo-location');
    for (const key of [
      'locationWhenInUsePermission',
      'locationAlwaysAndWhenInUsePermission',
      'locationAlwaysPermission',
      'locationFullAccuracyPermission',
    ]) {
      expect(location?.[key]).toEqual(expect.stringMatching(/makers/));
    }
  });

  it('leave out what the app does not use', () => {
    expect(optionsOf('expo-location')?.motionUsagePermission).toBe(false);
    expect(optionsOf('expo-secure-store')?.faceIDPermission).toBe(false);
  });
});
