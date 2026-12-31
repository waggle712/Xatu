import { Button } from '@xatu/ui';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/States';
import { askSignIn } from './afterSignIn';

/** In place of a page that is about the person's own things, for someone looking around. */
export function SignInInvite(
  props: Pick<ComponentProps<typeof EmptyState>, 'art' | 'title' | 'body'>,
) {
  const { t } = useTranslation();
  return (
    <EmptyState
      {...props}
      action={<Button label={t('v.guest.signIn')} onPress={() => askSignIn()} />}
    />
  );
}
