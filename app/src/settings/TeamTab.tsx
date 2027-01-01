import type { Member } from "@shared/types.ts";
import { Copy, Ellipsis, KeyRound, UserMinus } from "lucide-react";
import { useEffect, useState } from "react";
import { call } from "../lib/api.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button, IconButton } from "../ui/Button.tsx";
import { ConfirmDialog, Dialog } from "../ui/Dialog.tsx";
import { Select, TextField } from "../ui/Field.tsx";
import { Menu, MenuItem } from "../ui/Menu.tsx";
import { say, sayError } from "../ui/Toasts.tsx";
import { DemoNote, Row, Rows, Section, useAction } from "./parts.tsx";

type Invited = "admin" | "member";

export function TeamTab() {
  const { workspace, snapshot } = useWorkspace();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [link, setLink] = useState<{ title: string; text: string; url: string } | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const { busy, run } = useAction();
  const { role: myRole, userId } = snapshot.me;
  const owner = myRole === "owner";
  const guest = myRole === "guest";

  const load = () => call(workspace.id, "members.list", {}).then(setMembers).catch(sayError);
  // biome-ignore lint/correctness/useExhaustiveDependencies: loads once per business
  useEffect(() => void load(), [workspace]);

  const may = (member: Member) =>
    !guest && member.role !== "owner" && member.userId !== userId && (owner || member.role === "member");

  const setRole = (member: Member, role: Invited) =>
    run(member.userId, async () => {
      await call(workspace.id, "members.role", { userId: member.userId, role });
      await load();
    });

  const reset = (member: Member) =>
    run(member.userId, async () => {
      const { url } = await call(workspace.id, "members.reset", { userId: member.userId });
      setLink({
        title: `New password for ${member.name}`,
        text: `Send this link to ${member.name}. It lets whoever opens it choose a new password, so send it privately.`,
        url,
      });
    });

  async function remove(member: Member) {
    await run(member.userId, async () => {
      await call(workspace.id, "members.remove", { userId: member.userId });
      await load();
      say(`${member.name} can no longer open this app.`);
    });
    setRemoving(null);
  }

  return (
    <>
      {guest && <DemoNote />}
      <Section page title="Team" text="Admins can change the app and manage the team. Members use the app.">
        <Rows>
          {members?.map((member) => (
            <Row
              key={member.userId}
              title={member.userId === userId ? `${member.name} (you)` : member.name}
              text={guest ? "Trying the demo" : member.email}
            >
              {may(member) ? (
                <>
                  <Select
                    label={`Role of ${member.name}`}
                    hideLabel
                    className="text-sm"
                    disabled={busy === member.userId || (!owner && member.role === "member")}
                    value={member.role}
                    onChange={(event) => setRole(member, event.target.value as Invited)}
                  >
                    <option value="admin">Admin</option>
                    <option value="member">Member</option>
                  </Select>
                  <Menu
                    label={`Options for ${member.name}`}
                    align="end"
                    trigger={(props) => (
                      <IconButton label={`Options for ${member.name}`} icon={Ellipsis} {...props} />
                    )}
                  >
                    <MenuItem icon={KeyRound} onSelect={() => reset(member)}>
                      New password link
                    </MenuItem>
                    <MenuItem icon={UserMinus} danger onSelect={() => setRemoving(member)}>
                      Remove from team
                    </MenuItem>
                  </Menu>
                </>
              ) : (
                <span className="px-2 text-sm text-muted capitalize">{member.role}</span>
              )}
            </Row>
          ))}
        </Rows>
      </Section>
      <Invite disabled={guest} owner={owner} onLink={setLink} />
      {link && <LinkDialog {...link} onClose={() => setLink(null)} />}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          action="Remove from team"
          busy={busy === removing.userId}
          onConfirm={() => remove(removing)}
          onClose={() => setRemoving(null)}
        >
          They lose access right away. Everything they added stays.
        </ConfirmDialog>
      )}
    </>
  );
}

function Invite({
  disabled,
  owner,
  onLink,
}: {
  disabled: boolean;
  owner: boolean;
  onLink: (link: { title: string; text: string; url: string }) => void;
}) {
  const { workspace } = useWorkspace();
  const [role, setRole] = useState<Invited>("member");
  const { busy, run } = useAction();

  const create = () =>
    run("invite", async () => {
      const { url } = await call(workspace.id, "members.invite", { role });
      onLink({
        title: "Invite link",
        text: `Send this link to one person. They join as ${role === "admin" ? "an admin" : "a member"}. It works once, for 7 days.`,
        url,
      });
    });

  return (
    <Section
      title="Invite someone"
      text="You get a link to send by email or message. Inhouse does not send anything itself."
    >
      <div className="flex flex-wrap gap-2">
        <div className="w-40">
          <Select
            label="Role"
            hideLabel
            disabled={disabled}
            value={role}
            onChange={(event) => setRole(event.target.value as Invited)}
          >
            <option value="member">As a member</option>
            {owner && <option value="admin">As an admin</option>}
          </Select>
        </div>
        <Button kind="primary" busy={busy !== null} disabled={disabled} onClick={create}>
          Create invite link
        </Button>
      </div>
    </Section>
  );
}

function LinkDialog({
  title,
  text,
  url,
  onClose,
}: {
  title: string;
  text: string;
  url: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <Button
          kind="primary"
          icon={Copy}
          onClick={() =>
            navigator.clipboard.writeText(url).then(() => {
              say("Link copied.");
              onClose();
            }, sayError)
          }
        >
          Copy link
        </Button>
      }
    >
      <p className="mb-4 text-muted">{text}</p>
      <TextField label="Link" hideLabel readOnly value={url} onFocus={(event) => event.target.select()} />
    </Dialog>
  );
}
