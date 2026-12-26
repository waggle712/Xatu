import { act, renderHook } from '@testing-library/react-native';
import { useSession } from '../../../store/session';
import { useProductTitle } from '../useProductTitle';

const soap = { title: 'Lavender soap', titleTa: 'லாவெண்டர் சோப்பு' };

describe('useProductTitle', () => {
  it('follows the language of the app', async () => {
    useSession.setState({ language: 'ta' });
    const { result } = await renderHook(() => useProductTitle());
    expect(result.current(soap)).toBe('லாவெண்டர் சோப்பு');
    await act(async () => useSession.setState({ language: 'en' }));
    expect(result.current(soap)).toBe('Lavender soap');
  });

  it('uses the other name when the maker wrote only that one, and never fails without a name', async () => {
    useSession.setState({ language: 'ta' });
    const { result } = await renderHook(() => useProductTitle());
    expect(result.current({ title: 'Banana jam', titleTa: null })).toBe('Banana jam');
    expect(result.current({ title: null })).toBe('');
    await act(async () => useSession.setState({ language: 'en' }));
    expect(result.current({ title: null, titleTa: 'ஜாம்' })).toBe('ஜாம்');
  });
});
