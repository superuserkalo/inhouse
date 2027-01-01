import { type ReactNode, useEffect, useMemo } from "react";
import { meStore, refreshMe } from "../lib/api.ts";
import { useBrandPage } from "../lib/brand.ts";
import { navigate } from "../lib/router.tsx";
import { useStore } from "../lib/store.ts";
import { useWorkspaceConnection, type Workspace, WorkspaceContext } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { Message } from "./Message.tsx";

/** Opens the workspace and waits for its first snapshot before showing anything inside. */
export function WorkspaceGate({ id, children }: { id: string; children: ReactNode }) {
  const known = useStore(meStore)?.workspaces.some((workspace) => workspace.id === id);
  if (!known) {
    return (
      <Message
        title="You cannot open this business"
        text="It may have been deleted, or you are not on its team. Ask someone there for an invite link."
      >
        <Button kind="primary" onClick={() => navigate("/")}>
          Go to your business
        </Button>
      </Message>
    );
  }
  return <Connected id={id}>{children}</Connected>;
}

function Connected({ id, children }: { id: string; children: ReactNode }) {
  const workspace = useWorkspaceConnection(id);
  return workspace && <Ready workspace={workspace}>{children}</Ready>;
}

function Ready({ workspace, children }: { workspace: Workspace; children: ReactNode }) {
  const snapshot = useStore(workspace.snapshot);
  const connection = useStore(workspace.connection);
  const value = useMemo(() => snapshot && { workspace, snapshot }, [workspace, snapshot]);
  useBrandPage((snapshot?.draft ?? snapshot?.live)?.app.color);

  useEffect(() => localStorage.setItem("workspace", workspace.id), [workspace]);

  useEffect(() => {
    if (connection === "open" || connection === "connecting") return;
    refreshMe()
      .then(() => connection === "deleted" && navigate("/", { replace: true }))
      .catch(() => null);
  }, [connection]);

  if (!value) {
    return (
      <p role="status" className="grid h-full place-items-center bg-wash text-muted">
        Opening your app
      </p>
    );
  }
  return <WorkspaceContext value={value}>{children}</WorkspaceContext>;
}

export function ReconnectingNote({ workspace }: { workspace: Workspace }) {
  const connection = useStore(workspace.connection);
  return (
    <span role="status" className="text-sm text-muted">
      {connection === "reconnecting" && "Reconnecting"}
    </span>
  );
}
