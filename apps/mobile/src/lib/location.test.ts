import * as Location from 'expo-location';
import { currentPosition } from './location';

jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  getCurrentPositionAsync: jest.fn(),
}));
const get = Location.getCurrentPositionAsync as jest.Mock;
const pos = { coords: { latitude: 10.8285, longitude: 78.6795 } };

beforeEach(() => get.mockReset());
afterEach(() => jest.useRealTimers());

it('gives the position when the phone answers', async () => {
  get.mockResolvedValue(pos);
  await expect(currentPosition()).resolves.toEqual({ lat: 10.8285, lng: 78.6795 });
  expect(get).toHaveBeenCalledTimes(1);
});

it('"No thanks" to Google Location Accuracy: tries plain GPS without asking again', async () => {
  get.mockRejectedValueOnce(new Error('settings unsatisfied')).mockResolvedValueOnce(pos);
  await expect(currentPosition()).resolves.toEqual({ lat: 10.8285, lng: 78.6795 });
  expect(get).toHaveBeenLastCalledWith({ accuracy: 4, mayShowUserSettingsDialog: false });
});

it('never shows the Google prompt when nobody tapped anything', async () => {
  get.mockResolvedValue(pos);
  await currentPosition({ mayAsk: false });
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith({ accuracy: 4, mayShowUserSettingsDialog: false });
});

it('fails when GPS is off too', async () => {
  get.mockRejectedValue(new Error('off'));
  await expect(currentPosition()).rejects.toThrow('off');
});

it('gives up on a GPS that never answers', async () => {
  jest.useFakeTimers();
  get.mockRejectedValueOnce(new Error('x')).mockReturnValueOnce(new Promise(() => undefined));
  const result = expect(currentPosition()).rejects.toThrow('timed out');
  await jest.advanceTimersByTimeAsync(30_000);
  await result;
});
