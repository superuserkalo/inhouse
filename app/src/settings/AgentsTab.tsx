import type { Agent } from "@shared/types.ts";
import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { call } from "../lib/api.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Switch, TextArea, TextField } from "../ui/Field.tsx";
import { IconPicker } from "../ui/IconPicker.tsx";
import { NamedIcon } from "../ui/NamedIcon.tsx";
import { Row, Rows, Section, useAction } from "./parts.tsx";

type Input = Omit<Agent, "id" | "builtin"> & { id?: string; builtin?: boolean };

const BLANK: Input = { name: "", icon: "bot", instructions: "", canBuild: false, connections: [] };

export function AgentsTab() {
  const { snapshot } = useWorkspace();
  const [editing, setEditing] = useState<Input | null>(null);

  return (
    <Section
      page
      title="Agents"
      text="Each agent has its own job, such as chasing invoices or answering stock questions. Your team picks one when starting a chat, and routines run with one."
      action={
        <Button kind="primary" icon={Plus} onClick={() => setEditing(BLANK)}>
          Add an agent
        </Button>
      }
    >
      <Rows>
        {snapshot.agents.map((agent) => (
          <Row
            key={agent.id}
            start={<NamedIcon name={agent.icon} size={20} />}
            title={agent.name}
            text={
              <span className="line-clamp-2">
                {agent.instructions ||
                  (agent.builtin
                    ? "Builds your app and answers questions about your records."
                    : "No instructions yet.")}
              </span>
            }
          >
            <Button size="s" aria-label={`Edit ${agent.name}`} onClick={() => setEditing(agent)}>
              Edit
            </Button>
          </Row>
        ))}
      </Rows>
      {editing && <AgentDialog agent={editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function AgentDialog({ agent, onClose }: { agent: Input; onClose: () => void }) {
  const { workspace, snapshot } = useWorkspace();
  const [now, setNow] = useState(agent);
  const { busy, run } = useAction();
  const set = (change: Partial<Input>) => setNow({ ...now, ...change });

  async function save(event: FormEvent) {
    event.preventDefault();
    const { builtin: _, ...input } = now;
    if (await run("save", () => call(workspace.id, "agents.save", input))) onClose();
  }

  const remove = async (id: string) =>
    (await run("remove", () => call(workspace.id, "agents.remove", { id }))) && onClose();

  return (
    <Dialog
      title={agent.id ? `Edit ${agent.name}` : "New agent"}
      place="side"
      onClose={onClose}
      footer={
        <>
          {agent.id && !agent.builtin && (
            <Button
              kind="danger"
              busy={busy === "remove"}
              disabled={busy !== null}
              onClick={() => remove(agent.id as string)}
              className="mr-auto"
            >
              Remove
            </Button>
          )}
          <Button kind="primary" type="submit" form="agent" busy={busy === "save"}>
            Save
          </Button>
        </>
      }
    >
      <form id="agent" onSubmit={save} className="grid gap-5">
        <TextField
          label="Name"
          required
          maxLength={40}
          placeholder="For example: Invoice helper"
          value={now.name}
          onChange={(event) => set({ name: event.target.value })}
        />
        <TextArea
          label="What it is for and how it should behave"
          required={!agent.builtin}
          maxLength={8000}
          rows={6}
          placeholder="Look for invoices that are more than 14 days late. Draft a friendly reminder for each and show me the list before anything is sent."
          value={now.instructions}
          onChange={(event) => set({ instructions: event.target.value })}
        />
        {!agent.builtin && (
          <Switch
            label="Can change the app"
            hint="Off means it only works with records. On lets it edit tables and screens in the draft, for admins."
            checked={now.canBuild}
            onChange={(canBuild) => set({ canBuild })}
          />
        )}
        <fieldset className="grid gap-3">
          <legend className="mb-1.5 text-sm font-medium">Connections it may use</legend>
          {snapshot.connections.length ? (
            snapshot.connections.map(({ id, name }) => (
              <Switch
                key={id}
                label={name}
                checked={now.connections.includes(id)}
                onChange={(on) =>
                  set({
                    connections: on
                      ? [...now.connections, id]
                      : now.connections.filter((other) => other !== id),
                  })
                }
              />
            ))
          ) : (
            <p className="text-sm text-muted">You have no connections yet. Add them under Connections.</p>
          )}
        </fieldset>
        <IconPicker value={now.icon} onChange={(icon) => set({ icon })} />
      </form>
    </Dialog>
  );
}
