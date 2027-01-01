import { inkOn } from "@shared/color.ts";
import { useEffect } from "react";
import { useStore } from "./store.ts";
import { dark } from "./theme.ts";

const SURFACE = { light: "#ffffff", dark: "#171f1a" };

function channels(hex: string) {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function mix(hex: string, other: string, amount: number) {
  const to = channels(other);
  const mixed = channels(hex).map((v, i) => Math.round(v + ((to[i] as number) - v) * amount));
  return `#${mixed.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** A navy brand on a dark page, or a pale one on white, moves just far enough to be seen. */
function visible(color: string, isDark: boolean) {
  const hex = /^#[0-9a-f]{6}$/i.test(color) ? color : "#0b6e3e";
  const surface = isDark ? SURFACE.dark : SURFACE.light;
  let result = hex;
  for (let step = 1; step <= 10 && contrast(result, surface) < 1.8; step++) {
    result = mix(hex, isDark ? "#ffffff" : "#000000", step * 0.07);
  }
  return result;
}

/** Background and text colour for a business's tile. */
export function useTileColors(color: string) {
  const background = visible(color, useStore(dark));
  return { background, color: inkOn(background) };
}

/** Tints the whole page, so menus and dialogs in the top layer match too. */
export function useBrandPage(color: string | undefined) {
  const isDark = useStore(dark);
  useEffect(() => {
    if (!color) return;
    const accent = visible(color, isDark);
    const root = document.documentElement.style;
    root.setProperty("--accent", accent);
    root.setProperty("--accent-ink", inkOn(accent));
    return () => {
      root.removeProperty("--accent");
      root.removeProperty("--accent-ink");
    };
  }, [color, isDark]);
}

export function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N} ]+/gu, "")
    .split(/\s+/)
    .filter((word) => word && !/^(the|and|of|a)$/i.test(word));
  const [first = "?", second] = words;
  return (second ? `${first[0]}${second[0]}` : first.slice(0, 2)).toUpperCase();
}
