import type { Routine } from "@shared/types.ts";
import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { call } from "../lib/api.ts";
import { ago, dateTime } from "../lib/format.ts";
import { Link, navigate } from "../lib/router.tsx";
import { describeCron, type Every, fromCron, toCron, WEEKDAYS } from "../lib/schedule.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Select, Switch, TextArea, TextField } from "../ui/Field.tsx";
import { Empty, Row, Rows, Section, useAction } from "./parts.tsx";

type Input = Pick<Routine, "name" | "agentId" | "prompt" | "cron" | "enabled"> & { id?: string };

export function RoutinesTab() {
  const { workspace, snapshot } = useWorkspace();
  const [editing, setEditing] = useState<Input | null>(null);
  const { busy, run } = useAction();
  const timezone = snapshot.live.app.timezone;
  const blank: Input = {
    name: "",
    agentId: snapshot.agents[0]?.id ?? "",
    prompt: "",
    cron: "0 7 * * 1-5",
    enabled: true,
  };

  const runNow = (id: string) =>
    run(id, async () => {
      const thread = await call(workspace.id, "routines.run", { id });
      navigate(`/w/${workspace.id}?thread=${thread.id}`);
    });

  return (
    <Section
      page
      title="Routines"
      text="A routine gives an agent the same job on a schedule. Each run is a chat you can read and answer."
      action={
        <Button kind="primary" icon={Plus} onClick={() => setEditing(blank)}>
          Add a routine
        </Button>
      }
    >
      {snapshot.routines.length ? (
        <Rows>
          {snapshot.routines.map(
            ({ id, name, agentId, prompt, cron, enabled, nextRunAt, lastRunAt, lastThreadId }) => (
              <Row
                key={id}
                start={
                  <Switch
                    hideLabel
                    label={`${name} is on`}
                    checked={enabled}
                    disabled={busy === id}
                    onChange={(on) =>
                      run(id, () =>
                        call(workspace.id, "routines.save", { id, name, agentId, prompt, cron, enabled: on }),
                      )
                    }
                  />
                }
                title={name}
                text={
                  <>
                    <span className="block">
                      {describeCron(cron)}
                      {enabled ? nextRunAt && `. Next: ${dateTime(nextRunAt, timezone)}` : ". Paused"}
                    </span>
                    {lastRunAt && (
                      <span className="block">
                        Last run {ago(lastRunAt)}
                        {lastThreadId && snapshot.threads.some((thread) => thread.id === lastThreadId) && (
                          <>
                            .{" "}
                            <Link
                              href={`/w/${workspace.id}?thread=${lastThreadId}`}
                              className="text-ink underline underline-offset-2"
                            >
                              Read it
                            </Link>
                          </>
                        )}
                      </span>
                    )}
                  </>
                }
              >
                <Button size="s" busy={busy === id} onClick={() => runNow(id)} aria-label={`Run ${name} now`}>
                  Run now
                </Button>
                <Button
                  size="s"
                  aria-label={`Edit ${name}`}
                  onClick={() => setEditing({ id, name, agentId, prompt, cron, enabled })}
                >
                  Edit
                </Button>
              </Row>
            ),
          )}
        </Rows>
      ) : (
        <Empty>No routines yet. A good first one: a short list each morning of what is due today.</Empty>
      )}
      {editing && <RoutineDialog routine={editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function RoutineDialog({ routine, onClose }: { routine: Input; onClose: () => void }) {
  const { workspace, snapshot } = useWorkspace();
  const [now, setNow] = useState(routine);
  const { busy, run } = useAction();
  const set = (change: Partial<Input>) => setNow({ ...now, ...change });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (await run("save", () => call(workspace.id, "routines.save", now))) onClose();
  }

  const remove = async (id: string) =>
    (await run("remove", () => call(workspace.id, "routines.remove", { id }))) && onClose();

  return (
    <Dialog
      title={routine.id ? `Edit ${routine.name}` : "New routine"}
      place="side"
      onClose={onClose}
      footer={
        <>
          {routine.id && (
            <Button
              kind="danger"
              busy={busy === "remove"}
              disabled={busy !== null}
              onClick={() => remove(routine.id as string)}
              className="mr-auto"
            >
              Remove
            </Button>
          )}
          <Button kind="primary" type="submit" form="routine" busy={busy === "save"}>
            Save
          </Button>
        </>
      }
    >
      <form id="routine" onSubmit={save} className="grid gap-5">
        <TextField
          label="Name"
          required
          maxLength={60}
          placeholder="For example: Morning list"
          value={now.name}
          onChange={(event) => set({ name: event.target.value })}
        />
        <TextArea
          label="What to do each time"
          required
          maxLength={8000}
          rows={5}
          placeholder="List the jobs due today, who does them, and anything that is missing."
          value={now.prompt}
          onChange={(event) => set({ prompt: event.target.value })}
        />
        <Select label="Agent" value={now.agentId} onChange={(event) => set({ agentId: event.target.value })}>
          {snapshot.agents.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <SchedulePicker
          cron={now.cron}
          onChange={(cron) => set({ cron })}
          timezone={snapshot.live.app.timezone}
        />
      </form>
    </Dialog>
  );
}

const EVERY: { value: Every; label: string }[] = [
  { value: "hour", label: "Every hour" },
  { value: "day", label: "Every day" },
  { value: "weekday", label: "Monday to Friday" },
  { value: "week", label: "Once a week" },
  { value: "month", label: "Once a month" },
  { value: "custom", label: "Custom" },
];

function SchedulePicker({
  cron,
  onChange,
  timezone,
}: {
  cron: string;
  onChange: (cron: string) => void;
  timezone: string;
}) {
  const [schedule, setSchedule] = useState(() => fromCron(cron));
  const { every, time, weekday, date } = schedule;

  function set(change: Partial<typeof schedule>) {
    const next = { ...schedule, ...change };
    setSchedule(next);
    if (next.every !== "custom") onChange(toCron(next));
  }

  return (
    <fieldset className="grid gap-3">
      <legend className="sr-only">Schedule</legend>
      <Select
        label="How often"
        value={every}
        onChange={(event) => set({ every: event.target.value as Every })}
      >
        {EVERY.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      {every === "custom" ? (
        <TextField
          label="Cron expression"
          hint={`Five fields: minute, hour, day, month, weekday. Times are in ${timezone.replaceAll("_", " ")}. At most every 5 minutes.`}
          required
          spellCheck={false}
          className="font-mono"
          value={cron}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {every === "week" && (
            <Select
              label="Day"
              value={weekday}
              onChange={(event) => set({ weekday: Number(event.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6, 0].map((day) => (
                <option key={day} value={day}>
                  {WEEKDAYS[day]}
                </option>
              ))}
            </Select>
          )}
          {every === "month" && (
            <Select
              label="Day of the month"
              value={date}
              onChange={(event) => set({ date: Number(event.target.value) })}
            >
              {Array.from({ length: 28 }, (_, index) => index + 1).map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </Select>
          )}
          {every === "hour" ? (
            <Select
              label="Minutes past the hour"
              value={Number(time.slice(3))}
              onChange={(event) => set({ time: `00:${event.target.value.padStart(2, "0")}` })}
            >
              {[...new Set([0, 15, 30, 45, Number(time.slice(3))])].map((minute) => (
                <option key={minute} value={minute}>
                  {minute}
                </option>
              ))}
            </Select>
          ) : (
            <TextField
              label="Time"
              type="time"
              required
              hint={timezone.replaceAll("_", " ")}
              value={time}
              onChange={(event) => event.target.value && set({ time: event.target.value })}
            />
          )}
        </div>
      )}
    </fieldset>
  );
}
