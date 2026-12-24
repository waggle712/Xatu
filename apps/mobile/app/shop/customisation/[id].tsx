import { useLocalSearchParams } from 'expo-router';
import { MakerRequestScreen } from '../../../src/features/customise/MakerRequestScreen';

export default function ShopCustomisationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MakerRequestScreen id={id} />;
}
