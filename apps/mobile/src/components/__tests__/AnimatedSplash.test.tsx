import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import { AnimatedSplash } from '../AnimatedSplash';

const onDone = jest.fn();
const client = new QueryClient({
  defaultOptions: { queries: { enabled: false, gcTime: Infinity } },
});
const splash = (pageDrawn: boolean) => (
  <QueryClientProvider client={client}>
    <ThemeProvider>
      <AnimatedSplash pageDrawn={pageDrawn} onDone={onDone} />
    </ThemeProvider>
  </QueryClientProvider>
);
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  onDone.mockClear();
});
afterEach(() => jest.useRealTimers());

// Tests run with reduced motion (jest.setup.js): the name is there after 350 ms.
describe('the launch moment', () => {
  it('lifts once the name was seen, when the page is ready', async () => {
    await render(splash(true));
    await pass(300);
    expect(onDone).not.toHaveBeenCalled();
    await pass(100);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('waits for a page that is still being drawn, and never lifts from an empty one', async () => {
    const view = await render(splash(false));
    await pass(2000);
    expect(onDone).not.toHaveBeenCalled();
    await view.rerender(splash(true));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('goes away after four seconds, whatever happens to the page', async () => {
    await render(splash(false));
    await pass(3900);
    expect(onDone).not.toHaveBeenCalled();
    await pass(200);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
