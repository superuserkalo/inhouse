import { type ReactNode, useEffect } from "react";

/** A whole page that says one thing and offers the next step. */
export function Message({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} – Inhouse`;
  }, [title]);
  return (
    <main className="grid min-h-full place-items-center p-6">
      <div className="grid max-w-md justify-items-start gap-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-muted">{text}</p>
        </div>
        {children}
      </div>
    </main>
  );
}
