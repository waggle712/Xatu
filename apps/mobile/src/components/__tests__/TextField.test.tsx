import { ThemeProvider } from '@xatu/ui';
import { render, screen } from '@testing-library/react-native';
import { TextField } from '../TextField';

const field = (defaultValue: string, key = 'a') => (
  <ThemeProvider>
    <TextField key={key} label="About" defaultValue={defaultValue} />
  </ThemeProvider>
);

/**
 * Android on a slow network, 23 Dec 2026: 2 of 11 words typed while the product form was saving
 * were lost. The save's answer changed defaultValue, and React Native writes a changed
 * defaultValue over whatever has been typed since.
 */
it('a save that returns while typing never rewrites the text', async () => {
  const view = await render(field(''));
  await view.rerender(field('Hand painted'));
  expect(screen.getByLabelText('About').props.defaultValue).toBe('');
});

it('a form reloaded with a new key starts from the new text', async () => {
  const view = await render(field('old'));
  await view.rerender(field('from the server', 'b'));
  expect(screen.getByLabelText('About').props.defaultValue).toBe('from the server');
});
