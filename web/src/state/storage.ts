export type ThemePreference = "light" | "dark";

const THEME_KEY = "quotelens.theme.v1";
const CASES_KEY = "quotelens.cases.v1";

export type StoredCasesEnvelope<T> = {
  version: 1;
  cases: T[];
};

export function loadTheme(): ThemePreference | null {
  try {
    const raw = window.localStorage.getItem(THEME_KEY);
    if (raw === "light" || raw === "dark") return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveTheme(theme: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function loadCases<T>(): T[] {
  try {
    const raw = window.localStorage.getItem(CASES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "version" in parsed &&
      (parsed as { version: unknown }).version === 1 &&
      "cases" in parsed &&
      Array.isArray((parsed as { cases: unknown }).cases)
    ) {
      return (parsed as StoredCasesEnvelope<T>).cases;
    }
    return [];
  } catch {
    return [];
  }
}

export function saveCases<T>(cases: T[]): void {
  try {
    const payload: StoredCasesEnvelope<T> = { version: 1, cases };
    window.localStorage.setItem(CASES_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}
