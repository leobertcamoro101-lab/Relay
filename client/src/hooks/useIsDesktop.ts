import { useEffect, useState } from "react";

const QUERY = "(min-width: 768px)"; // Tailwind's `md` breakpoint

function read(): boolean {
  // No matchMedia (SSR, jsdom): treat as desktop, i.e. the sidebar is a plain
  // always-visible column rather than a drawer.
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia(QUERY).matches;
}

/** True at or above the `md` breakpoint, where the sidebar is not a drawer. */
export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(read);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(QUERY);
    const onChange = () => setIsDesktop(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return isDesktop;
}
