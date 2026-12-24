import { act, render } from '@testing-library/react-native';
import type { Me } from '@xatu/shared';
import { useSession } from '../../../store/session';
import { updateMe, useLanguageSync } from '../session';

const mockApi = jest.fn();
jest.mock('../../../lib/api', () => ({ apiRequest: (...a: unknown[]) => mockApi(...a) }));
jest.mock('../../auth/api', () => ({ fetchMe: jest.fn() }));
const mockWrite = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('../../../lib/secure', () => ({
  readSecure: () => Promise.resolve(null),
  writeSecure: (...a: unknown[]) => mockWrite(...a),
}));

const me = (over: Partial<Me> = {}): Me => ({
  id: 'u1',
  phone: '+919000000091',
  name: null,
  language: 'en',
  roles: ['buyer'],
  isSeller: false,
  consentRequired: false,
  ...over,
});
const Sync = () => {
  useLanguageSync();
  return null;
};
const set = (s: object) => useSession.setState(s);

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.mockImplementation((_path, { body }) => Promise.resolve(me(body)));
});

describe('the language picked in the app reaches the account', () => {
  it('after sign-in, once, when they differ', async () => {
    set({ status: 'signedIn', user: me(), language: 'ta', languageChosen: true });
    await render(<Sync />);
    await act(async () => undefined);
    expect(mockApi.mock.calls).toEqual([['/me', { method: 'PATCH', body: { language: 'ta' } }]]);
    expect(useSession.getState().user?.language).toBe('ta');
    expect(mockWrite).toHaveBeenCalledWith('user', JSON.stringify(me({ language: 'ta' })));
  });

  it('when it is changed in Settings', async () => {
    set({ status: 'signedIn', user: me(), language: 'en', languageChosen: true });
    await render(<Sync />);
    expect(mockApi).not.toHaveBeenCalled();
    await act(async () => set({ language: 'ta' }));
    expect(mockApi).toHaveBeenCalledTimes(1);
  });

  it('never while signed out, or before a language was picked', async () => {
    set({ status: 'signedOut', user: null, language: 'ta', languageChosen: true });
    await render(<Sync />);
    await act(async () =>
      set({ status: 'signedIn', user: me(), language: 'ta', languageChosen: false }),
    );
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('does not repeat a failed try over and over', async () => {
    mockApi.mockRejectedValue(new Error('offline'));
    set({ status: 'signedIn', user: me(), language: 'ta', languageChosen: true });
    await render(<Sync />);
    await act(async () => undefined);
    expect(mockApi).toHaveBeenCalledTimes(1);
    expect(useSession.getState().user?.language).toBe('en');
  });
});

it('an answer that comes back after signing out is not kept', async () => {
  set({ status: 'signedIn', user: me() });
  mockApi.mockImplementation(async () => {
    set({ status: 'signedOut', user: null });
    return me({ name: 'Meena' });
  });
  await updateMe({ name: 'Meena' });
  expect(useSession.getState().user).toBeNull();
  expect(mockWrite).not.toHaveBeenCalled();
});
