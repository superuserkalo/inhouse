import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { Button, IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";

interface Props {
  title: string;
  onClose: () => void;
  /** `side` slides over the right edge, `center` sits in the middle. */
  place?: "center" | "side";
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/** Mount it to open it. The browser handles focus, Escape and the page behind. */
export function Dialog({ title, onClose, place = "center", children, footer, className }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    const before = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => event.target === event.currentTarget && onClose()}
      className={cx(
        "bg-transparent text-ink",
        place === "center"
          ? "m-auto w-full max-w-lg p-4 phone:mb-0 phone:max-w-none phone:p-0"
          : "my-0 mr-0 ml-auto h-dvh max-h-none w-full max-w-md p-2 phone:max-w-none phone:p-0",
      )}
    >
      <div
        className={cx(
          "in-panel flex flex-col rounded-panel bg-surface shadow-float",
          place === "center" ? "max-h-[calc(100dvh-4rem)] phone:rounded-b-none" : "h-full phone:rounded-none",
          className,
        )}
      >
        <header className="flex items-center justify-between gap-4 pt-4 pr-3 pl-6 phone:pl-5">
          <h2 id={id} className="text-lg font-semibold">
            {title}
          </h2>
          <IconButton label="Close" icon={X} onClick={onClose} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-3 pb-6 phone:px-5">{children}</div>
        {footer && (
          <footer className="flex flex-wrap justify-end gap-2 px-6 pt-2 pb-6 phone:px-5 phone:pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}

export function ConfirmDialog({
  title,
  children,
  action,
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  action: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="danger" busy={busy} onClick={onConfirm}>
            {action}
          </Button>
        </>
      }
    >
      <div className="text-muted">{children}</div>
    </Dialog>
  );
}
