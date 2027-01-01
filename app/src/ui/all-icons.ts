import * as lucide from "lucide-react";

type Glyph = lucide.LucideIcon;

const pascal = (name: string) =>
  name.replace(/(^|-)(\w)/g, (_, _dash, letter: string) => letter.toUpperCase());

/** Also finds former names, such as "home" for "house". */
export const findIcon = (name: string): Glyph | undefined =>
  (lucide as unknown as Record<string, Glyph>)[`${pascal(name)}Icon`];

export const iconNames = Object.keys(lucide.icons).map((name) =>
  name
    .replace(/([a-z])([A-Z0-9])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .toLowerCase(),
);
