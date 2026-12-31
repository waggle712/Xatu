import { renderHook } from '@testing-library/react-native';
import { useCategoriesNearby } from '../categories';

const mockLanguage = jest.fn(() => 'en');
const mockHome = jest.fn();
jest.mock('../../../store/session', () => ({
  useSession: (pick: (s: { language: string }) => unknown) => pick({ language: mockLanguage() }),
}));
jest.mock('../useBuyerLocation', () => ({ useBuyerLocation: () => ({ point: null }) }));
jest.mock('../../shop/api', () => ({
  useCategories: () => ({
    data: [
      { slug: 'cakes', nameEn: 'Cakes', nameTa: 'கேக்' },
      { slug: 'plants', nameEn: 'Plants', nameTa: 'செடிகள்' },
      { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'மண்பாண்டம்' },
    ],
  }),
}));
jest.mock('../api', () => ({ useHome: () => mockHome() }));

const open = async () => (await renderHook(() => useCategoriesNearby())).result.current.list;

beforeEach(() => mockLanguage.mockReturnValue('en'));

it('puts what is on sale nearby first, in the order of the server', async () => {
  mockHome.mockReturnValue({
    isSuccess: true,
    data: {
      categories: [
        { slug: 'terracotta', liveProducts: 4, photo: null },
        { slug: 'plants', liveProducts: 1, photo: null },
      ],
    },
  });
  const list = await open();
  expect(list.map((c) => [c.label, c.products])).toEqual([
    ['Terracotta', 4],
    ['Plants', 1],
    ['Cakes', 0],
  ]);
});

it('does not say "none" while it is not known', async () => {
  mockHome.mockReturnValue({ isSuccess: false, data: undefined });
  expect((await open()).map((c) => c.products)).toEqual([undefined, undefined, undefined]);
});

it('speaks Tamil', async () => {
  mockLanguage.mockReturnValue('ta');
  mockHome.mockReturnValue({ isSuccess: true, data: { categories: [] } });
  expect((await open())[0]!.label).toBe('கேக்');
});
