import { Appearance } from 'react-native';
import { useSession } from '../store/session';
import { restoreAppearance, useAppearance } from './appearance';
import i18n, { setLanguage } from './i18n';

const mockSaved = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSaved.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockSaved.set(k, v),
  deleteItemAsync: async (k: string) => void mockSaved.delete(k),
}));

const scheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
const lastScheme = () => scheme.mock.calls.at(-1)?.[0];

beforeEach(() => {
  mockSaved.clear();
  scheme.mockClear();
});

describe('A new phone', () => {
  it('opens in English and in Light, whatever the phone is set to', async () => {
    expect(i18n.language).toBe('en');
    await useSession.getState().restore();
    await restoreAppearance();
    expect(useSession.getState()).toMatchObject({ language: 'en', languageChosen: false });
    expect(useAppearance.getState().choice).toBe('light');
    expect(lastScheme()).toBe('light');
  });
});

describe('A choice made before', () => {
  it.each([
    ['dark', 'dark'],
    ['light', 'light'],
    ['system', 'unspecified'],
  ])('%s stays after the app is closed or updated', async (choice, applied) => {
    useAppearance.getState().set(choice as 'dark');
    useAppearance.setState({ choice: 'light' });
    await restoreAppearance();
    expect(useAppearance.getState().choice).toBe(choice);
    expect(lastScheme()).toBe(applied);
  });

  it('Tamil stays Tamil', async () => {
    await useSession.getState().chooseLanguage('ta');
    useSession.setState({ language: 'en', languageChosen: false });
    setLanguage('en');
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ language: 'ta', languageChosen: true });
    expect(i18n.language).toBe('ta');
  });

  it("someone signed in with nothing saved keeps their account's language", async () => {
    useSession.setState({ language: 'en', languageChosen: false });
    mockSaved.set('xatu.refreshToken', 'r');
    mockSaved.set('xatu.user', JSON.stringify({ id: 'u1', language: 'ta' }));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', language: 'ta' });
  });
});
