import { useLocalSearchParams } from 'expo-router';
import { CollectionEditorScreen } from '../../src/features/collections/CollectionEditor';

/** Seller: make one (`new`) or change one. */
export default function EditCollectionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CollectionEditorScreen id={id === 'new' ? null : id} />;
}
