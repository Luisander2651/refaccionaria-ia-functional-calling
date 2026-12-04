/** Full-page navigation (no router library). */
export function navigate(path: string): void {
  window.location.assign(path);
}
