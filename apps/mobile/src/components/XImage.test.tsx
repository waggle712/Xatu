import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import { XImage } from './XImage';

const mockImage = jest.fn((_props: { source: { uri?: string; cacheKey?: string } }) => null);
jest.mock('expo-image', () => ({ Image: (p: never) => mockImage(p) }));

describe('XImage', () => {
  it('renders a labelled placeholder tile when there is no image (never a broken image)', async () => {
    const screen = await render(
      <ThemeProvider>
        <XImage image={null} accessibilityLabel="Shop cover" />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText('Shop cover')).toBeTruthy();
  });
});

describe('XImage cache key', () => {
  it('passes a stable cacheKey built from the image id, not the signed url', async () => {
    const image = {
      id: '0192f0a4-0000-7000-8000-000000000001',
      width: 100,
      height: 100,
      blurhash: 'L00000fQfQfQfQfQfQfQfQfQfQfQ',
      urls: { thumb: 'https://x/t?sig=1', card: 'https://x/c?sig=1', full: 'https://x/f?sig=1' },
    };
    const screen = await render(
      <ThemeProvider>
        <XImage image={image} accessibilityLabel="Photo" />
      </ThemeProvider>,
    );
    await act(async () => {
      fireEvent(screen.getByLabelText('Photo'), 'layout', {
        nativeEvent: { layout: { width: 100, height: 100 } },
      });
    });
    const source = mockImage.mock.calls.at(-1)?.[0].source;
    expect(source?.uri).toContain('sig=1');
    expect(source?.cacheKey).toBe(`${image.id}:thumb`);
  });
});
