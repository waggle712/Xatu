import { fireEvent, render } from '@testing-library/react-native';
import { Text, ThemeProvider } from '@xatu/ui';
import { View } from 'react-native';
import i18n from '../../lib/i18n';
import { guardedPage, guardedTab } from '../PageGuard';

const mockDismissTo = jest.fn();
jest.mock('expo-router', () => ({ router: { dismissTo: (r: string) => mockDismissTo(r) } }));
const mockCapture = jest.fn();
jest.mock('../../lib/sentry', () => ({
  Sentry: { captureException: (...a: unknown[]) => mockCapture(...a) },
}));

let broken = true;
function Page() {
  if (broken) throw new Error('forced');
  return <Text>The page</Text>;
}

beforeEach(async () => {
  broken = true;
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await i18n.changeLanguage('en');
});
afterEach(() => jest.restoreAllMocks());

const open = (page: React.ReactElement) =>
  render(
    <ThemeProvider>
      <View>
        <Text>The rest of the app</Text>
        {page}
      </View>
    </ThemeProvider>,
  );

describe('PageGuard', () => {
  it('keeps a fault on its own page, reports it, and the page comes back on another try', async () => {
    const s = await open(guardedPage({ children: <Page /> }));
    expect(s.getByText(i18n.t('states.faultTitle'))).toBeTruthy();
    expect(s.getByText('The rest of the app')).toBeTruthy();
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(mockCapture.mock.calls[0]![0]).toMatchObject({ message: 'forced' });
    broken = false;
    await fireEvent.press(s.getByText(i18n.t('states.retry')));
    expect(s.getByText('The page')).toBeTruthy();
    expect(s.queryByText(i18n.t('states.faultTitle'))).toBeNull();
  });

  it('offers the way home on a page without the bottom menu', async () => {
    const s = await open(guardedPage({ children: <Page /> }));
    await fireEvent.press(s.getByText(i18n.t('states.goHome')));
    expect(mockDismissTo).toHaveBeenCalledWith('/home');
    await s.unmount();
    const tab = await open(guardedTab({ children: <Page /> }));
    expect(tab.queryByText(i18n.t('states.goHome'))).toBeNull();
  });
});
