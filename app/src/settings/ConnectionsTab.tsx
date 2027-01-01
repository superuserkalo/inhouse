import type { Connection } from "@shared/types.ts";
import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { call } from "../lib/api.ts";
import { count } from "../lib/format.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Segmented, TextField } from "../ui/Field.tsx";
import { DemoNote, Empty, Row, Rows, Section, useAction } from "./parts.tsx";

interface Input {
  id?: string;
  name: string;
  kind: Connection["kind"];
  url: string;
  header: string;
  hasKey: boolean;
}

const BLANK: Input = { name: "", kind: "mcp", url: "", header: "Authorization", hasKey: false };

function statusOf({ status, error, tools, kind }: Connection) {
  if (status === "connecting") return "Connecting";
  if (status === "needs-sign-in") return <span className="text-warn">Sign in to finish connecting</span>;
  if (status === "failed")
    return (
      <span className="text-danger">{error ?? "Could not connect. Check the address and the key."}</span>
    );
  return kind === "mcp" && tools ? `Ready, ${count(tools.length, "thing")} it can do` : "Ready";
}

export function ConnectionsTab() {
  const { snapshot } = useWorkspace();
  const [editing, setEditing] = useState<Input | null>(null);
  const guest = snapshot.me.role === "guest";

  return (
    <>
      {guest && <DemoNote />}
      <Section
        page
        title="Connections"
        text="Let agents look things up and do work in your other services. They ask before they change anything there."
        action={
          <Button kind="primary" icon={Plus} disabled={guest} onClick={() => setEditing(BLANK)}>
            Add a connection
          </Button>
        }
      >
        {snapshot.connections.length ? (
          <Rows>
            {snapshot.connections.map((connection) => (
              <Row
                key={connection.id}
                title={connection.name}
                text={
                  <>
                    <span className="block">{statusOf(connection)}</span>
                    <span className="block">{connection.url}</span>
                  </>
                }
              >
                {connection.signInUrl && (
                  <a
                    href={connection.signInUrl}
                    className="inline-flex h-7 items-center rounded-m bg-accent px-2.5 text-sm font-semibold text-accent-ink phone:h-11"
                  >
                    Sign in
                  </a>
                )}
                <Button
                  size="s"
                  aria-label={`Edit ${connection.name}`}
                  onClick={() => setEditing({ ...connection, header: connection.header ?? "Authorization" })}
                >
                  Edit
                </Button>
              </Row>
            ))}
          </Rows>
        ) : (
          <Empty>Nothing is connected. Your app works without it.</Empty>
        )}
        {editing && <ConnectionDialog connection={editing} onClose={() => setEditing(null)} />}
      </Section>
    </>
  );
}

function ConnectionDialog({ connection, onClose }: { connection: Input; onClose: () => void }) {
  const { workspace } = useWorkspace();
  const [now, setNow] = useState(connection);
  const [key, setKey] = useState("");
  const { busy, run } = useAction();
  const set = (change: Partial<Input>) => setNow({ ...now, ...change });
  const mcp = now.kind === "mcp";

  async function save(event: FormEvent) {
    event.preventDefault();
    const { id, name, kind, url, header } = now;
    const input = {
      id,
      name,
      kind,
      url: url.trim(),
      header: header.trim() || undefined,
      key: key.trim() || undefined,
    };
    if (await run("save", () => call(workspace.id, "connections.save", input))) onClose();
  }

  const remove = async (id: string) =>
    (await run("remove", () => call(workspace.id, "connections.remove", { id }))) && onClose();

  return (
    <Dialog
      title={connection.id ? `Edit ${connection.name}` : "New connection"}
      place="side"
      onClose={onClose}
      footer={
        <>
          {connection.id && (
            <Button
              kind="danger"
              busy={busy === "remove"}
              disabled={busy !== null}
              onClick={() => remove(connection.id as string)}
              className="mr-auto"
            >
              Remove
            </Button>
          )}
          <Button kind="primary" type="submit" form="connection" busy={busy === "save"}>
            {connection.id ? "Save" : "Connect"}
          </Button>
        </>
      }
    >
      <form id="connection" onSubmit={save} className="grid gap-4">
        {!connection.id && (
          <div className="grid gap-2">
            <Segmented
              label="Kind of connection"
              value={now.kind}
              onChange={(kind) => set({ kind })}
              options={[
                { value: "mcp", label: "MCP server" },
                { value: "http", label: "API" },
              ]}
            />
            <p className="text-sm text-muted">
              {mcp
                ? "Many services offer an MCP server made for assistants. Look for its address in their help pages."
                : "Any web API. Tell the agent in its instructions what the API is for."}
            </p>
          </div>
        )}
        <TextField
          label="Name"
          required
          maxLength={40}
          placeholder={mcp ? "For example: Calendar" : "For example: Webshop"}
          value={now.name}
          onChange={(event) => set({ name: event.target.value })}
        />
        <TextField
          label={mcp ? "Server address" : "Base address"}
          type="url"
          required
          placeholder={mcp ? "https://example.com/mcp" : "https://api.example.com/v1"}
          value={now.url}
          onChange={(event) => set({ url: event.target.value })}
        />
        <TextField
          label={mcp ? "Key (only if the service gave you one)" : "Key"}
          type="password"
          autoComplete="off"
          hint={
            now.hasKey
              ? "A key is saved. Leave this empty to keep it."
              : mcp
                ? "If it needs a sign-in instead, you get a sign-in button after connecting."
                : "For most services, type Bearer, a space, then the key. It is stored encrypted and never shown again."
          }
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
        <TextField
          label="Header the key is sent in"
          pattern="[A-Za-z0-9\-]+"
          value={now.header}
          onChange={(event) => set({ header: event.target.value })}
        />
      </form>
    </Dialog>
  );
}
