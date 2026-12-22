import { render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import ReportScreen from '../../../../app/report';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../../../components/varor', () => ({ BackIcon: () => null }));
const mockParams = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: jest.fn() },
  useLocalSearchParams: () => mockParams(),
}));
const mockServerFlag = jest.fn();
jest.mock('../../flags/api', () => ({ useServerFlag: () => mockServerFlag() }));
const mockSocial = jest.fn();
jest.mock('../../social/api', () => ({
  useSocialEnabled: () => mockSocial(),
  useReport: () => ({ mutate: jest.fn(), isPending: false, isError: false }),
}));

const ID = '0192f9a0-1234-7abc-8def-0123456789ab';
const wrap = () =>
  render(
    <ThemeProvider>
      <ReportScreen />
    </ThemeProvider>,
  );

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

describe('report screen gating', () => {
  it('reports a conversation with shop_chat on even when social is off', async () => {
    mockParams.mockReturnValue({ conversationId: ID });
    mockServerFlag.mockReturnValue(true);
    mockSocial.mockReturnValue(false);
    const s = await wrap();
    expect(s.queryByText(i18n.t('catalog.page.notAvailable'))).toBeNull();
    expect(s.getByText(i18n.t('social.reasons.scam'))).toBeTruthy();
  });

  it('shows the dead end for a conversation when shop_chat is off', async () => {
    mockParams.mockReturnValue({ conversationId: ID });
    mockServerFlag.mockReturnValue(false);
    mockSocial.mockReturnValue(true);
    const s = await wrap();
    expect(s.getByText(i18n.t('catalog.page.notAvailable'))).toBeTruthy();
  });

  it('still gates a listing report on social', async () => {
    mockParams.mockReturnValue({ productId: ID });
    mockServerFlag.mockReturnValue(true);
    mockSocial.mockReturnValue(false);
    const s = await wrap();
    expect(s.getByText(i18n.t('catalog.page.notAvailable'))).toBeTruthy();
  });
});
