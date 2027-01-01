import type { Part } from "@shared/types.ts";
import { Check, ChevronRight, CircleAlert, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { count } from "../lib/format.ts";
import { cx } from "../ui/cx.ts";

export type Step = Extract<Part, { type: "step" }>;

const ICON = {
  running: <LoaderCircle size={13} className="mt-[2px] shrink-0 animate-spin" aria-label="Working on it" />,
  done: <Check size={13} className="mt-[2px] shrink-0" aria-label="Done" />,
  failed: <CircleAlert size={13} className="mt-[2px] shrink-0 text-warn" aria-label="Did not work" />,
};

/** What the assistant did, as one quiet line: the step it is on, or how many there were. Opens to show them all. */
export function Steps({ steps, running }: { steps: Step[]; running: boolean }) {
  const [open, setOpen] = useState(false);
  const now = running ? steps.at(-1) : undefined;

  return (
    <div className="grid gap-1.5 px-3 text-sm text-muted">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="group flex min-h-6 min-w-0 items-center gap-1.5 justify-self-start rounded-small text-left hover:text-ink phone:min-h-11"
      >
        {now?.status === "running" ? (
          <LoaderCircle size={13} className="shrink-0 animate-spin text-accent-text" aria-hidden />
        ) : null}
        <span className={cx("truncate", now && "text-ink")}>
          {now?.label ?? `Worked through ${count(steps.length, "step")}`}
        </span>
        {now && steps.length > 1 && <span className="shrink-0 tabular-nums">step {steps.length}</span>}
        <ChevronRight size={13} className={cx("shrink-0", open && "rotate-90")} aria-hidden />
      </button>
      {open && (
        <ol className="grid gap-1 pb-1">
          {steps.map((step) => (
            <li key={step.id} className={cx("flex gap-1.5", step.status === "running" && "text-ink")}>
              {ICON[step.status]}
              <span className="min-w-0">
                {step.label}
                {step.detail && (
                  <span className="block text-muted [overflow-wrap:anywhere]">{step.detail}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
