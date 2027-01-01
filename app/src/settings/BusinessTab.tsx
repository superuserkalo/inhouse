import type { AppInfo, Blueprint, Table } from "@shared/types.ts";
import { Download, Upload } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { call, refreshMe } from "../lib/api.ts";
import { download } from "../lib/format.ts";
import { navigate } from "../lib/router.tsx";
import { useWorkspace } from "../lib/workspace.ts";
import { AppTile } from "../ui/Brand.tsx";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Select, TextArea, TextField } from "../ui/Field.tsx";
import { say } from "../ui/Toasts.tsx";
import { Empty, Row, Rows, Section, useAction } from "./parts.tsx";

const COLORS = ["#0b6e3e", "#0f6fb5", "#3c4bb8", "#7a3fa6", "#b0305c", "#b3401e", "#8a5a00", "#1f2a37"];
const LOCALES =
  "en-GB en-US en-AU en-CA de-DE de-AT de-CH fr-FR fr-CA es-ES es-MX it-IT nl-NL pt-PT pt-BR pl-PL cs-CZ sv-SE da-DK nb-NO fi-FI hu-HU ro-RO tr-TR uk-UA el-GR ja-JP ko-KR zh-CN hi-IN ar-AE he-IL".split(
    " ",
  );

const languageNames = new Intl.DisplayNames("en", { type: "language" });
const currencyNames = new Intl.DisplayNames("en", { type: "currency" });
const withCurrent = (options: string[], current: string) =>
  options.includes(current) ? options : [current, ...options];
const fileName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-") || "business";

export function BusinessTab() {
  const { snapshot } = useWorkspace();
  const app = (snapshot.draft ?? snapshot.live).app;
  return (
    <>
      <Details key={JSON.stringify(app)} app={app} />
      <Tables />
      <AppFile />
      {snapshot.me.role === "owner" && <Delete name={snapshot.live.app.name} />}
    </>
  );
}

