import { AppWindow, Globe, Link as LinkIcon, MonitorDown, Share, UserPlus } from "lucide-react";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { Menu, MenuGroup, MenuItem } from "../ui/Menu.tsx";
import { say, sayError } from "../ui/Toasts.tsx";

async function copy(path: string, what: string) {
  await navigator.clipboard
    .writeText(window.location.origin + path)
    .then(() => say(`${what} copied.`), sayError);
}

export function ShareMenu({ compact }: { compact?: boolean }) {
  const { snapshot } = useWorkspace();
  const app = `/a/${snapshot.id}`;
  const open = snapshot.publicPages
    ? snapshot.live.screens.filter((screen) => screen.access === "public")
    : [];
  const live = snapshot.liveVersion > 0;

  return (
    <Menu
      label="Share"
      align="end"
      className="w-72"
      trigger={(props) => (
        <Button size="s" kind="quiet" icon={Share} aria-label="Share" {...props}>
          {!compact && "Share"}
        </Button>
      )}
    >
      <MenuGroup label={live ? "For your team" : "Apply the draft first to share the app"}>
        <MenuItem icon={AppWindow} href={app} disabled={!live}>
          Open the app
        </MenuItem>
        <MenuItem icon={LinkIcon} disabled={!live} onSelect={() => copy(app, "Team link")}>
          Copy link for your team
        </MenuItem>
        <MenuItem icon={MonitorDown} href={`${app}?install=1`} disabled={!live}>
          Install on this device
        </MenuItem>
        <MenuItem icon={UserPlus} href={`/w/${snapshot.id}/settings/team`}>
          Invite people
        </MenuItem>
      </MenuGroup>
      {open.length > 0 && (
        <MenuGroup label="For anyone with the link">
          {open.map((screen) => (
            <MenuItem
              key={screen.id}
              icon={Globe}
              onSelect={() => copy(`/p/${snapshot.slug}/${screen.id}`, `Link to ${screen.name}`)}
            >
              Copy link to {screen.name}
            </MenuItem>
          ))}
        </MenuGroup>
      )}
    </Menu>
  );
}
