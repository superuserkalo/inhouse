import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { Store, useStore } from "./store.ts";

const here = () => window.location.pathname + window.location.search;
const location = new Store(here());
window.addEventListener("popstate", () => location.set(here()));

export function navigate(to: string, options: { replace?: boolean } = {}) {
  if (to === here()) return;
  if (options.replace) window.history.replaceState(null, "", to);
  else window.history.pushState(null, "", to);
  location.set(here());
}

export function useLocation() {
  const url = new URL(useStore(location), window.location.origin);
  return { path: url.pathname, query: Object.fromEntries(url.searchParams) };
}

/** Matches "/w/:id/settings/:tab?" and returns the named parts, decoded. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const source = pattern.replace(/\/:(\w+)\?/g, "(?:/(?<$1>[^/]+))?").replace(/:(\w+)/g, "(?<$1>[^/]+)");
  const groups = new RegExp(`^${source}/?$`).exec(path)?.groups;
  const found = new RegExp(`^${source}/?$`).test(path);
  if (!found) return null;
  return Object.fromEntries(
    Object.entries(groups ?? {})
      .filter(([, value]) => value)
      .map(([key, value]) => [key, decodeURIComponent(value)]),
  );
}

export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
      return;
    event.preventDefault();
    navigate(href);
  }
  return <a href={href} onClick={follow} {...rest} />;
}
