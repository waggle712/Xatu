import { useLocalSearchParams } from 'expo-router';
import { BuyerRequestScreen } from '../../src/features/customise/BuyerRequestScreen';

export default function CustomisationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BuyerRequestScreen id={id} />;
}
