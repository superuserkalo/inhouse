import type { AppInfo, DataRequest, Screen, Snapshot, Table } from "@shared/types.ts";
import { ChevronDown, Ellipsis, RotateCcw, WandSparkles } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useStore } from "../lib/store.ts";
import { dark } from "../lib/theme.ts";
import { AppTile } from "../ui/Brand.tsx";
import { Button } from "../ui/Button.tsx";
import { cx } from "../ui/cx.ts";
import { Menu, MenuItem } from "../ui/Menu.tsx";
import { NamedIcon } from "../ui/NamedIcon.tsx";
import { say } from "../ui/Toasts.tsx";
import { Frame, openAddress } from "./Frame.tsx";

type Layout =
  /** Navigation beside the screen. */
  | "wide"
  /** Navigation at the bottom, for an installed app on a phone. */
  | "phone"
  /** Navigation in a menu, where the bottom of the page is taken. */
  | "compact";

interface Route {
  screen?: string;
  params: Record<string, string>;
}

interface Props {
  app: AppInfo;
  tables: Table[];
  screens: Screen[];
  me: Pick<Snapshot["me"], "name" | "role">;
  route: Route;
  hrefFor: (screen: string) => string;
  onRoute: (screen: string, params: Record<string, string>) => void;
  request: (request: DataRequest) => Promise<unknown>;
  subscribe?: (changed: (tables: string[]) => void) => () => void;
  layout: Layout;
  onAsk: (text: string) => void;
  /** Present for people whose assistant can repair a screen. */
  onFix?: (text: string) => void;
  /** Which records the screens work with. Another source starts the screen again. */
  source?: string;
  /** Extra controls next to a screen in the navigation. */
  screenOptions?: (screen: Screen) => ReactNode;
  navEnd?: ReactNode;
}

const TABS = 4;

/** A business's own app: its name, its navigation and the screen that is open. */
export function AppShell(props: Props) {
  const { app, screens, route, layout, navEnd } = props;
  const current = screens.find(({ id }) => id === route.screen) ?? screens[0];
  if (!current) return null;
  const view = <ScreenView key={props.source} {...props} screen={current} />;

  if (layout === "wide") {
    return (
      <div className="flex h-full min-h-0">
        <div className="flex w-44 shrink-0 flex-col p-2">
          <div className="flex items-center gap-2 px-2 pt-1.5 pb-3">
            <AppTile name={app.name} color={app.color} size="s" />
            <span className="line-clamp-2 min-w-0 leading-tight font-semibold">{app.name}</span>
          </div>
          <nav aria-label={app.name} className="min-h-0 flex-1 overflow-y-auto">
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-px">
              {screens.map((screen) => (
                <li key={screen.id}>
                  <NavItem {...props} screen={screen} current={screen === current} />
                </li>
              ))}
            </ul>
          </nav>
          {navEnd}
        </div>
        <div className="min-w-0 flex-1 overflow-hidden">{view}</div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 px-3">
        {layout === "compact" ? (
          <ScreenPicker {...props} current={current} />
        ) : (
          <>
            <AppTile name={app.name} color={app.color} />
            <span className="truncate font-semibold">{app.name}</span>
          </>
        )}
        <div className="ml-auto flex items-center">
          {layout === "compact" && props.screenOptions?.(current)}
          {navEnd}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">{view}</div>
      {layout === "phone" && screens.length > 1 && <TabBar {...props} current={current} />}
    </div>
  );
}

function follow(
  event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; preventDefault: () => void },
  go: () => void,
) {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  go();
}

function NavItem({
  screen,
  current,
  hrefFor,
  onRoute,
  screenOptions,
}: Props & { screen: Screen; current: boolean }) {
  return (
    <div
      className={cx("group relative flex items-center rounded-m", current ? "bg-accent-soft" : "hover-tone")}
    >
      <a
        href={hrefFor(screen.id)}
        aria-current={current ? "page" : undefined}
        onClick={(event) => follow(event, () => onRoute(screen.id, {}))}
        className={cx(
          "flex h-7 min-w-0 flex-1 items-center gap-2 rounded-m px-2",
          screenOptions && "group-focus-within:pr-7 group-hover:pr-7 [@media(hover:none)]:pr-7",
          current ? "font-medium [&_svg]:text-accent-text" : "[&_svg]:text-muted",
        )}
      >
        <NamedIcon name={screen.icon} size={15} />
        <span className="truncate">{screen.name}</span>
      </a>
      {screenOptions && (
        <div className="absolute right-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-aria-expanded:opacity-100 [@media(hover:none)]:opacity-100">
          {screenOptions(screen)}
        </div>
      )}
    </div>
  );
}

function ScreenPicker({ app, screens, current, onRoute }: Props & { current: Screen }) {
  return (
    <Menu
      label="Screens"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="hover-tone flex h-11 min-w-0 items-center gap-2 rounded-m px-1.5"
        >
          <AppTile name={app.name} color={app.color} />
          <span className="truncate font-semibold">{current.name}</span>
          <ChevronDown size={16} className="shrink-0 text-muted" aria-hidden />
        </button>
      )}
    >
      {screens.map((screen) => (
        <MenuItem
          key={screen.id}
          start={<NamedIcon name={screen.icon} size={15} />}
          checked={screen === current}
          onSelect={() => onRoute(screen.id, {})}
        >
          {screen.name}
        </MenuItem>
      ))}
    </Menu>
  );
}

