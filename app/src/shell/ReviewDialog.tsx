import type { Change } from "@shared/types.ts";
import { TriangleAlert } from "lucide-react";
import { type FormEvent, useState } from "react";
import { call, refreshMe } from "../lib/api.ts";
import { drawIcons } from "../lib/icon-png.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { TextField } from "../ui/Field.tsx";
import { say, sayError } from "../ui/Toasts.tsx";

const KINDS: { kind: Change["kind"]; title: string }[] = [
  { kind: "added", title: "New" },
  { kind: "changed", title: "Changed" },
  { kind: "removed", title: "Removed" },
];

const WHAT: Record<Change["what"], string> = {
  app: "Business details",
  table: "Tables",
  field: "Fields",
  screen: "Screens",
  rows: "Records",
};
const ORDER: Change["what"][] = ["screen", "table", "field", "rows", "app"];

export function ReviewDialog({ onClose }: { onClose: () => void }) {
  const { workspace, snapshot } = useWorkspace();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"apply" | "discard" | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const { changes, draft, live, liveVersion } = snapshot;
  const warnings = changes.filter((change) => change.warning);
  const working = snapshot.threads.some((thread) => thread.status === "running");

  async function apply(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy("apply");
    try {
      const version = await call(workspace.id, "draft.apply", { note: note.trim() || undefined });
      if (!liveVersion || draft.app.name !== live.app.name || draft.app.color !== live.app.color) {
        await drawIcons(draft.app)
          .then((icons) => call(workspace.id, "icon.save", icons))
          .catch(sayError);
      }
      await refreshMe().catch(() => null);
      onClose();
      say(
        `Version ${version.number} is live for your team.`,
        <ButtonLink href={`/a/${workspace.id}`} size="s" className="bg-accent-ink! text-accent!">
          Open the app
        </ButtonLink>,
      );
    } catch (error) {
      sayError(error);
      setBusy(null);
    }
  }

  async function discard() {
    setBusy("discard");
    try {
      await call(workspace.id, "draft.discard", {});
      onClose();
      say("The draft was discarded. Nothing changed for your team.");
    } catch (error) {
      sayError(error);
      setBusy(null);
    }
  }

  return (
    <Dialog
      title="Review and apply"
      place="side"
      onClose={onClose}
      footer={
        discarding ? (
          <div className="grid w-full gap-3 rounded-m bg-danger-soft p-4">
            <p className="text-danger">
              Everything listed above will be thrown away, including records you only tried out. This cannot
              be undone.
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setDiscarding(false)}>Keep the draft</Button>
              <Button kind="danger" busy={busy === "discard"} onClick={discard} className="bg-card!">
                Discard it
              </Button>
            </div>
          </div>
        ) : (
          <>
            <Button
              kind="quiet"
              disabled={working || busy !== null}
              onClick={() => setDiscarding(true)}
              className="mr-auto"
            >
              Discard draft
            </Button>
            <Button
              kind="primary"
              type="submit"
              form="apply"
              busy={busy === "apply"}
              disabled={working || !changes.length}
            >
              Apply
            </Button>
          </>
        )
      }
    >
      <form id="apply" onSubmit={apply} className="grid gap-5">
        <p className="text-muted">
          {working
            ? "The assistant is still working. You can apply when it is finished."
            : "Applying makes this live for everyone on your team. You can go back to any earlier version."}
        </p>

        {warnings.length > 0 && (
          <section className="grid gap-1.5 rounded-m bg-warn-soft p-3.5 text-warn">
            <h3 className="flex items-center gap-2 font-semibold">
              <TriangleAlert size={15} aria-hidden /> Visible outside your team
            </h3>
            <ul className="grid gap-1">
              {warnings.map((change) => (
                <li key={change.label + change.warning}>{change.warning}</li>
              ))}
            </ul>
          </section>
        )}

        {KINDS.map(({ kind, title }) => (
          <Group key={kind} title={title} changes={changes.filter((change) => change.kind === kind)} />
        ))}

        <TextField
          label="Note for the version list (optional)"
          placeholder="For example: added the weekly schedule"
          maxLength={200}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </form>
    </Dialog>
  );
}

function Group({ title, changes }: { title: string; changes: Change[] }) {
  if (!changes.length) return null;
  return (
    <section className="rounded-[10px] bg-surface p-3.5 dark:bg-raised">
      <h3 className="font-semibold">{title}</h3>
      <dl className="mt-2 grid gap-2">
        {ORDER.map((what) => {
          const some = changes.filter((change) => change.what === what);
          return some.length ? (
            <div key={what} className="grid grid-cols-[7rem_1fr] gap-3">
              <dt className="text-muted">{WHAT[what]}</dt>
              <dd>
                <ul className="grid gap-1">
                  {some.map((change) => (
                    <li key={change.label} className="[overflow-wrap:anywhere]">
                      {change.label}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ) : null;
        })}
      </dl>
    </section>
  );
}
