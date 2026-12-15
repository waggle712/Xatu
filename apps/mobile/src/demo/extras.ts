import { DEMO_MODE } from './config';
import { type DemoMaker, type DemoProduct, makerByHandle, productById } from './fixtures';

/**
 * Ratings, review counts and maker stats exist only in the demo data for now (reviews arrive with
 * prompt 19). Real builds get null and simply hide those details.
 */
export function productExtras(id: string): DemoProduct | null {
  return DEMO_MODE ? (productById(id) ?? null) : null;
}

export function makerExtras(handle: string): DemoMaker | null {
  return DEMO_MODE ? (makerByHandle(handle) ?? null) : null;
}
