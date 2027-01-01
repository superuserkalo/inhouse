import type { Version } from "@shared/types.ts";
import { useState } from "react";
import { call } from "../lib/api.ts";
import { dateTime } from "../lib/format.ts";
import { navigate } from "../lib/router.tsx";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { ConfirmDialog } from "../ui/Dialog.tsx";
import { say } from "../ui/Toasts.tsx";
import { Empty, Row, Rows, Section, useAction } from "./parts.tsx";

export function VersionsTab() {
  const { workspace, snapshot } = useWorkspace();
  const [restoring, setRestoring] = useState<Version | null>(null);
  const { busy, run } = useAction();

  async function restore({ id, number }: Version) {
    const done = await run(id, () => call(workspace.id, "versions.restore", { id }));
    setRestoring(null);
    if (!done) return;
    say(`Version ${number} is in the draft. Look at it, then apply.`);
    navigate(`/w/${workspace.id}`);
  }

  return (
    <Section
      page
      title="Versions"
      text="Every time you apply a draft, a version is kept. Going back changes screens and tables, never your records."
    >
      {snapshot.versions.length ? (
        <Rows>
          {snapshot.versions.map((version) => (
            <Row
              key={version.id}
              title={version.note || `Version ${version.number}`}
              text={`Version ${version.number}, by ${version.by}, ${dateTime(version.createdAt)}`}
            >
              {version.number === snapshot.liveVersion ? (
                <span className="px-2 text-sm font-medium">Live now</span>
              ) : (
                <Button
                  size="s"
                  busy={busy === version.id}
                  aria-label={`Go back to version ${version.number}`}
                  onClick={() => (snapshot.changes.length ? setRestoring(version) : restore(version))}
                >
                  Go back to this
                </Button>
              )}
            </Row>
          ))}
        </Rows>
      ) : (
        <Empty>Your first version appears here after you review and apply the draft.</Empty>
      )}
      {restoring && (
        <ConfirmDialog
          title="Replace your draft?"
          action={`Use version ${restoring.number}`}
          busy={busy !== null}
          onConfirm={() => restore(restoring)}
          onClose={() => setRestoring(null)}
        >
          You have changes that are not applied yet. Going back to version {restoring.number} replaces them.
        </ConfirmDialog>
      )}
    </Section>
  );
}
