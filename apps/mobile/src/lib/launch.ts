import { create } from 'zustand';

/**
 * The first seconds. Drawing the whole of Home at once kept a slow phone busy for seconds, with the
 * start picture standing still over it. So Home draws its first screen under the launch moment
 * (AnimatedSplash), then opens the film, and the rows further down come last.
 */
export const useLaunch = create<{
  /** The launch moment still covers the page. */
  covered: boolean;
  /** The first page is drawn: the launch moment may lift. */
  pageDrawn: boolean;
}>(() => ({ covered: false, pageDrawn: false }));
