// Browser settings are optional. A storage error must not prevent the tools
// from loading or updating the current page.
export function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function savePreference(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The in-memory preference still applies until the page is closed.
  }
}
