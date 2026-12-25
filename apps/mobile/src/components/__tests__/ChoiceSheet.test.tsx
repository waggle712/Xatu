import { fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import i18n from '../../lib/i18n';
import { ChoiceSheet } from '../ChoiceSheet';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const labels = ['Out of stock', 'Damaged', 'Not enough time', 'Something else'];

async function open() {
  const picked = jest.fn();
  const onClose = jest.fn();
  await i18n.changeLanguage('en');
  await render(
    <ThemeProvider>
      <ChoiceSheet
        title="Cancel this order?"
        body="The buyer gets a full refund."
        choices={labels.map((label) => ({ label, onPress: () => picked(label) }))}
        closeLabel="Keep the order"
        onClose={onClose}
      />
    </ThemeProvider>,
  );
  return { picked, onClose };
}

describe('ChoiceSheet', () => {
  it('shows every choice and the way out (an Android alert drops all but three buttons)', async () => {
    await open();
    for (const label of [...labels, 'Keep the order']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
  });

  it('a choice closes the sheet and runs once', async () => {
    const { picked, onClose } = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Something else' }));
    expect(picked.mock.calls).toEqual([['Something else']]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'the last button',
      () => fireEvent.press(screen.getByRole('button', { name: 'Keep the order' })),
    ],
    ['the back key', () => fireEvent(screen.getByTestId('choice-sheet'), 'requestClose')],
    ['the X', () => fireEvent.press(screen.getByRole('button', { name: 'Close' }))],
  ])('%s leaves without choosing, once however often it is used', async (_name, leave) => {
    const { picked, onClose } = await open();
    await leave();
    await leave();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(picked).not.toHaveBeenCalled();
  });
});

describe('alerts', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const path = join(dir, e.name);
      if (e.isDirectory()) return e.name === '__tests__' ? [] : files(path);
      return e.name.endsWith('.tsx') || e.name.endsWith('.ts') ? [path] : [];
    });

  it('no alert is built from a list: Android shows three buttons at most', () => {
    const root = join(__dirname, '../../..');
    const offenders = [...files(join(root, 'app')), ...files(join(root, 'src'))].filter((path) =>
      // From "Alert.alert(" to the end of its buttons, a ".map(" means a list.
      readFileSync(path, 'utf8')
        .split('Alert.alert(')
        .slice(1)
        .some((rest) => rest.slice(0, rest.search(/\n\s*\]\)|\);/)).includes('.map(')),
    );
    expect(offenders.map((p) => p.slice(root.length))).toEqual([]);
  });
});
