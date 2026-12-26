import { Redirect } from 'expo-router';

/** The old name of the wishlist: links to it still work. */
export default function SavedScreen() {
  return <Redirect href="/wishlist" />;
}
