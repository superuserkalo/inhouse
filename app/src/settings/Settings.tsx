import {
  ArrowLeft,
  Bot,
  CalendarClock,
  Cpu,
  History,
  ListTree,
  type LucideIcon,
  Plug,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import { type ComponentType, useEffect } from "react";
import { Link, navigate } from "../lib/router.tsx";
import { canBuild, useWorkspace } from "../lib/workspace.ts";
import { AccountMenu } from "../shell/menus.tsx";
import { cx } from "../ui/cx.ts";
import { Select } from "../ui/Field.tsx";
import { ActivityTab } from "./ActivityTab.tsx";
import { AgentsTab } from "./AgentsTab.tsx";
import { ApprovalsTab } from "./ApprovalsTab.tsx";
import { BusinessTab } from "./BusinessTab.tsx";
import { ConnectionsTab } from "./ConnectionsTab.tsx";
import { ModelTab } from "./ModelTab.tsx";
import { RoutinesTab } from "./RoutinesTab.tsx";
import { TeamTab } from "./TeamTab.tsx";
import { VersionsTab } from "./VersionsTab.tsx";

const TABS: { id: string; name: string; icon: LucideIcon; page: ComponentType }[] = [
  { id: "business", name: "Business", icon: Store, page: BusinessTab },
  { id: "team", name: "Team", icon: Users, page: TeamTab },
  { id: "agents", name: "Agents", icon: Bot, page: AgentsTab },
  { id: "routines", name: "Routines", icon: CalendarClock, page: RoutinesTab },
  { id: "connections", name: "Connections", icon: Plug, page: ConnectionsTab },
  { id: "approvals", name: "Approvals", icon: ShieldCheck, page: ApprovalsTab },
  { id: "versions", name: "Versions", icon: History, page: VersionsTab },
  { id: "model", name: "AI model", icon: Cpu, page: ModelTab },
  { id: "activity", name: "Activity", icon: ListTree, page: ActivityTab },
];

export function Settings({ tab }: { tab?: string }) {
  const { workspace, snapshot } = useWorkspace();
  const current = TABS.find(({ id }) => id === tab) ?? TABS[0];
  const builds = canBuild(snapshot);
  const pathOf = (id: string) => `/w/${workspace.id}/settings/${id}`;

  useEffect(() => {
    if (!builds) navigate(`/a/${workspace.id}`, { replace: true });
  }, [builds, workspace.id]);

  useEffect(() => {
    document.title = `${current?.name} – Inhouse`;
  }, [current?.name]);

  if (!builds || !current) return null;
  const Page = current.page;

  return (
    <div className="flex h-full bg-wash phone:flex-col">
      <div className="flex w-52 shrink-0 flex-col p-2 phone:w-auto phone:gap-2 phone:px-3">
        <div className="flex items-center justify-between">
          <Link
            href={`/w/${workspace.id}`}
            className="hover-tone flex h-8 min-w-0 items-center gap-2 rounded-m px-2 font-semibold phone:h-11"
          >
            <ArrowLeft size={15} className="shrink-0 text-muted" aria-hidden />
            <span className="truncate">{(snapshot.draft ?? snapshot.live).app.name}</span>
          </Link>
          <AccountMenu />
        </div>
        <nav aria-label="Settings" className="mt-2 min-h-0 flex-1 overflow-y-auto phone:hidden">
          <ul className="grid gap-px">
            {TABS.map(({ id, name, icon: Icon }) => (
              <li key={id}>
                <Link
                  href={pathOf(id)}
                  aria-current={id === current.id ? "page" : undefined}
                  className={cx(
                    "flex h-7 items-center gap-2 rounded-m px-2",
                    id === current.id
                      ? "bg-accent-soft font-medium [&_svg]:text-accent-text"
                      : "hover-tone [&_svg]:text-muted",
                  )}
                >
                  <Icon size={15} aria-hidden />
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="hidden phone:block">
          <Select
            label="Settings page"
            hideLabel
            className="bg-card"
            value={current.id}
            onChange={(event) => navigate(pathOf(event.target.value))}
          >
            {TABS.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="min-h-0 min-w-0 flex-1 py-2 pr-2 phone:p-0">
        <main className="h-full overflow-y-auto rounded-panel bg-bg phone:rounded-none">
          <div className="mx-auto grid max-w-2xl gap-9 px-6 py-6 phone:px-4 phone:py-5">
            <Page />
          </div>
        </main>
      </div>
    </div>
  );
}
