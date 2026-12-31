import { router, useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { useSession } from '../../store/session';

/**
 * For the sign-in pages' own layout. Once signed in they close, and a guest is back on the page
 * they came from, as they left it. The root stack keeps these pages available until then: closing
 * them from above would send everyone to the start page instead.
 */
export function useLeaveSignIn(): void {
  const navigation = useNavigation();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const consentRequired = useSession((s) => s.user?.consentRequired ?? false);
  useEffect(() => {
    if (!signedIn) return;
    if (consentRequired) router.replace('/consent');
    else if (navigation.canGoBack()) navigation.goBack();
    else router.replace('/home');
  }, [signedIn, consentRequired, navigation]);
}
