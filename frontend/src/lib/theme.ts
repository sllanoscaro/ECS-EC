/** Light, dark or system color scheme; only this display preference is stored in the browser. */
export type Theme = 'system' | 'light' | 'dark';
export const themeKey = 'ecs-ec-theme';

/** Applied while the document is parsed, so a stored choice never flashes the other scheme. */
export const themeScript = `try{var t=localStorage.getItem('${themeKey}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

/** Read the choice in effect from the document, which stays valid even when storage is blocked. */
export function currentTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Reflect a choice in the document; the system option removes the override. */
function reflect(theme: string | null) {
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  window.dispatchEvent(new Event(themeKey));
}

/** Apply and remember a choice; without storage it still lasts until the page is left. */
export function chooseTheme(theme: Theme) {
  try { if (theme === 'system') localStorage.removeItem(themeKey); else localStorage.setItem(themeKey, theme); } catch { /* Storage can be blocked. */ }
  reflect(theme);
}

/** Notify about choices made in this page or in another tab. */
export function subscribeTheme(notify: () => void) {
  function changed(event: StorageEvent) { if (event.key === themeKey || event.key === null) reflect(event.newValue); }
  window.addEventListener('storage', changed);
  window.addEventListener(themeKey, notify);
  return () => { window.removeEventListener('storage', changed); window.removeEventListener(themeKey, notify); };
}
