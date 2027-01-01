import type { Activity } from "@shared/types.ts";
import { useEffect, useState } from "react";
import { call } from "../lib/api.ts";
import { dateTime } from "../lib/format.ts";
import { Link } from "../lib/router.tsx";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { Empty, Section, useAction } from "./parts.tsx";

export function ActivityTab() {
  const { workspace, snapshot } = useWorkspace();
  const [entries, setEntries] = useState<Activity[] | null>(null);
  const [ended, setEnded] = useState(false);
  const { busy, run } = useAction();

  const load = (before?: number) =>
    run("load", async () => {
      const more = await call(workspace.id, "activity.list", { before });
      setEnded(more.length === 0);
      setEntries((now) => (before ? [...(now ?? []), ...more] : more));
    });

  // biome-ignore lint/correctness/useExhaustiveDependencies: loads once per business
  useEffect(() => void load(), [workspace]);

  return (
    <Section page title="Activity" text="Applied versions, approvals and routine runs, newest first.">
      {entries?.length === 0 && <Empty>Nothing has happened yet.</Empty>}
      {entries && entries.length > 0 && (
        <ol className="grid gap-4">
          {entries.map(({ id, at, by, text, threadId }) => (
            <li key={id} className="grid grid-cols-[10rem_1fr] gap-4 phone:grid-cols-1 phone:gap-0">
              <time dateTime={new Date(at).toISOString()} className="text-muted tabular-nums">
                {dateTime(at)}
              </time>
              <div>
                <p className="[overflow-wrap:anywhere]">{text}</p>
                <p className="text-sm text-muted">
                  {by}
                  {threadId && snapshot.threads.some((thread) => thread.id === threadId) && (
                    <>
                      .{" "}
                      <Link
                        href={`/w/${workspace.id}?thread=${threadId}`}
                        className="text-ink underline underline-offset-2"
                      >
                        Open chat
                      </Link>
                    </>
                  )}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {entries && entries.length > 0 && !ended && (
        <Button className="justify-self-start" busy={busy !== null} onClick={() => load(entries.at(-1)?.at)}>
          Show earlier
        </Button>
      )}
    </Section>
  );
}
