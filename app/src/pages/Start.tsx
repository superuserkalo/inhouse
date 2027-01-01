import type { WorkspaceSummary } from "@shared/types.ts";
import { useEffect, useRef, useState } from "react";
import { Composer } from "../chat/Composer.tsx";
import { errorText, meStore, post, refreshMe } from "../lib/api.ts";
import { handOver } from "../lib/handover.ts";
import { navigate } from "../lib/router.tsx";
import { useStore } from "../lib/store.ts";
import { type Draft, NO_DRAFT } from "../lib/workspace.ts";
import { AccountMenu, WorkspaceMenu } from "../shell/menus.tsx";
import { Ground } from "./Ground.tsx";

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
    <Ground start={hasOthers ? <WorkspaceMenu /> : undefined} end={<AccountMenu />}>
      <div className="mx-auto grid max-w-3xl gap-6">
        <div>
          <h1 className="font-display text-4xl">Tell us about your business</h1>
          <p className="mt-4 max-w-xl text-lg">
            Describe how you work, paste your website, or add the spreadsheet you run on. You get an app made
            for it.
          </p>
        </div>
        <div className="brand grid gap-3">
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
        <section className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
          <h2 className="mr-2 phone:w-full">Or start from an example</h2>
          <ul className="contents">
            {EXAMPLES.map(({ name, text }) => (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={draft.text === text}
                  onClick={() => {
                    setDraft((now) => ({ ...now, text }));
                    input.current?.focus();
                  }}
                  className="h-8 rounded-m bg-raised px-3 font-semibold hover:bg-accent-soft aria-pressed:bg-accent aria-pressed:text-accent-ink phone:h-11"
                >
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Ground>
  );
}
