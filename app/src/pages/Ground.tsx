import type { ReactNode } from "react";
import { Wordmark } from "../ui/Brand.tsx";

/** A page in full colour: the start, signing in, and everything that only says one thing. */
export function Ground({
  start,
  end,
  children,
}: {
  /** In place of the wordmark. */
  start?: ReactNode;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="on-ground grid min-h-full grid-rows-[auto_1fr] px-8 pt-6 pb-10 phone:px-5 phone:pt-4">
      <header className="flex h-9 items-center justify-between phone:h-11">
        {start ?? <Wordmark className="text-[1.75rem]" />}
        {end}
      </header>
      <main className="w-full content-center py-8 phone:content-start">{children}</main>
    </div>
  );
}
