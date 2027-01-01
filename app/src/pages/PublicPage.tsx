import type { PublicApp } from "@shared/types.ts";
import { useEffect, useState } from "react";
import { errorText, get, publicData } from "../lib/api.ts";
import { useBrandPage } from "../lib/brand.ts";
import { Link, navigate, useLocation } from "../lib/router.tsx";
import { SOURCE_URL } from "../lib/source.ts";
import { useStore } from "../lib/store.ts";
import { dark } from "../lib/theme.ts";
import { Frame, openAddress } from "../shell/Frame.tsx";
import { Button } from "../ui/Button.tsx";
import { cx } from "../ui/cx.ts";
import { Message } from "./Message.tsx";

/** Screens a business opened to visitors, such as a booking form. Nobody signs in here. */
export function PublicPage({ slug, screen: wanted }: { slug: string; screen?: string }) {
  const [page, setPage] = useState<PublicApp | null>(null);
  const [error, setError] = useState("");
  const [broken, setBroken] = useState(false);
  const { query } = useLocation();
  const isDark = useStore(dark);
  useBrandPage(page?.app.color);

  useEffect(() => {
    get<PublicApp>(`/api/p/${encodeURIComponent(slug)}`)
      .then(setPage)
      .catch((problem) => setError(errorText(problem)));
  }, [slug]);

  const screen = page && (wanted ? page.screens.find(({ id }) => id === wanted) : page.screens[0]);
  useEffect(() => {
    if (page && screen) document.title = `${screen.name} – ${page.app.name}`;
  }, [page, screen]);

  if (error) return <Message title="This page is not available" text={error} />;
  if (!page) return null;
  if (!screen) {
    return (
      <Message
        title="This page is not available"
        text={`${page.app.name} no longer shares a page at this address.`}
      />
    );
  }

  const to = (id: string) => `/p/${slug}/${id}`;

  return (
    <div className="flex h-full flex-col">
      <header className="on-ground flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3">
        <span className="font-display text-xl">{page.app.name}</span>
        {page.screens.length > 1 && (
          <nav aria-label={page.app.name} className="-mx-2.5 flex flex-wrap gap-1 sm:mx-0">
            {page.screens.map(({ id, name }) => (
              <Link
                key={id}
                href={to(id)}
                aria-current={id === screen.id ? "page" : undefined}
                className={cx(
                  "flex h-7 items-center rounded-m px-2.5 font-medium phone:h-11",
                  id === screen.id ? "bg-accent-soft" : "hover-tone",
                )}
              >
                {name}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="min-h-0 flex-1">
        {broken ? (
          <div role="alert" className="grid h-full place-items-center p-6">
            <div className="grid max-w-md justify-items-start gap-4">
              <div>
                <h1 className="font-display text-2xl">This page has a problem</h1>
                <p className="mt-1 text-muted">Try again, or contact {page.app.name} directly.</p>
              </div>
              <Button kind="primary" onClick={() => setBroken(false)}>
                Try again
              </Button>
            </div>
          </div>
        ) : (
          <Frame
            title={screen.name}
            init={{
              app: page.app,
              tables: page.tables,
              screens: page.screens.map(({ id, name, icon }) => ({ id, name, icon })),
              screen: { id: screen.id, compiled: screen.compiled },
              params: query,
              me: { name: "", role: "public" },
              dark: isDark,
            }}
            request={(request) => publicData(slug, request)}
            onEvent={(event) => {
              if (event.type === "navigate") {
                const params = new URLSearchParams(event.params).toString();
                navigate(`${to(event.screen)}${params && `?${params}`}`);
              } else if (event.type === "open") openAddress(event.href);
              else if (event.type === "error") setBroken(true);
            }}
          />
        )}
      </main>
      <footer className="px-5 py-2 text-center text-sm text-muted">
        Made with{" "}
        <a
          href={SOURCE_URL}
          target="_blank"
          rel="noreferrer"
          className="font-semibold underline underline-offset-2"
        >
          Inhouse
        </a>
      </footer>
    </div>
  );
}
