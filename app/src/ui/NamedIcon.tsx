import { AppWindow } from "lucide-react";
import { useEffect } from "react";
import { Store, useStore } from "../lib/store.ts";

type Library = typeof import("./all-icons.ts");

const library = new Store<Library | null>(null);
let loading: Promise<void> | undefined;

/** Screens and agents may use any icon, so the full set loads on first use. */
export function useIconLibrary() {
  useEffect(() => {
    if (!loading) loading = import("./all-icons.ts").then(library.set);
  }, []);
  return useStore(library);
}

export function NamedIcon({ name, size = 18 }: { name: string; size?: number }) {
  const icons = useIconLibrary();
  if (!icons) return <span style={{ width: size, height: size }} className="shrink-0" />;
  const Glyph = icons.findIcon(name) ?? AppWindow;
  return <Glyph size={size} className="shrink-0" aria-hidden />;
}
