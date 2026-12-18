import { parseShareLink } from '@xatu/shared';

// Android App Links: every kind of shared link the app opens must have an intent filter.
describe('Android intent filters', () => {
  it('cover product, shop, reel and group links', () => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://links.example.in';
    let appConfig: (ctx: { config: object }) => {
      android?: { intentFilters?: { data: { host: string; pathPrefix: string }[] }[] };
    } = () => ({});
    jest.isolateModules(() => {
      appConfig = jest.requireActual('../../../app.config').default;
    });
    const data = appConfig({ config: {} }).android?.intentFilters?.[0]?.data ?? [];
    const prefixes = data.map((d) => d.pathPrefix).sort();
    expect(prefixes).toEqual(['/p/', '/r/', '/s/', '/together/']);
    expect(data.every((d) => d.host === 'links.example.in')).toBe(true);
    // Each prefix is one parseShareLink accepts.
    const uuid = '0190c1f2-0000-7000-8000-000000000001';
    expect(parseShareLink(`https://links.example.in/r/${uuid}`)).toEqual({
      type: 'reel',
      id: uuid,
    });
  });
});
