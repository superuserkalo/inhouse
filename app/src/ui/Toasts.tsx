import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { errorText } from "../lib/api.ts";
import { Store, useStore } from "../lib/store.ts";
import { cx } from "./cx.ts";

interface Toast {
  id: number;
  text: string;
  failed: boolean;
  action?: ReactNode;
}

const toasts = new Store<Toast[]>([]);
let next = 0;

const remove = (id: number) => toasts.set(toasts.get().filter((toast) => toast.id !== id));
const add = (toast: Omit<Toast, "id">) => toasts.set([...toasts.get().slice(-2), { id: next++, ...toast }]);

export const say = (text: string, action?: ReactNode) => add({ text, action, failed: false });
export const sayError = (error: unknown) => add({ text: errorText(error), failed: true });

export function Toasts() {
  const shown = useStore(toasts);
  const region = useRef<HTMLDivElement>(null);

  // Showing it again moves it above any dialog opened since.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs for every new message
  useEffect(() => {
    region.current?.hidePopover();
    region.current?.showPopover();
  }, [shown]);

  return (
    <div
      aria-live="polite"
      popover="manual"
      ref={region}
      className="pointer-events-none fixed inset-auto bottom-5 left-1/2 m-0 grid w-full max-w-md -translate-x-1/2 gap-2 overflow-visible bg-transparent px-4 phone:bottom-20"
    >
      {shown.map((toast) => (
        <ToastView key={toast.id} toast={toast} />
      ))}
    </div>
  );
}

function ToastView({ toast }: { toast: Toast }) {
  useEffect(() => {
    const timer = setTimeout(() => remove(toast.id), toast.failed ? 10_000 : 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div
      role={toast.failed ? "alert" : undefined}
      className={cx(
        "pointer-events-auto flex min-h-10 items-center gap-2 rounded-[10px] py-1 pr-1 pl-3.5 shadow-float",
        toast.failed ? "bg-danger-soft text-danger" : "bg-accent text-accent-ink",
      )}
    >
      <span className="flex-1">{toast.text}</span>
      {toast.action}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => remove(toast.id)}
        className="grid size-8 place-items-center rounded-small opacity-70 hover:opacity-100 focus-visible:outline-current phone:size-11"
      >
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}
