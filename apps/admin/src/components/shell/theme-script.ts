/** Where this computer remembers the chosen theme. */
export const THEME_KEY = 'varor-console-theme';

/** Runs before the first paint, so a dark console never flashes white. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');document.documentElement.dataset.theme=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'}catch(e){}`;
