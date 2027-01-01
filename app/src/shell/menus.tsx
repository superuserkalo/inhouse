import { ChevronDown, LogOut, MonitorDown, Plus, UserRound } from "lucide-react";
import { type ReactNode, useState } from "react";
import { account, meStore } from "../lib/api.ts";
import { isInstalled } from "../lib/install.ts";
import { navigate } from "../lib/router.tsx";
import { useStore } from "../lib/store.ts";
import { chooseTheme, type ThemeChoice, themeChoice } from "../lib/theme.ts";
import { AppTile, Wordmark } from "../ui/Brand.tsx";
import { IconButton } from "../ui/Button.tsx";
import { Segmented } from "../ui/Field.tsx";
import { MenuGroup, MenuItem, Popover } from "../ui/Menu.tsx";
import { sayError } from "../ui/Toasts.tsx";
import { InstallDialog } from "./InstallDialog.tsx";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function AccountMenu({ installs, children }: { installs?: string; children?: ReactNode }) {
  const me = useStore(meStore);
  const theme = useStore(themeChoice);
  const [installing, setInstalling] = useState(false);

  async function signOut() {
    await account("/api/logout").catch(sayError);
    navigate("/login");
  }

  return (
    <>
      <Popover
        label="Account"
        align="end"
        className="w-64"
        trigger={(props) => <IconButton label="Account" icon={UserRound} {...props} />}
      >
        <div className="grid gap-3">
          <div className="px-2.5 pt-1.5">
            <div className="truncate font-medium">{me?.user?.name}</div>
            <div className="truncate text-sm text-muted">
              {me?.user?.guest ? "Trying the demo" : me?.user?.email}
            </div>
          </div>
          <Segmented
            label="Appearance"
            value={theme}
            options={THEMES}
            onChange={chooseTheme}
            className="mx-1.5 dark:bg-surface dark:[&_label:has(:checked)]:bg-raised"
          />
          <div>
            {children}
            {installs && !isInstalled() && (
              <MenuItem icon={MonitorDown} onSelect={() => setInstalling(true)}>
                Install {installs}
              </MenuItem>
            )}
            <MenuItem icon={LogOut} onSelect={signOut}>
              Sign out
            </MenuItem>
          </div>
        </div>
      </Popover>
      {installing && installs && <InstallDialog name={installs} onClose={() => setInstalling(false)} />}
    </>
  );
}

/** Lists every business of this account. Without a current one it shows the wordmark. */
export function WorkspaceMenu({ current }: { current?: { id: string; name: string; color: string } }) {
  const workspaces = useStore(meStore)?.workspaces ?? [];
  return (
    <Popover
      role="menu"
      label="Your businesses"
      className="w-64"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="hover-tone flex h-10 min-w-0 items-center gap-2 rounded-m px-2 phone:h-11"
        >
          {current ? (
            <>
              <AppTile name={current.name} color={current.color} size="s" />
              <span className="truncate font-semibold">{current.name}</span>
            </>
          ) : (
            <Wordmark className="text-xl" />
          )}
          <ChevronDown size={16} className="shrink-0 text-muted" aria-hidden />
        </button>
      )}
    >
      <MenuGroup label="Your businesses">
        {workspaces.map((workspace) => (
          <MenuItem
            key={workspace.id}
            start={<AppTile name={workspace.name} color={workspace.color} size="s" />}
            checked={workspace.id === current?.id}
            href={homeOf(workspace)}
          >
            {workspace.name}
          </MenuItem>
        ))}
      </MenuGroup>
      <MenuGroup>
        <MenuItem icon={Plus} href="/new">
          New business
        </MenuItem>
      </MenuGroup>
    </Popover>
  );
}

/** People who only use the app go straight to it, everyone else to the builder. */
export const homeOf = ({ id, role }: { id: string; role: string }) =>
  role === "member" ? `/a/${id}` : `/w/${id}`;
