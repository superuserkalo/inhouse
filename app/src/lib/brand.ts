import { useEffect } from "react";

/** Tints the whole page, so menus and dialogs in the top layer match too. */
export function useBrandPage(color: string | undefined) {
  useEffect(() => {
    if (!color) return;
    const root = document.documentElement.style;
    root.setProperty("--brand", color);
    return () => {
      root.removeProperty("--brand");
    };
  }, [color]);
}

export function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N} ]+/gu, "")
    .split(/\s+/)
    .filter((word) => word && !/^(the|and|of|a)$/i.test(word));
  const [first = "?", second] = words;
  return (second ? `${first[0]}${second[0]}` : first.slice(0, 2)).toUpperCase();
}
