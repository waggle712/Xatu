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

  // Android showed the blur on top of the photo, or nothing, when a page was opened again: both came
  // from memory at once and the library put them up in the wrong order.
  it('is given one source for its whole life, never the blur first and the photo after', async () => {
    mockImage.mockClear();
    const image = {
      id: '0192f0a4-0000-7000-8000-000000000002',
      width: 100,
      height: 100,
      blurhash: 'L00000fQfQfQfQfQfQfQfQfQfQfQ',
      urls: { thumb: 'https://x/t', card: 'https://x/c', full: 'https://x/f' },
    };
    const screen = await render(
      <ThemeProvider>
        <XImage image={image} accessibilityLabel="Photo" />
      </ThemeProvider>,
    );
    expect(mockImage).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent(screen.getByLabelText('Photo'), 'layout', {
        nativeEvent: { layout: { width: 100, height: 100 } },
      });
    });
    const sources = new Set(mockImage.mock.calls.map(([p]) => JSON.stringify(p.source)));
    expect([...sources]).toEqual([
      JSON.stringify({ uri: 'https://x/t', cacheKey: `${image.id}:thumb` }),
    ]);
  });

  it('keeps the blur when the photo cannot be loaded', async () => {
    mockImage.mockClear();
    const image = {
      id: '0192f0a4-0000-7000-8000-000000000003',
      width: 100,
      height: 100,
      blurhash: 'L00000fQfQfQfQfQfQfQfQfQfQfQ',
      urls: { thumb: 'https://x/t', card: 'https://x/c', full: 'https://x/f' },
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
    await act(async () => {
      (mockImage.mock.calls.at(-1)![0] as unknown as { onError: () => void }).onError();
    });
    expect(mockImage.mock.calls.at(-1)?.[0].source).toEqual({ blurhash: image.blurhash });
  });
});
