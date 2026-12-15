import { Redirect } from 'expo-router';
import { useSession } from '../src/store/session';

export default function Index() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const consentRequired = useSession((s) => s.user?.consentRequired ?? false);
  if (!signedIn) return <Redirect href="/welcome" />;
  return <Redirect href={consentRequired ? '/consent' : '/home'} />;
}
