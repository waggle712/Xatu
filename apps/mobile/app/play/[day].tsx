import { useLocalSearchParams } from 'expo-router';
import { PlayScreen } from '../../src/features/play/PlayScreen';

export default function PlayPage() {
  const { day } = useLocalSearchParams<{ day: string }>();
  return <PlayScreen asked={day} />;
}
