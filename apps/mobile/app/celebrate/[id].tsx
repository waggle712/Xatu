import { useLocalSearchParams } from 'expo-router';
import { CelebrationScreen } from '../../src/features/season/CelebrationScreen';

export default function CelebratePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CelebrationScreen id={id} />;
}
