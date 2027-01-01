import type { Table } from "@shared/types.ts";

/** Steps of the business's own colour, from light to dark and then to its neighbours. See kit.css. */
const STEPS = ["c", "b", "a", "d", "e", "f"] as const;
export type Tone =
  | (typeof STEPS)[number]
  | "neutral"
  | "green"
  | "amber"
  | "red"
  | "blue"
  | "violet"
  | "teal"
  | "orange"
  | "pink";

/** Hands the business's colour to the style sheet, which makes every step from it. */
export function applyTheme(color: string, dark: boolean) {
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) root.style.setProperty("--brand", color);
  else root.style.removeProperty("--brand");
}

/* A choice value keeps one colour everywhere: table, board, calendar, badge and chart. Words that mean
   good, careful or bad get green, amber or red, everything else a step of the business's own colour. */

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
      rest.forEach((key, i) => {
        const tone = STEPS.find((t) => !used.has(t)) ?? (STEPS[i % STEPS.length] as Tone);
        used.add(tone);
        tones.set(key, tone);
      });
    }
  }
}

/** Gives each of a few different words its own step. Empty when there are too many to tell apart. */
export const assignSteps = (words: string[]): Map<string, Tone> =>
  new Map(words.length > STEPS.length ? [] : words.map((word, i) => [word, STEPS[i] as Tone]));

export const isKnownChoice = (value: unknown) => tones.has(keyOf(value));

export function toneOf(value: unknown): Tone {
  const key = keyOf(value);
  const known = tones.get(key) ?? MEANING.find(([words]) => words.test(key))?.[1];
  if (known) return known;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return STEPS[Math.abs(hash) % STEPS.length] as Tone;
}
