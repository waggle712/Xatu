import { Redirect } from 'expo-router';
import { useSession } from '../src/store/session';

export default function Index() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const consentRequired = useSession((s) => s.user?.consentRequired ?? false);
  const guest = useSession((s) => s.guest);
  if (!signedIn) return <Redirect href={guest ? '/home' : '/welcome'} />;
  return <Redirect href={consentRequired ? '/consent' : '/home'} />;
}