function Details({ app }: { app: AppInfo }) {
  const { workspace } = useWorkspace();
  const [now, setNow] = useState(app);
  const { busy, run } = useAction();
  const set = (change: Partial<AppInfo>) => setNow({ ...now, ...change });
  const changed = JSON.stringify(now) !== JSON.stringify(app);

  function save(event: FormEvent) {
    event.preventDefault();
    void run("save", async () => {
      await call(workspace.id, "draft.app", now);
      say("Saved in the draft. Apply it to change the app for your team.");
    });
  }

  return (
    <Section page title="Business">
      <form onSubmit={save} className="grid gap-5">
        <TextField
          label="Name"
          required
          maxLength={60}
          value={now.name}
          onChange={(event) => set({ name: event.target.value })}
        />
        <TextArea
          label="What the business does"
          hint="The assistant reads this in every chat."
          maxLength={400}
          value={now.about}
          onChange={(event) => set({ about: event.target.value })}
        />
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Colour</legend>
          <div className="flex flex-wrap items-center gap-2">
            <AppTile name={now.name} color={now.color} />
            {COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Use ${color}`}
                aria-pressed={color === now.color}
                onClick={() => set({ color })}
                style={{ background: color }}
                className="size-8 rounded-full outline-offset-2 aria-pressed:outline-2 aria-pressed:outline-ink phone:size-11"
              />
            ))}
            <label className="flex h-8 items-center gap-2 rounded-m bg-raised pr-3 pl-1 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-ink phone:h-11">
              <input
                type="color"
                value={now.color}
                onChange={(event) => set({ color: event.target.value })}
                className="size-6 cursor-pointer appearance-none rounded-small border-0 bg-transparent p-0 outline-none"
              />
              Other
            </label>
          </div>
        </fieldset>
        <div className="grid grid-cols-3 gap-4 phone:grid-cols-1">
          <Select
            label="Currency"
            value={now.currency}
            onChange={(event) => set({ currency: event.target.value })}
          >
            {withCurrent(Intl.supportedValuesOf("currency"), now.currency).map((code) => (
              <option key={code} value={code}>
                {code}, {currencyNames.of(code)}
              </option>
            ))}
          </Select>
          <Select
            label="Language"
            hint="For dates and numbers."
            value={now.locale}
            onChange={(event) => set({ locale: event.target.value })}
          >
            {withCurrent(LOCALES, now.locale).map((tag) => (
              <option key={tag} value={tag}>
                {languageNames.of(tag)}
              </option>
            ))}
          </Select>
          <Select
            label="Timezone"
            value={now.timezone}
            onChange={(event) => set({ timezone: event.target.value })}
          >
            {withCurrent(Intl.supportedValuesOf("timeZone"), now.timezone).map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll("_", " ")}
              </option>
            ))}
          </Select>
        </div>
        <Button
          type="submit"
          kind="primary"
          busy={busy !== null}
          disabled={!changed}
          className="justify-self-start"
        >
          Save to draft
        </Button>
      </form>
    </Section>
  );
}

function Tables() {
  const { workspace, snapshot } = useWorkspace();
  const { busy, run } = useAction();
  const tables = (snapshot.draft ?? snapshot.live).tables;

  const change = (id: string, patch: { access?: Table["access"]; public?: Table["public"] }) =>
    run(id, () => call(workspace.id, "draft.table", { id, ...patch }));

  const save = ({ id, name }: Table) =>
    run(id, async () => {
      const { csv } = await call(workspace.id, "data.export", { table: id });
      download(`${fileName(name)}.csv`, csv, "text/csv");
    });

  return (
    <Section
      title="Tables"
      text="Decide who may see and change each table, or download it for a spreadsheet. Changes to access go into the draft."
    >
      {tables.length ? (
        <Rows>
          {tables.map((table) => {
            const isLive = snapshot.live.tables.some(({ id }) => id === table.id);
            return (
              <Row key={table.id} title={table.name} className="phone:items-end">
                <div className="grid grid-cols-2 gap-2 phone:w-full">
                  <Select
                    label={`Team access to ${table.name}`}
                    hideLabel
                    className="text-sm"
                    value={table.access}
                    onChange={(event) => change(table.id, { access: event.target.value as Table["access"] })}
                  >
                    <option value="everyone">Whole team</option>
                    <option value="admins">Only admins</option>
                  </Select>
                  <Select
                    label={`Visitor access to ${table.name}`}
                    hideLabel
                    className="text-sm"
                    value={table.public}
                    onChange={(event) => change(table.id, { public: event.target.value as Table["public"] })}
                  >
                    <option value="none">Visitors: nothing</option>
                    <option value="add">Visitors: add only</option>
                    <option value="read">Visitors: read only</option>
                  </Select>
                </div>
                <Button
                  size="s"
                  icon={Download}
                  busy={busy === table.id}
                  disabled={!isLive}
                  title={isLive ? undefined : "Apply the draft first"}
                  aria-label={`Download ${table.name} as CSV`}
                  onClick={() => save(table)}
                >
                  CSV
                </Button>
              </Row>
            );
          })}
        </Rows>
      ) : (
        <Empty>Tables appear here once the assistant has built your app.</Empty>
      )}
    </Section>
  );
}

function AppFile() {
  const { workspace, snapshot } = useWorkspace();
  const picker = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();

  const save = () =>
    run("export", async () => {
      const blueprint = await call(workspace.id, "app.export", {});
      download(
        `${fileName(blueprint.app.name)}.inhouse.json`,
        JSON.stringify(blueprint, null, 2),
        "application/json",
      );
    });

  const open = (file: File) =>
    run("import", async () => {
      const blueprint = (await file
        .text()
        .then(JSON.parse)
        .catch(() => {
          throw new Error(`${file.name} is not an app file. Choose a file that was saved from Inhouse.`);
        })) as Blueprint;
      await call(workspace.id, "app.import", { blueprint });
      say("The app was added to your draft. Look at it, then apply.");
      navigate(`/w/${workspace.id}`);
    });

  return (
    <Section
      title="App file"
      text="A copy of the tables and screens without any records. Use it as a backup or to start another business."
    >
      <div className="flex flex-wrap gap-2">
        <Button icon={Download} busy={busy === "export"} disabled={!snapshot.liveVersion} onClick={save}>
          Save app file
        </Button>
        <Button icon={Upload} busy={busy === "import"} onClick={() => picker.current?.click()}>
          Add from a file
        </Button>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void open(file);
          }}
        />
      </div>
    </Section>
  );
}

function Delete({ name }: { name: string }) {
  const { workspace } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { busy, run } = useAction();

  function remove(event: FormEvent) {
    event.preventDefault();
    void run("remove", async () => {
      await call(workspace.id, "workspace.remove", { confirmName: typed });
      localStorage.removeItem("workspace");
      await refreshMe();
      navigate("/", { replace: true });
    });
  }

  return (
    <Section
      title="Delete this business"
      text="Removes the app, every record, all chats and every version. It cannot be undone."
    >
      <Button kind="danger" className="justify-self-start" onClick={() => setOpen(true)}>
        Delete business
      </Button>
      {open && (
        <Dialog
          title={`Delete ${name}?`}
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button onClick={() => setOpen(false)}>Cancel</Button>
              <Button
                kind="danger"
                type="submit"
                form="delete"
                busy={busy !== null}
                disabled={typed.trim() !== name}
              >
                Delete everything
              </Button>
            </>
          }
        >
          <form id="delete" onSubmit={remove} className="grid gap-4">
            <p className="text-muted">
              Download the tables you want to keep first. Your team loses access right away.
            </p>
            <TextField
              label={`Type “${name}” to confirm`}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </form>
        </Dialog>
      )}
    </Section>
  );
}
