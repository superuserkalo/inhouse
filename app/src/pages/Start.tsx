import type { WorkspaceSummary } from "@shared/types.ts";
import { useEffect, useRef, useState } from "react";
import { Composer } from "../chat/Composer.tsx";
import { errorText, meStore, post, refreshMe } from "../lib/api.ts";
import { handOver } from "../lib/handover.ts";
import { navigate } from "../lib/router.tsx";
import { useStore } from "../lib/store.ts";
import { type Draft, NO_DRAFT } from "../lib/workspace.ts";
import { AccountMenu, WorkspaceMenu } from "../shell/menus.tsx";
import { Wordmark } from "../ui/Brand.tsx";

const EXAMPLES = [
  {
    name: "Bike repair shop",
    text: "We are a bike repair shop with three mechanics. Customers drop off bikes, we write a ticket with what needs fixing, order parts, and call them when it is ready. I need to see what is due today, who works on what, and which repairs wait for parts.",
  },
  {
    name: "Cleaning company",
    text: "We clean offices and holiday flats with a team of eight. Every week I plan who goes where and when. I need clients with their addresses and prices, a weekly plan for each cleaner, and a list of finished jobs I still have to invoice.",
  },
  {
    name: "Wedding photographer",
    text: "I photograph about thirty weddings a year. An enquiry becomes a booking with a deposit, then a shoot day, editing and delivery. I want to see every couple, where they are in that process, what they still owe, and my next deadlines.",
  },
  {
    name: "Catering kitchen",
    text: "We cook for company events. Each order has a date, number of guests, a menu, allergies and a delivery address. I need a calendar of orders, a kitchen list of what to cook per day, and the cost and price of each event.",
  },
];

export function Start() {
  const hasOthers = (useStore(meStore)?.workspaces.length ?? 0) > 0;
  const [draft, setDraft] = useState<Draft>(NO_DRAFT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    document.title = "New business – Inhouse";
    input.current?.focus();
  }, []);

  async function start(message: Draft) {
    setBusy(true);
    setError("");
    try {
      const { id } = await post<WorkspaceSummary>("/api/workspaces");
      handOver(id, message);
      await refreshMe();
      navigate(`/w/${id}`);
    } catch (problem) {
      setError(errorText(problem));
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full grid-rows-[auto_1fr]">
      <header className="flex items-center justify-between px-4 py-4">
        {hasOthers ? <WorkspaceMenu /> : <Wordmark className="px-2 text-2xl" />}
        <AccountMenu />
      </header>
      <main className="mx-auto grid w-full max-w-3xl content-center gap-8 px-6 pt-4 pb-32 phone:content-start phone:px-4 phone:pb-10">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight phone:text-3xl">
            Tell us about your business
          </h1>
          <p className="mt-3 max-w-prose text-lg text-muted">
            Describe how you work, paste your website, or add the spreadsheet you run on. You get an app made
            for it.
          </p>
        </div>
        <div className="grid gap-3">
          <Composer
            tall
            inputRef={input}
            draft={draft}
            onDraft={setDraft}
            onSend={start}
            sending={busy}
            label="Tell us about your business"
            placeholder="What do you do, who does the work, and what do you keep track of?"
            sendLabel="Build my app"
          />
          {error && (
            <p role="alert" className="rounded-m bg-danger-soft px-4 py-3 text-danger">
              {error}
            </p>
          )}
        </div>
        <section>
          <h2 className="text-muted">Or start from an example</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map(({ name, text }) => (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={draft.text === text}
                  onClick={() => {
                    setDraft((now) => ({ ...now, text }));
                    input.current?.focus();
                  }}
                  className="h-10 rounded-m bg-raised px-4 font-medium hover:brightness-95 aria-pressed:bg-ink aria-pressed:text-bg phone:h-11 dark:hover:brightness-125"
                >
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
