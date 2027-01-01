import { type ReactNode, useState } from "react";
import { cx } from "../ui/cx.ts";
import { sayError } from "../ui/Toasts.tsx";

/** One topic on a settings page: what it is, its action, and its content. */
export function Section({
  title,
  text,
  action,
  children,
  page,
}: {
  title: string;
  text?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  /** The first topic carries the title of the whole page. */
  page?: boolean;
}) {
  return (
    <section className={cx("grid", page ? "gap-5" : "gap-3")}>
      <div className="flex items-start justify-between gap-4 phone:flex-col">
        <div>
          {page ? (
            <h1 className="font-display text-2xl text-accent-text">{title}</h1>
          ) : (
            <h2 className="font-display text-[1.0625rem]">{title}</h2>
          )}
          {text && <p className={cx("max-w-prose text-muted", page ? "mt-1.5" : "mt-0.5")}>{text}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return <ul className="grid gap-1">{children}</ul>;
}

export function Row({
  start,
  title,
  text,
  children,
  className,
}: {
  start?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <li
      className={cx(
        "flex items-center gap-3 rounded-[10px] bg-surface py-2 pr-2 pl-3.5 phone:flex-wrap [&_select]:bg-card dark:[&_select]:bg-raised",
        className,
      )}
    >
      {start}
      <div className="min-w-0 flex-1 phone:basis-2/3">
        <div className="font-semibold [overflow-wrap:anywhere]">{title}</div>
        {text && <div className="text-sm text-muted [overflow-wrap:anywhere]">{text}</div>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-1 phone:flex-wrap">{children}</div>}
    </li>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-[10px] bg-surface px-4 py-6 text-center text-muted">{children}</p>
);

export const DemoNote = () => (
  <p className="rounded-[10px] bg-warn-soft px-3.5 py-2.5 text-warn">
    This is switched off in the demo. In your own copy you can use everything on this page.
  </p>
);

/** Runs one action at a time and reports when it fails. Resolves to whether it worked. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  async function run(name: string, work: () => Promise<unknown>) {
    setBusy(name);
    try {
      await work();
      return true;
    } catch (error) {
      sayError(error);
      return false;
    } finally {
      setBusy(null);
    }
  }
  return { busy, run };
}
