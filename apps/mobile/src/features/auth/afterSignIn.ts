import type { AuthSession } from '@xatu/shared';

// The pages to see right after sign-in, in order. A new account is asked for a name once, then
// sees the location page; someone who tapped "Sell what you make" goes to opening a shop instead.
let next: string[] = [];
let wantsShop = false;

export function setWantsShop(v: boolean): void {
  wantsShop = v;
}

export function decideAfterSignIn({ isNewUser, user }: AuthSession): void {
  next = isNewUser && !user.name ? ['/your-name'] : [];
  if (wantsShop) next.push('/shop/new');
  else if (isNewUser) next.push('/location');
  wantsShop = false;
}

export function takeNextRoute(): string | null {
  return next.shift() ?? null;
}
