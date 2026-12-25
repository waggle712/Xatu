import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReelCommentView } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { CommentsSheet } from '../CommentsSheet';
import { reel } from './reelsTestUtils';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
const mockQuery = jest.fn();
const mockAdd = jest.fn();
const mockRemove = jest.fn();
jest.mock('../api', () => ({
  useReelComments: () => mockQuery(),
  useAddReelComment: () => ({ mutate: mockAdd, isPending: false, isError: false }),
  useDeleteReelComment: () => ({ mutate: mockRemove }),
}));

const comment = (over: Partial<ReelCommentView> = {}): ReelCommentView => ({
  id: 'c1',
  body: 'Is this lamp hand painted?',
  author: 'Meena',
  byMaker: false,
  mine: false,
  canDelete: false,
  createdAt: '2026-12-26T05:00:00.000Z',
  ...over,
});
const loaded = (items: ReelCommentView[], over: object = {}) => ({
  isPending: false,
  data: { pages: [{ items, nextCursor: null, total: items.length }] },
  hasNextPage: false,
  ...over,
});
const onClose = jest.fn();
const open = () =>
  render(
    <ThemeProvider>
      <CommentsSheet reel={reel(1)} onClose={onClose} />
    </ThemeProvider>,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  useSession.setState({ status: 'signedIn', language: 'en' });
  mockQuery.mockReturnValue(loaded([comment()]));
});

describe('CommentsSheet', () => {
  it('sends what was written, without the spaces around it, and not an empty one', async () => {
    await open();
    await fireEvent.changeText(screen.getByTestId('comment-input'), '   ');
    await fireEvent.press(screen.getByLabelText('Send comment'));
    expect(mockAdd).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('comment-input'), ' Lovely work ');
    await fireEvent.press(screen.getByLabelText('Send comment'));
    expect(mockAdd).toHaveBeenCalledWith('Lovely work', expect.anything());
  });

  it('asks before deleting your own comment, and lets you report someone else’s', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockQuery.mockReturnValue(
      loaded([comment({ id: 'c2', author: 'Ravi', mine: true, canDelete: true }), comment()]),
    );
    await open();
    await fireEvent.press(screen.getByLabelText('Delete the comment by Ravi'));
    expect(mockRemove).not.toHaveBeenCalled();
    alert.mock.calls[0]![2]!.find((b) => b.style === 'destructive')!.onPress!();
    expect(mockRemove).toHaveBeenCalledWith('c2', expect.anything());

    await fireEvent.press(screen.getByLabelText('Report the comment by Meena'));
    expect(onClose).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith({ pathname: '/report', params: { commentId: 'c1' } });
  });

  it('someone signed out can read, and is asked to sign in to write', async () => {
    useSession.setState({ status: 'signedOut' });
    await open();
    expect(screen.getByText('Is this lamp hand painted?')).toBeTruthy();
    expect(screen.queryByTestId('comment-input')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in to comment' }));
    expect(router.push).toHaveBeenCalledWith('/welcome');
  });

  it('says so when there are none, and offers another try when they do not load', async () => {
    mockQuery.mockReturnValue(loaded([]));
    const { unmount } = await open();
    expect(screen.getByText('No comments yet')).toBeTruthy();
    await unmount();
    const refetch = jest.fn();
    mockQuery.mockReturnValue({ isPending: false, error: new Error('x'), refetch });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalled();
  });
});
