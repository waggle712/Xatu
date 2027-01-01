import type { ComponentProps } from 'react';
import type { Stack } from 'expo-router';

type Options = ComponentProps<typeof Stack.Screen>['options'];

/**
 * Who may open which page. Every page of the app is in exactly one list (routes.test.ts checks
 * it), so a new page can't be open to everyone by accident.
 */

/** Looking around: guests and everyone signed in. */
export const OPEN_PAGES: readonly string[] = [
  '(tabs)',
  's/[handle]',
  'p/[id]',
  'reel/[id]',
  'r/[id]',
  'search',
  'categories',
  'category/[slug]',
  'collection/[id]',
  'makers',
  'celebrate/[id]',
  'play/[day]',
  'play/pick',
  'location',
  'settings',
  'help',
  'grievance',
];

/** Only with an account. A guest is sent here through `openSignedIn` or `askSignIn`. */
export const MEMBER_PAGES: readonly string[] = [
  'shop',
  'saved',
  'following',
  'report',
  'bag',
  'checkout',
  'address-new',
  'addresses',
  'order/[id]',
  'chat/[id]',
  'messages/index',
  'messages/[id]',
  'notifications',
  'profile-edit',
  'your-name',
  'privacy-choices',
  'delete-account',
  'reel-new',
  'my-reels',
  'my-collections/index',
  'my-collections/[id]',
  'post-batch',
  'review',
  'dispute/[id]',
  'custom/index',
  'custom/new',
  'custom/[id]',
  'customise/[id]',
  'customisations',
  'customisation/[id]',
  'festivals/index',
  'festivals/[slug]',
  'together/new',
  'together/[token]',
];

/** Readable at any time: before sign-in, and from the consent page. */
export const ALWAYS_PAGES: readonly string[] = ['index', 'legal/[page]', 'deletion-scheduled'];

export const PAGE_OPTIONS: Readonly<Record<string, Options>> = {
  search: { animation: 'fade' },
  location: { animation: 'fade_from_bottom' },
  'your-name': { animation: 'fade_from_bottom' },
  'deletion-scheduled': { gestureEnabled: false },
};
