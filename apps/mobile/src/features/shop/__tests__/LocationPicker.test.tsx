import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import { LocationPicker } from '../LocationPicker';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-maps', () => ({ AppleMaps: {}, GoogleMaps: {} }));
jest.mock('react-native/Libraries/Utilities/Platform', () => {
  const p = jest.requireActual('react-native/Libraries/Utilities/Platform');
  const android = { ...(p.default ?? p), OS: 'android' };
  return { __esModule: true, default: android, ...android };
});
const mockPermission = jest.fn();
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: () => mockPermission(),
  reverseGeocodeAsync: jest.fn().mockResolvedValue([]),
}));
const mockPosition = jest.fn();
jest.mock('../../../lib/location', () => ({ currentPosition: () => mockPosition() }));

const onChange = jest.fn();
const press = async () => {
  const ui = await render(
    <ThemeProvider>
      <LocationPicker value={null} onChange={onChange} />
    </ThemeProvider>,
  );
  await act(async () => {
    fireEvent.press(ui.getByText('Use my current location'));
  });
  return ui;
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockPermission.mockResolvedValue({ status: 'granted' });
  await i18n.changeLanguage('en');
});

it('sets the pickup point', async () => {
  mockPosition.mockResolvedValue({ lat: 10.8, lng: 78.6 });
  await press();
  expect(onChange).toHaveBeenCalledWith({ lat: 10.8, lng: 78.6 });
});

it('says so when the location cannot be found, and lets the maker try again', async () => {
  mockPosition.mockRejectedValue(new Error('off'));
  const ui = await press();
  expect(ui.getByText(/couldn't find your location/i)).toBeTruthy();
  expect(ui.getByText('Use my current location')).toBeTruthy();
  expect(onChange).not.toHaveBeenCalled();
});
