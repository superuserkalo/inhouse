import type { Part } from "@shared/types.ts";
import { Check, ChevronRight, CircleAlert, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { count } from "../lib/format.ts";
import { cx } from "../ui/cx.ts";

export type Step = Extract<Part, { type: "step" }>;

const RECENT = 5;

const ICON = {
  running: <LoaderCircle size={15} className="mt-[3px] shrink-0 animate-spin" aria-label="Working on it" />,
  done: <Check size={15} className="mt-[3px] shrink-0" aria-label="Done" />,
  failed: <CircleAlert size={15} className="mt-[3px] shrink-0 text-warn" aria-label="Did not work" />,
};

export function Steps({ steps, running }: { steps: Step[]; running: boolean }) {
  const [open, setOpen] = useState(false);
  const hidden = running ? Math.max(0, steps.length - RECENT) : steps.length;
  const shown = open ? steps : steps.slice(hidden);
  const summary = running
    ? `${count(hidden, "earlier step")}`
    : `Worked through ${count(steps.length, "step")}`;

  return (
    <div className="grid gap-1 text-sm text-muted">
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="-my-1 flex min-h-8 items-center gap-2 justify-self-start rounded-small text-left hover:text-ink phone:min-h-11"
        >
          <ChevronRight size={15} className={cx("shrink-0", open && "rotate-90")} aria-hidden />
          {summary}
        </button>
      )}
      {shown.length > 0 && (
        <ol className="grid gap-1.5">
          {shown.map((step) => (
            <li key={step.id} className={cx("flex gap-2", step.status === "running" && "text-ink")}>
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
