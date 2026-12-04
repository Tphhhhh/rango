// The app's language, French or English. The page says which with every request (its
// FR/EN button, or the browser's language); messages made away from a request (a note
// in a session, a terminal line) use the last one it said. One person per app, so one
// language. French until the page has spoken, as the app was before it had English.
let current: 'fr' | 'en' = 'fr';
export const setAppLang = (l: unknown) => { if (l === 'fr' || l === 'en') current = l; };
export const appLang = () => current;
/** The message in the app's language: L('Arrêté.', 'Stopped.'). */
export const L = (fr: string, en: string) => (current === 'fr' ? fr : en);
