import { type ReactNode, useEffect } from "react";
import { Ground } from "./Ground.tsx";

/** A whole page that says one thing and offers the next step. */
export function Message({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} – Inhouse`;
  }, [title]);
  return (
    <Ground>
      <div className="grid max-w-xl justify-items-start gap-6">
        <div>
          <h1 className="font-display text-4xl">{title}</h1>
          <p className="mt-4 max-w-md text-lg">{text}</p>
        </div>
        {children}
      </div>
    </Ground>
  );
}
