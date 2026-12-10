import { useCallback, useEffect, useState } from "react";

export type Theme = "system" | "light" | "dark";

const KEY = "relay-theme";
const ORDER: Theme[] = ["system", "light", "dark"];

function read(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system"; // storage blocked (private window, etc.)
  }
}

// "system" removes the attribute so the CSS follows prefers-color-scheme;
// light/dark force it. The inline script in index.html applies the saved
// choice before first paint, so this just keeps it in step afterwards.
function apply(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(read);

  useEffect(() => apply(theme), [theme]);

  const setTheme = useCallback((next: Theme) => {
    try {
      if (next === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      /* still works for this visit, just isn't remembered */
    }
    setThemeState(next);
  }, []);

  const cycle = useCallback(() => {
    setTheme(ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length]);
  }, [theme, setTheme]);

  return { theme, setTheme, cycle };
}
