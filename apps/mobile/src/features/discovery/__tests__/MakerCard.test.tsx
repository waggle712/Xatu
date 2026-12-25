import type { NearbyMaker } from '@xatu/shared';
import { render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import { MakerCard } from '../visuals';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../../components/varor', () => {
  const { View } = jest.requireActual('react-native');
  return { Press: View, RatingPill: () => null };
});
jest.mock('../FeedParts', () => ({ distanceText: () => '2.5 km' }));
jest.mock('../../../components/MakerAvatar', () => ({ MakerAvatar: () => null }));
jest.mock('../../../components/XImage', () => {
  const { Text } = jest.requireActual('react-native');
  return { XImage: ({ image }: { image: { id: string } }) => <Text>{`photo ${image.id}`}</Text> };
});

const cover = {
  id: '01a29e4e-3d4e-7330-9add-c2be68caa081',
  width: 1400,
  height: 787,
  blurhash: 'LQGs+0=_~ANt-oEgJTNHtPX5NuxZ',
  urls: { thumb: 'https://x/t.jpg', card: 'https://x/c.jpg', full: 'https://x/f.jpg' },
};
const maker: NearbyMaker = {
  handle: 'realshop',
  businessName: 'Real Shop',
  verified: true,
  areaName: 'Woraiyur',
  city: 'Trichy',
  location: { lat: 10.83, lng: 78.68 },
  distanceKm: 2.5,
  liveProducts: 1,
  cover,
};
const show = (m: NearbyMaker) =>
  render(
    <ThemeProvider>
      <MakerCard maker={m} />
    </ThemeProvider>,
  );

it("shows the shop's own cover photo", async () => {
  await show(maker);
  expect(screen.getByText(`photo ${cover.id}`)).toBeTruthy();
});

it('still shows a shop that has no cover photo', async () => {
  await show({ ...maker, cover: null });
  expect(screen.getByText('Real Shop')).toBeTruthy();
  expect(screen.queryByText(/^photo /)).toBeNull();
});
