"use client";

import type { ReactNode } from "react";

/** Makes the copy buttons inside rendered Markdown work. */
export function CopyArea({ children, className }: { children: ReactNode; className?: string }) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only listens for clicks on the real buttons inside
    // biome-ignore lint/a11y/useKeyWithClickEvents: buttons turn key presses into clicks
    <div
      className={className}
      onClick={async (event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-copy]");
        const code = button?.parentElement?.querySelector("code")?.textContent;
        if (!button || !code) return;
        button.textContent = await copy(code);
        window.setTimeout(() => {
          button.textContent = "Copy";
        }, 2000);
      }}
    >
      {children}
    </div>
  );
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return "Copied";
  } catch {
    return "Press Ctrl+C";
  }
}
