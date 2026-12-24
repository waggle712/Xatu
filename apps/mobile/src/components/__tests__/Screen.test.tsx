import { ThemeProvider } from '@xatu/ui';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Screen } from '../Screen';

/** iPhone, 23 Dec 2026: the "Can't make it" reason box opened underneath the keyboard. */
it('scrolls the focused box above the keyboard', async () => {
  await render(
    <ThemeProvider>
      <Screen>
        <Text>form</Text>
      </Screen>
    </ThemeProvider>,
  );
  let node = screen.getByText('form').parent;
  while (node && node.props.automaticallyAdjustKeyboardInsets === undefined) node = node.parent;
  expect(node?.props.automaticallyAdjustKeyboardInsets).toBe(true);
});