const TAB = "flex h-13 w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-m px-1 text-xs";

function TabBar({ app, screens, current, hrefFor, onRoute }: Props & { current: Screen }) {
  const direct = screens.length > TABS + 1 ? screens.slice(0, TABS) : screens;
  const rest = screens.slice(direct.length);
  return (
    <nav aria-label={app.name} className="shrink-0 px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
      <ul className="grid auto-cols-fr grid-flow-col gap-1">
        {direct.map((screen) => (
          <li key={screen.id} className="min-w-0">
            <a
              href={hrefFor(screen.id)}
              aria-current={screen === current ? "page" : undefined}
              onClick={(event) => follow(event, () => onRoute(screen.id, {}))}
              className={cx(TAB, screen === current ? "bg-accent-soft font-medium" : "text-muted")}
            >
              <NamedIcon name={screen.icon} size={20} />
              <span className="max-w-full truncate">{screen.name}</span>
            </a>
          </li>
        ))}
        {rest.length > 0 && (
          <li className="min-w-0">
            <Menu
              label="More screens"
              align="end"
              trigger={(props) => (
                <button
                  type="button"
                  {...props}
                  className={cx(TAB, rest.includes(current) ? "bg-accent-soft font-medium" : "text-muted")}
                >
                  <Ellipsis size={20} aria-hidden />
                  More
                </button>
              )}
            >
              {rest.map((screen) => (
                <MenuItem
                  key={screen.id}
                  start={<NamedIcon name={screen.icon} size={15} />}
                  checked={screen === current}
                  onSelect={() => onRoute(screen.id, {})}
                >
                  {screen.name}
                </MenuItem>
              ))}
            </Menu>
          </li>
        )}
      </ul>
    </nav>
  );
}

function ScreenView({
  app,
  tables,
  screens,
  screen,
  me,
  route,
  onRoute,
  request,
  subscribe,
  onAsk,
  onFix,
}: Props & { screen: Screen }) {
  const isDark = useStore(dark);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<{ compiled: string; message: string } | null>(null);
  const ready = useRef("");
  const broken = problem?.compiled === screen.compiled ? problem.message : null;

  const fix =
    onFix &&
    ((message: string) => onFix(`The ${screen.name} screen shows this error. Please fix it.\n\n${message}`));

  if (broken) {
    return (
      <ScreenProblem
        name={screen.name}
        message={broken}
        onFix={fix && (() => fix(broken))}
        onRetry={() => {
          setProblem(null);
          setAttempt(attempt + 1);
        }}
      />
    );
  }

  return (
    <Frame
      key={attempt}
      title={screen.name}
      init={{
        app,
        tables,
        screens: screens.map(({ id, name, icon }) => ({ id, name, icon })),
        screen: { id: screen.id, compiled: screen.compiled },
        params: route.screen === screen.id ? route.params : {},
        me: { name: me.name, role: me.role },
        dark: isDark,
      }}
      request={request}
      subscribe={subscribe}
      onEvent={(event) => {
        if (event.type === "navigate") onRoute(event.screen, event.params);
        else if (event.type === "ask") onAsk(event.text);
        else if (event.type === "open") openAddress(event.href);
        else if (event.type === "ready") ready.current = screen.compiled;
        else if (ready.current !== screen.compiled)
          setProblem({ compiled: screen.compiled, message: event.message });
        else if (fix) {
          // The screen still works, so it stays. Only something in it went wrong.
          say(`Something on ${screen.name} did not work.`, <FixAction onFix={() => fix(event.message)} />);
        }
      }}
    />
  );
}

const FixAction = ({ onFix }: { onFix: () => void }) => (
  <Button size="s" onClick={onFix} className="bg-accent-ink! text-accent!">
    Ask to fix it
  </Button>
);

function ScreenProblem({
  name,
  message,
  onFix,
  onRetry,
}: {
  name: string;
  message: string;
  onFix?: () => void;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="grid h-full place-items-center overflow-y-auto p-6">
      <div className="grid w-full max-w-md justify-items-start gap-4">
        <div>
          <h2 className="font-display text-2xl">This screen has a problem</h2>
          <p className="mt-2 text-muted">
            {name} could not be shown. Your records are safe.
            {!onFix && " Tell the person who looks after this app if it keeps happening."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onFix && (
            <Button kind="primary" icon={WandSparkles} onClick={onFix}>
              Ask the assistant to fix it
            </Button>
          )}
          <Button icon={RotateCcw} onClick={onRetry}>
            Try again
          </Button>
        </div>
        <details className="w-full text-sm text-muted">
          <summary className="rounded-small">What went wrong</summary>
          <p className="mt-2 max-h-48 overflow-y-auto rounded-m bg-surface p-3 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {message}
          </p>
        </details>
      </div>
    </div>
  );
}
