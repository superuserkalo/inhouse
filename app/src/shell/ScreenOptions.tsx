import type { Screen } from "@shared/types.ts";
import { ArrowDown, ArrowUp, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { call } from "../lib/api.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button, IconButton } from "../ui/Button.tsx";
import { ConfirmDialog, Dialog } from "../ui/Dialog.tsx";
import { Select, TextField } from "../ui/Field.tsx";
import { IconPicker } from "../ui/IconPicker.tsx";
import { Menu, MenuGroup, MenuItem } from "../ui/Menu.tsx";
import { sayError } from "../ui/Toasts.tsx";

/** Changes to a screen that need no assistant. They go into the draft like everything else. */
export function ScreenOptions({ screen, screens }: { screen: Screen; screens: Screen[] }) {
  const { workspace } = useWorkspace();
  const [open, setOpen] = useState<"edit" | "remove" | null>(null);
  const at = screens.findIndex(({ id }) => id === screen.id);
  const label = `Options for ${screen.name}`;
  const move = (position: number) =>
    call(workspace.id, "draft.screen", { id: screen.id, position }).catch(sayError);

  return (
    <>
      <Menu
        label={label}
        align="end"
        trigger={(props) => <IconButton label={label} icon={Ellipsis} {...props} />}
      >
        <MenuGroup>
          <MenuItem icon={Pencil} onSelect={() => setOpen("edit")}>
            Name, icon and access
          </MenuItem>
          <MenuItem icon={ArrowUp} disabled={at === 0} onSelect={() => move(at - 1)}>
            Move up
          </MenuItem>
          <MenuItem icon={ArrowDown} disabled={at === screens.length - 1} onSelect={() => move(at + 1)}>
            Move down
          </MenuItem>
        </MenuGroup>
        <MenuGroup>
          <MenuItem icon={Trash2} danger onSelect={() => setOpen("remove")}>
            Remove
          </MenuItem>
        </MenuGroup>
      </Menu>
      {open === "edit" && <EditScreen screen={screen} onClose={() => setOpen(null)} />}
      {open === "remove" && (
        <ConfirmDialog
          title={`Remove ${screen.name}?`}
          action="Remove screen"
          onClose={() => setOpen(null)}
          onConfirm={() => {
            setOpen(null);
            call(workspace.id, "draft.screen", { id: screen.id, remove: true }).catch(sayError);
          }}
        >
          Your team keeps it until you apply the draft. The records it shows are not deleted.
        </ConfirmDialog>
      )}
    </>
  );
}

function EditScreen({ screen, onClose }: { screen: Screen; onClose: () => void }) {
  const { workspace, snapshot } = useWorkspace();
  const [name, setName] = useState(screen.name);
  const [icon, setIcon] = useState(screen.icon);
  const [access, setAccess] = useState(screen.access);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await call(workspace.id, "draft.screen", { id: screen.id, name: name.trim(), icon, access });
      onClose();
    } catch (error) {
      sayError(error);
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={`Edit ${screen.name}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" type="submit" form="screen" busy={busy}>
            Save to draft
          </Button>
        </>
      }
    >
      <form id="screen" onSubmit={save} className="grid gap-4">
        <TextField
          label="Name"
          required
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Select
          label="Who can see it"
          value={access}
          onChange={(event) => setAccess(event.target.value as Screen["access"])}
          hint={
            access === "public" &&
            "Anyone with the link can open it, without signing in. They only see records from tables you opened to visitors."
          }
        >
          <option value="everyone">Everyone on the team</option>
          <option value="admins">Only admins</option>
          {(snapshot.publicPages || screen.access === "public") && (
            <option value="public">Anyone with the link</option>
          )}
        </Select>
        <IconPicker value={icon} onChange={setIcon} />
      </form>
    </Dialog>
  );
}
