import { inkOn } from "@shared/color.ts";
import type { Table } from "@shared/types.ts";

export const TONES = [
  "neutral",
  "blue",
  "violet",
  "teal",
  "orange",
  "pink",
  "amber",
  "green",
  "red",
] as const;
export type Tone = (typeof TONES)[number];

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => {
  const digits = hex.replace("#", "");
  const full = digits.length === 3 ? [...digits].map((c) => c + c).join("") : digits.padEnd(6, "0");
  const n = Number.parseInt(full.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: Rgb, b: Rgb) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const mix = (a: Rgb, b: Rgb, amount: number): Rgb =>
  a.map((v, i) => Math.round(v + ((b[i] as number) - v) * amount)) as Rgb;

const toHsl = ([r, g, b]: Rgb): Rgb => {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const [high, low] = [Math.max(x, y, z), Math.min(x, y, z)];
  const light = (high + low) / 2;
  const d = high - low;
  if (!d) return [0, 0, light];
  const hue = high === x ? ((y - z) / d + 6) % 6 : high === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [hue * 60, d / (1 - Math.abs(2 * light - 1)), light];
};

const fromHsl = ([h, s, l]: Rgb): Rgb =>
  [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  }) as Rgb;

/** The business colour, made lighter or darker only as far as it takes to read as text on every surface. */
function readable(hex: string, dark: boolean): string {
  const accent = toRgb(hex);
  const [hue, saturation, light] = toHsl(accent);
  const surfaces = (dark ? ["#0f1411", "#171f1a", "#232d27"] : ["#f2f5f1", "#ffffff", "#e6ebe5"]).map(toRgb);
  const soft = mix(surfaces[1] as Rgb, accent, dark ? 0.26 : 0.12);
  for (let l = light; l >= 0 && l <= 1; l += dark ? 0.02 : -0.02) {
    const candidate = l === light ? accent : fromHsl([hue, Math.min(saturation, dark ? 0.72 : 1), l]);
    if ([...surfaces, soft].every((surface) => contrast(candidate, surface) >= 4.6))
      return `rgb(${candidate.join(" ")})`;
  }
  return dark ? "#ffffff" : "#14201a";
}

export function applyTheme(color: string, dark: boolean) {
  const accent = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : "#0b6e3e";
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-ink", inkOn(accent));
  root.style.setProperty("--accent-text", readable(accent, dark));
}

/* A choice value keeps one colour everywhere: table, board, calendar, badge and chart. Words with an obvious
   meaning get the colour people expect, the rest take the next unused one in order. */

const MEANING: [RegExp, Tone][] = [
  [
    /\b(unpaid|not paid|waiting|awaiting|pending|on hold|hold|paused|due|to do|medium|low stock|review|maybe)\b/,
    "amber",
  ],
  [
    /\b(overdue|late|cancell?ed|lost|rejected|declined|failed|urgent|high|no.?show|out of stock|expired|blocked|refused|problem|broken)\b/,
    "red",
  ],
  [/\b(draft|archived|closed|inactive|none|n\/a|low|collected|not started|other|old)\b/, "neutral"],
  [
    /\b(done|completed?|paid|active|approved|confirmed|won|delivered|ready|in stock|yes|accepted|finished|resolved|signed|available)\b/,
    "green",
  ],
  [/\b(new|open|booked|scheduled|sent|planned|in progress|doing|started|normal)\b/, "blue"],
];

let tones = new Map<string, Tone>();
const keyOf = (value: unknown) => String(value).trim().toLowerCase();

export function assignTones(tables: Table[]) {
  tones = new Map();
  for (const table of tables) {
    for (const field of table.fields) {
      if (field.type !== "choice") continue;
      const used = new Set<Tone>();
      const rest: string[] = [];
      for (const option of field.options ?? []) {
        const key = keyOf(option);
        const known = tones.get(key) ?? MEANING.find(([words]) => words.test(key))?.[1];
        if (known && !used.has(known)) {
          used.add(known);
          tones.set(key, known);
        } else if (!tones.has(key)) rest.push(key);
      }
      const order = ["blue", "violet", "teal", "orange", "pink", "amber"] as Tone[];
      rest.forEach((key, i) => {
        const tone = order.find((t) => !used.has(t)) ?? (order[i % order.length] as Tone);
        used.add(tone);
        tones.set(key, tone);
      });
    }
  }
}

export const isKnownChoice = (value: unknown) => tones.has(keyOf(value));

export function toneOf(value: unknown): Tone {
  const key = keyOf(value);
  const known = tones.get(key) ?? MEANING.find(([words]) => words.test(key))?.[1];
  if (known) return known;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return (["blue", "violet", "teal", "orange", "pink"] as Tone[])[Math.abs(hash) % 5] as Tone;
}
