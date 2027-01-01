export interface Toast {
  id: number;
  text: string;
  tone: "normal" | "danger";
}

let toasts: Toast[] = [];
let lastId = 0;
const listeners = new Set<() => void>();

function set(next: Toast[]) {
  toasts = next;
  for (const listener of listeners) listener();
}

export const toastStore = {
  get: () => toasts,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  dismiss: (id: number) => set(toasts.filter((t) => t.id !== id)),
  clear: () => set([]),
};

/** Shows a short message that goes away by itself. */
export function toast(text: unknown, options?: { tone?: "normal" | "danger" } | string) {
  const tone = (typeof options === "string" ? options : options?.tone) as string | undefined;
  const id = ++lastId;
  const entry: Toast = {
    id,
    text: String(text ?? ""),
    tone: tone === "danger" || tone === "error" ? "danger" : "normal",
  };
  if (!entry.text || toasts.some((t) => t.text === entry.text)) return;
  set([...toasts.slice(-2), entry]);
  window.setTimeout(() => toastStore.dismiss(id), entry.tone === "danger" ? 8000 : 4000);
}
// Called like other toast libraries: toast.success("Saved").
toast.success = (text: unknown) => toast(text);
toast.error = (text: unknown) => toast(text, { tone: "danger" });
