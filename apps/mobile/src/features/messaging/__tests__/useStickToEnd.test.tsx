import { act, renderHook } from '@testing-library/react-native';
import { useStickToEnd } from '../useStickToEnd';

const scroller = { scrollTo: jest.fn(), scrollToEnd: jest.fn() };
const layout = (height: number) => ({ nativeEvent: { layout: { height } } }) as never;
const scrolled = (y: number, content = 2000, viewport = 600) =>
  ({
    nativeEvent: {
      contentOffset: { y },
      contentSize: { height: content },
      layoutMeasurement: { height: viewport },
    },
  }) as never;

async function open() {
  const hook = await renderHook(() => useStickToEnd({ current: scroller }));
  await act(async () => {
    hook.result.current.onLayout(layout(600));
    hook.result.current.onContentSizeChange(400, 2000);
  });
  scroller.scrollTo.mockClear();
  return hook;
}
const act1 = (fn: () => void) => act(async () => fn());

describe('useStickToEnd', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opens on the newest message, and stays there while photos and days are laid out', async () => {
    const { result } = await open();
    expect(scroller.scrollToEnd).toHaveBeenLastCalledWith({ animated: false });
    scroller.scrollToEnd.mockClear();
    await act1(() => result.current.onContentSizeChange(400, 2120));
    expect(scroller.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('keeps the newest message above the keyboard', async () => {
    const { result } = await open();
    await act1(() => result.current.onScroll(scrolled(1400)));
    scroller.scrollToEnd.mockClear();
    // Some phones report a scroll with the new height before the layout.
    await act1(() => result.current.onScroll(scrolled(1400, 2000, 300)));
    await act1(() => result.current.onLayout(layout(300)));
    expect(scroller.scrollToEnd).toHaveBeenCalledTimes(1);
    expect(result.current.away).toBe(false);
  });

  it('leaves someone reading older messages alone, whatever arrives', async () => {
    const { result } = await open();
    await act1(() => result.current.onScroll(scrolled(500)));
    expect(result.current.away).toBe(true);
    scroller.scrollToEnd.mockClear();
    await act1(() => {
      result.current.onContentSizeChange(400, 2100);
      result.current.onLayout(layout(300));
    });
    expect(scroller.scrollToEnd).not.toHaveBeenCalled();
    expect(scroller.scrollTo).not.toHaveBeenCalled();
  });

  it('goes back to the newest message when asked, and follows again', async () => {
    const { result } = await open();
    await act1(() => result.current.onScroll(scrolled(500)));
    scroller.scrollToEnd.mockClear();
    await act1(() => result.current.toEnd());
    expect(result.current.away).toBe(false);
    await act1(() => result.current.onContentSizeChange(400, 2100));
    expect(scroller.scrollToEnd).toHaveBeenCalledTimes(2);
  });

  it('keeps the same message on screen when older ones are added above it', async () => {
    const { result } = await open();
    await act1(() => result.current.onScroll(scrolled(20)));
    await act1(() => {
      result.current.addAbove();
      result.current.onContentSizeChange(400, 5000);
    });
    expect(scroller.scrollTo).toHaveBeenCalledWith({ y: 3020, animated: false });
    // Only that one time.
    await act1(() => result.current.onContentSizeChange(400, 5100));
    expect(scroller.scrollTo).toHaveBeenCalledTimes(1);
  });
});
