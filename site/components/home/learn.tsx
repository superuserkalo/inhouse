"use client";

import { type ReactNode, useEffect, useRef } from "react";

const HASH = "#learn";

/** The sheet behind "Learn more". It has its own address, so the back button closes it. */
export function Learn({ children, onChange }: { children: ReactNode; onChange: (open: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  /** Whether the sheet was opened from this page, so that going back stays on it. */
  const opened = useRef(false);

  useEffect(() => {
    const follow = (event?: HashChangeEvent) => {
      const open = location.hash === HASH;
      if (open === dialog.current?.open) return;
      if (open) {
        opened.current = Boolean(event);
        dialog.current?.showModal();
        dialog.current?.querySelector(".sheet")?.scrollTo(0, 0);
      } else {
        dialog.current?.close();
        document.querySelector<HTMLElement>(`[href="${HASH}"]`)?.focus({ preventScroll: true });
      }
      onChange(open);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [onChange]);

  const close = () => {
    if (opened.current) history.back();
    else {
      history.replaceState(history.state, "", location.pathname);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  };

  return (
    <dialog
      ref={dialog}
      id="learn"
      className="learn"
      aria-labelledby="learn-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <button type="button" className="button learn-close" onClick={close}>
        Close
      </button>
      {/* Focused on opening, so the arrow keys scroll right away. */}
      {/* biome-ignore lint/a11y/noAutofocus: this is the start of a dialog */}
      <div className="sheet" tabIndex={-1} autoFocus>
        {children}
      </div>
    </dialog>
  );
}
