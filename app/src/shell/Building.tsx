import type { AppInfo, Field, Row, Table, Value } from "@shared/types.ts";
import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { workspaceData } from "../lib/api.ts";
import { count } from "../lib/format.ts";
import { useConversation, useCurrentThread, useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";

/** Whether the assistant works on the app, and the step it is on. */
export function useProgress() {
  const { workspace } = useWorkspace();
  const thread = useCurrentThread();
  const { messages, sending } = useConversation(workspace, thread?.id ?? null);
  const working = sending !== undefined || thread?.status === "running";
  const last = messages.at(-1);
  const steps =
    last?.role === "assistant" ? last.parts.flatMap((part) => (part.type === "step" ? [part] : [])) : [];
  const now = steps.findLast((step) => step.status === "running") ?? steps.at(-1);
  return { working, now: now?.label };
}

/** Fills the app's place until its first screen exists: the app being made, out of what is really there so far. */
export function Building() {
  const { workspace, snapshot } = useWorkspace();
  const { working, now } = useProgress();
  const { app, tables } = snapshot.draft ?? snapshot.live;
  const shown = tables.filter((table) => !table.hidden);

  if (!working && !shown.length) {
    return (
      <div className="on-ground grid h-full content-center justify-items-start gap-6 px-[8%]">
        <div>
          <h2 className="font-display text-4xl">
            Your app will
            <br />
            appear here
          </h2>
          <p className="mt-4 max-w-sm text-lg">
            Tell the assistant what your business does and what you keep track of.
          </p>
        </div>
        <Button kind="primary" onClick={() => workspace.ask(workspace.composer.get().text)}>
          Describe your business
        </Button>
      </div>
    );
  }

  // The assistant names the app and describes the business in the same step, before it makes anything else.
  const named = app.about !== "";
  return (
    <div className="on-ground h-full overflow-y-auto">
      <div className="grid min-h-full grid-rows-[auto_1fr_auto] gap-8 px-[6%] py-10 phone:gap-6 phone:px-5 phone:py-6">
        <header key={named ? app.name : ""} className="arrive">
          <h2 className="font-display text-4xl">
            {working ? (named ? "Making" : "Reading about") : "Almost there:"}
            <br />
            {named ? app.name : "your business"}
          </h2>
          {named && <p className="mt-4 max-w-md text-lg">{app.about}</p>}
        </header>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] content-start gap-3">
          {shown.map((table) => (
            <TableCard key={table.id} table={table} app={app} />
          ))}
        </ul>
        <footer className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
          <p className="flex min-w-0 items-center gap-2 font-semibold">
            {working && <LoaderCircle size={14} className="shrink-0 animate-spin" aria-hidden />}
            {working
              ? (now ?? "Reading what you wrote")
              : "The tables are ready. Ask the assistant for the screens you need."}
          </p>
          {working && (
            <p className="text-muted">
              Usually ready in under a minute. You can leave this page and come back.
            </p>
          )}
        </footer>
      </div>
    </div>
  );
}

const ROWS = 4;

/** One table with its first rows in it, as they arrive. */
function TableCard({ table, app }: { table: Table; app: AppInfo }) {
  const { workspace } = useWorkspace();
  const [found, setFound] = useState<{ rows: Row[]; total: number }>({ rows: [], total: 0 });
  const fields = table.fields
    .filter((field) => !field.hidden && !["link", "longtext", "checkbox", "url"].includes(field.type))
    .slice(0, 3);
  const signature = fields.map(({ id }) => id).join();

  const load = useCallback(() => {
    workspaceData(workspace.id, "draft", { op: "list", table: table.id, limit: ROWS })
      .then((result) => setFound(result as { rows: Row[]; total: number }))
      .catch(() => {});
  }, [workspace, table.id]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: other fields mean other rows
  useEffect(load, [load, signature]);
  useEffect(
    () => workspace.onData((target, tables) => target === "draft" && tables.includes(table.id) && load()),
    [workspace, table.id, load],
  );

  return (
    <li className="brand arrive rounded-[12px] bg-card p-4 text-ink">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="truncate font-display text-xl text-accent-text">{table.name}</h3>
        {found.total > 0 && <span className="shrink-0 text-sm text-muted">{count(found.total, "row")}</span>}
      </div>
      <table className="mt-2 w-full table-fixed text-sm">
        <thead>
          <tr>
            {fields.map((field) => (
              <th key={field.id} scope="col" className="truncate py-1 pr-2 text-left font-normal text-muted">
                {field.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: ROWS }, (_, index) => {
            const row = found.rows[index];
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: four places that fill up
              <tr key={index} className={row ? "arrive" : undefined}>
                {fields.map((field, column) => (
                  <td
                    key={field.id}
                    className={column ? "truncate py-1 pr-2" : "truncate py-1 pr-2 font-semibold"}
                  >
                    {row ? (
                      <Cell field={field} value={row[field.id] ?? null} app={app} />
                    ) : (
                      <span
                        aria-hidden
                        className="my-1 block h-2.5 rounded-full bg-raised"
                        style={{ width: `${[72, 48, 60][(index + column) % 3]}%` }}
                      />
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </li>
  );
}

function Cell({ field, value, app }: { field: Field; value: Value; app: AppInfo }) {
  if (value === null || value === "") return null;
  if (field.type === "choice")
    return <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium">{String(value)}</span>;
  return textOf(field, value, app);
}

function textOf(field: Field, value: string | number | boolean, app: AppInfo) {
  try {
    if (field.type === "money")
      return Number(value).toLocaleString(app.locale, { style: "currency", currency: app.currency });
    if (field.type === "date" || field.type === "datetime")
      return new Date(String(value)).toLocaleDateString(app.locale, { day: "numeric", month: "short" });
  } catch {
    // A locale or currency this browser does not know. The plain value still says enough.
  }
  return String(value);
}
