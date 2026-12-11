/** Where the panel opens: the login and `/admin` lead here (spec 026, decision 046). */
export const PANEL_HOME = '/admin/refacciones';

/** Full-page navigation (no router library). */
export function navigate(path: string): void {
  window.location.assign(path);
}

/** Like `navigate`, without leaving the current page in the history (redirects). */
export function replaceLocation(path: string): void {
  window.location.replace(path);
}
