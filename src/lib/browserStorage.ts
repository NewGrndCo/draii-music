// Private browsing or embedded browsers can reject every local-storage operation.
// Keep the same auth state in memory for this page when persistence is unavailable.
const fallback = new Map<string, string>();

export const resilientLocalStorage = {
  getItem(key: string) {
    try { return window.localStorage.getItem(key) ?? fallback.get(key) ?? null; }
    catch { return fallback.get(key) ?? null; }
  },
  setItem(key: string, value: string) {
    try { window.localStorage.setItem(key, value); fallback.delete(key); }
    catch { fallback.set(key, value); }
  },
  removeItem(key: string) {
    fallback.delete(key);
    try { window.localStorage.removeItem(key); } catch { /* no persistent entry accessible */ }
  },
};
