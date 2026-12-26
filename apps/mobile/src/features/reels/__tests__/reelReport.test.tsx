import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import ReportScreen from '../../../../app/report';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
const mockParams = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: jest.fn() },
  useLocalSearchParams: () => mockParams(),
}));
const mockServerFlag = jest.fn();
jest.mock('../../flags/api', () => ({ useServerFlag: () => mockServerFlag() }));
const mockMutate = jest.fn();
jest.mock('../../social/api', () => ({
  useSocialEnabled: () => false,
  useReport: () => ({ mutate: mockMutate, isPending: false, isError: false }),
}));

const ID = '0192f9a0-1234-7abc-8def-0123456789ab';
const wrap = () =>
  render(
    <ThemeProvider>
      <ReportScreen />
    </ThemeProvider>,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('reporting a reel', () => {
  it('sends a reel report (gated on reels, not social)', async () => {
    mockParams.mockReturnValue({ reelId: ID });
    mockServerFlag.mockReturnValue(true);
    const s = await wrap();
    expect(s.getByText(i18n.t('reels.report'))).toBeTruthy();
    await fireEvent.press(s.getByLabelText(i18n.t('social.reasons.misleading')));
    await fireEvent.press(s.getByText(i18n.t('social.sendReport')));
    expect(mockMutate).toHaveBeenCalledWith(
      { target: { type: 'reel', id: ID }, reason: 'misleading' },
      expect.anything(),
    );
  });

  it('offers only the reasons that fit something a person wrote', async () => {
    mockParams.mockReturnValue({ commentId: ID });
    mockServerFlag.mockReturnValue(true);
    const s = await wrap();
    expect(s.queryByLabelText(i18n.t('social.reasons.counterfeit'))).toBeNull();
    await fireEvent.press(s.getByLabelText(i18n.t('social.reasons.offensive')));
    await fireEvent.press(s.getByText(i18n.t('social.sendReport')));
    expect(mockMutate).toHaveBeenCalledWith(
      { target: { type: 'reel_comment', id: ID }, reason: 'offensive' },
      expect.anything(),
    );
  });

  it('shows the dead end when reels are off or the id is not a reel id', async () => {
    mockServerFlag.mockReturnValue(false);
    mockParams.mockReturnValue({ reelId: ID });
    const off = await wrap();
    expect(off.getByText(i18n.t('catalog.page.notAvailable'))).toBeTruthy();
    await off.unmount();
    mockServerFlag.mockReturnValue(true);
    mockParams.mockReturnValue({ reelId: '../settings' });
    const bad = await wrap();
    expect(bad.getByText(i18n.t('catalog.page.notAvailable'))).toBeTruthy();
  });
});
