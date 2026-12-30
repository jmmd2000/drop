type Theme = "light" | "dark";

declare global {
  interface Window {
    /** From public/theme.js. */
    showTheme: (theme: Theme) => void;
  }
}

/** The key that public/theme.js reads. */
const STORAGE_KEY = "theme";

const deviceIsDark = matchMedia("(prefers-color-scheme: dark)");

/** The page's theme. It follows the device until someone picks one. */
class ThemeChoice {
  private picked = $state<Theme | null>((document.documentElement.dataset.theme as Theme | undefined) ?? null);
  private device = $state<Theme>(deviceIsDark.matches ? "dark" : "light");

  constructor() {
    deviceIsDark.addEventListener("change", ({ matches }) => (this.device = matches ? "dark" : "light"));
  }

  get current(): Theme {
    return this.picked ?? this.device;
  }

  switch(): void {
    this.picked = this.current === "dark" ? "light" : "dark";
    window.showTheme(this.picked);
    try {
      localStorage.setItem(STORAGE_KEY, this.picked);
    } catch {
      // The browser blocks storage, so the choice lasts until the page closes.
    }
  }
}

export const themeChoice = new ThemeChoice();
