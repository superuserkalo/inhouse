import type { CSSProperties } from "react";
import { initials } from "../lib/brand.ts";
import { cx } from "./cx.ts";

export function Wordmark({ className }: { className?: string }) {
  return <span className={cx("font-display leading-none tracking-[-0.05em]!", className)}>inhouse</span>;
}

/** Inhouse itself, next to the businesses it works for. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="9" className="fill-accent" />
      <path
        className="fill-accent-ink"
        d="M7 15.4 15.2 7.2v8.2zM25 15.4 16.8 7.2v8.2zM7 17h8.2v8H7zM16.8 17H25v8h-8.2z"
      />
    </svg>
  );
}

const TILE = {
  s: "size-5 rounded-small text-[9px]",
  m: "size-6 rounded-[7px] text-[10px]",
  l: "size-9 rounded-[10px] text-[13px]",
};

/** The business's initials on its own colour. */
export function AppTile({
  name,
  color,
  size = "m",
}: {
  name: string;
  color: string;
  size?: keyof typeof TILE;
}) {
  return (
    <span
      aria-hidden
      style={{ "--brand": color } as CSSProperties}
      className={cx(
        "tile grid shrink-0 place-items-center font-bold tracking-normal select-none",
        TILE[size],
      )}
    >
      {initials(name)}
    </span>
  );
}
