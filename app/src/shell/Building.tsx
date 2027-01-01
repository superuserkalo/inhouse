import type { Table } from "@shared/types.ts";
import { LoaderCircle } from "lucide-react";
import { useConversation, useCurrentThread, useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";

/** Fills the app's place until its first screen exists, with what is really there so far. */
export function Building() {
  const { workspace, snapshot } = useWorkspace();
  const thread = useCurrentThread();
  const { messages, sending } = useConversation(workspace, thread?.id ?? null);
  const working = sending !== undefined || thread?.status === "running";
  const tables = snapshot.draft?.tables ?? [];
  const steps = messages.at(-1)?.parts.flatMap((part) => (part.type === "step" ? [part] : [])) ?? [];
  const now = steps.findLast((step) => step.status === "running") ?? steps.at(-1);

  if (!working && !tables.length) {
    return (
      <div className="grid h-full place-items-center p-6">
        <div className="max-w-sm text-center">
          <h2 className="text-xl font-semibold">Your app will appear here</h2>
          <p className="mt-2 mb-5 text-muted">
            Tell the assistant what your business does and what you keep track of.
          </p>
          <Button kind="primary" onClick={() => workspace.ask(workspace.composer.get().text)}>
            Describe your business
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-3xl gap-8 px-6 py-12 phone:py-6">
        <header>
          <h2 className="text-2xl font-semibold tracking-tight">
            {working ? "Building your app" : "The first screens are still missing"}
          </h2>
          <p className="mt-2 flex items-center gap-2 text-muted">
            {working && <LoaderCircle size={16} className="shrink-0 animate-spin" aria-hidden />}
            {working
              ? (now?.label ?? "Reading what you wrote")
              : "Your tables are ready. Ask the assistant to build the screens you need."}
          </p>
        </header>
        {tables.length > 0 && (
          <section>
            <h3 className="font-semibold">What it will keep track of</h3>
            <ul className="mt-3 grid grid-cols-2 gap-3 phone:grid-cols-1">
              {tables.map((table) => (
                <TableCard key={table.id} table={table} />
              ))}
            </ul>
          </section>
        )}
        {working && !tables.length && (
          <p className="max-w-prose text-muted">
            First the assistant decides what to keep track of, then it builds a screen for each job. This
            takes a few minutes. You can leave this page open and come back.
          </p>
        )}
      </div>
    </div>
  );
}

function TableCard({ table }: { table: Table }) {
  const fields = table.fields.filter((field) => !field.hidden);
  return (
    <li className="rounded-m bg-surface p-4">
      <h4 className="font-medium">{table.name}</h4>
      <p className="mt-1 text-sm text-muted">{fields.map((field) => field.name).join(", ")}</p>
    </li>
  );
}
