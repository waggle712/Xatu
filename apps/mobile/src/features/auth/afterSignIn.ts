// Where to go right after sign-in: a new account sees the location screen once; someone who
// tapped "Are you a maker?" goes straight to opening a shop.
let next: string | null = null;
let wantsShop = false;

export function setWantsShop(v: boolean): void {
  wantsShop = v;
}

export function decideAfterSignIn(isNewUser: boolean): void {
  next = wantsShop ? '/shop/new' : isNewUser ? '/location' : null;
  wantsShop = false;
}

export function takeNextRoute(): string | null {
  const v = next;
  next = null;
  return v;
}
