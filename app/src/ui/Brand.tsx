import { initials, useTileColors } from "../lib/brand.ts";
import { cx } from "./cx.ts";

export function Wordmark({ className }: { className?: string }) {
  return <span className={cx("font-bold tracking-tighter", className)}>inhouse</span>;
}

const TILE = {
  s: "size-6 rounded-small text-[11px]",
  m: "size-8 rounded-[8px] text-[13px]",
  l: "size-12 rounded-m text-lg",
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
      style={useTileColors(color)}
      className={cx("grid shrink-0 place-items-center font-bold tracking-tight select-none", TILE[size])}
    >
      {initials(name)}
    </span>
  );
}
