import {
  AppWindow,
  LoaderCircle,
  MessageSquare,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Smartphone,
} from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Chat } from "../chat/Chat.tsx";
import { workspaceData } from "../lib/api.ts";
import { takeOver } from "../lib/handover.ts";
import { useIsPhone } from "../lib/media.ts";
import { Link, navigate, useLocation } from "../lib/router.tsx";
import { useStore } from "../lib/store.ts";
import { canBuild, useWorkspace } from "../lib/workspace.ts";
import { AppShell } from "../shell/AppShell.tsx";
import { Building, useProgress } from "../shell/Building.tsx";
import { Checker } from "../shell/Checker.tsx";
import { AccountMenu, WorkspaceMenu } from "../shell/menus.tsx";
import { ReviewDialog } from "../shell/ReviewDialog.tsx";
import { ScreenOptions } from "../shell/ScreenOptions.tsx";
import { ShareMenu } from "../shell/ShareMenu.tsx";
import { AppTile } from "../ui/Brand.tsx";
import { Button, IconButton } from "../ui/Button.tsx";
import { cx } from "../ui/cx.ts";
import { Segmented } from "../ui/Field.tsx";
import { sayError } from "../ui/Toasts.tsx";
import { ReconnectingNote } from "./WorkspaceGate.tsx";

const WIDTH = { start: 340, min: 300, max: 600 };

export function Builder({ screen }: { screen?: string }) {
  const { workspace, snapshot } = useWorkspace();
  const { query } = useLocation();
  const phone = useIsPhone();
  const [tab, setTab] = useState<"chat" | "app">("chat");
  const [chatOpen, setChatOpen] = useState(true);
  const attention = useStore(workspace.attention);
  const builds = canBuild(snapshot);
  const app = (snapshot.draft ?? snapshot.live).app;

  useEffect(() => {
    document.title = `${app.name} – Inhouse`;
  }, [app.name]);

  useEffect(() => {
    if (!builds) return navigate(`/a/${workspace.id}`, { replace: true });
    const first = takeOver(workspace.id);
    if (first) workspace.submit(first).catch(sayError);
  }, [workspace, builds]);

  useEffect(() => {
    if (!query.thread) return;
    workspace.show(query.thread);
    navigate(window.location.pathname, { replace: true });
  }, [workspace, query.thread]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reacts to each request for attention
  useEffect(() => {
    setChatOpen(true);
    setTab("chat");
  }, [attention]);

  if (!builds) return null;

  const chat = {
    start: <WorkspaceMenu current={{ id: workspace.id, name: app.name, color: app.color }} />,
    end: <MadeApp onOpen={() => setTab("app")} />,
  };
  const account = (
    <>
      <IconButton
        label="Settings"
        icon={Settings}
        onClick={() => navigate(`/w/${workspace.id}/settings/business`)}
      />
      <AccountMenu />
    </>
  );

  if (phone) {
    return (
      <div className="flex h-full flex-col bg-wash">
        <div className={cx("min-h-0 flex-1 flex-col", tab === "chat" ? "flex" : "hidden")}>
          <Chat {...chat} actions={account} />
        </div>
        <main className={cx("min-h-0 flex-1", tab === "app" ? "block" : "hidden")}>
          <Preview screen={screen} params={query} />
        </main>
        <nav
          aria-label="Chat and app"
          className="grid grid-cols-2 gap-1 px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
        >
          <TabButton icon={MessageSquare} current={tab === "chat"} onClick={() => setTab("chat")}>
            Chat
          </TabButton>
          <TabButton icon={AppWindow} current={tab === "app"} onClick={() => setTab("app")}>
            App
          </TabButton>
        </nav>
        <Checker />
      </div>
    );
  }

  return (
    <div className="flex h-full bg-wash">
      {chatOpen && (
        <ResizablePanel>
          <Chat
            {...chat}
            actions={
              <>
                {account}
                <IconButton label="Hide chat" icon={PanelLeftClose} onClick={() => setChatOpen(false)} />
              </>
            }
          />
        </ResizablePanel>
      )}
      <main className={cx("min-w-0 flex-1 pr-2 pb-2", !chatOpen && "pl-2")}>
        <Preview
          screen={screen}
          params={query}
          start={
            !chatOpen && (
              <IconButton label="Show chat" icon={PanelLeftOpen} onClick={() => setChatOpen(true)} />
            )
          }
        />
      </main>
      <Checker />
    </div>
  );
}

/** The app as the answer to the chat: its name and its screens. Opens it. */
function MadeApp({ onOpen }: { onOpen: () => void }) {
  const { workspace, snapshot } = useWorkspace();
  const { app, screens } = snapshot.draft ?? snapshot.live;
  const first = screens[0];
  if (!first) return null;
  return (
    <Link
      href={`/w/${workspace.id}/s/${first.id}`}
      onClick={onOpen}
      className="arrive flex w-[86%] items-center gap-2.5 rounded-bubble bg-card p-2 hover:bg-raised"
    >
      <AppTile name={app.name} color={app.color} size="l" />
      <span className="min-w-0">
        <span className="block truncate font-semibold">{app.name}</span>
        <span className="block truncate text-sm text-muted">
          {screens.map(({ name }) => name).join(", ")}
        </span>
      </span>
    </Link>
  );
}

function TabButton({
  icon: Icon,
  current,
  onClick,
  children,
}: {
  icon: typeof AppWindow;
  current: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-current={current ? "page" : undefined}
      onClick={onClick}
      className={cx(
        "flex h-11 items-center justify-center gap-2 rounded-m",
        current ? "bg-accent-soft font-semibold" : "text-muted",
      )}
    >
      <Icon size={16} aria-hidden />
      {children}
    </button>
  );
}

function ResizablePanel({ children }: { children: ReactNode }) {
  const [width, setWidth] = useState(() => Number(localStorage.getItem("chat-width")) || WIDTH.start);
  const from = useRef({ x: 0, width: 0 });

  function resize(next: number) {
    const clamped = Math.round(Math.max(WIDTH.min, Math.min(WIDTH.max, next)));
    setWidth(clamped);
    localStorage.setItem("chat-width", String(clamped));
  }

  function key(event: KeyboardEvent) {
    const step = { ArrowLeft: -24, ArrowRight: 24 }[event.key];
    if (step) resize(width + step);
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    from.current = { x: event.clientX, width };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  return (
    <>
      <div style={{ width }} className="flex min-h-0 shrink-0 flex-col">
        {children}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: an <hr> cannot be dragged */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Chat width"
        aria-valuemin={WIDTH.min}
        aria-valuemax={WIDTH.max}
        aria-valuenow={width}
        tabIndex={0}
        onKeyDown={key}
        onPointerDown={down}
        onPointerMove={(event) =>
          event.currentTarget.hasPointerCapture(event.pointerId) &&
          resize(from.current.width + event.clientX - from.current.x)
        }
        className="-mr-1 mb-2 w-1.5 shrink-0 cursor-col-resize touch-none rounded-full hover:bg-raised active:bg-raised"
      />
    </>
  );
}

function Preview({
  screen,
  params,
  start,
}: {
  screen?: string;
  params: Record<string, string>;
  start?: ReactNode;
}) {
  const { workspace, snapshot } = useWorkspace();
  const phone = useIsPhone();
  const [narrow, setNarrow] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const pending = snapshot.changes.length;
  const isLive = snapshot.liveVersion > 0;
  const working = snapshot.threads.some((thread) => thread.status === "running");
  const progress = useProgress();
  const [view, setView] = useState<"draft" | "live">("draft");
  const target = pending && (view === "draft" || !isLive) ? "draft" : isLive ? "live" : "draft";
  const { app, tables, screens } = target === "draft" && snapshot.draft ? snapshot.draft : snapshot.live;

  // A new draft always opens on the draft, whatever was looked at before.
  useEffect(() => {
    if (!pending) setView("draft");
  }, [pending]);

  const subscribe = useCallback(
    (changed: (tables: string[]) => void) => workspace.onData((at, names) => at === target && changed(names)),
    [workspace, target],
  );
  const route = useMemo(() => ({ screen, params }), [screen, params]);
  const hrefFor = (to: string) => `/w/${workspace.id}/s/${to}`;
  const screenOptions =
    target === "draft" || !pending
      ? (one: (typeof screens)[number]) => <ScreenOptions screen={one} screens={screens} />
      : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 phone:h-13 phone:px-3">
        {start}
        {pending > 0 && isLive ? (
          <Segmented
            label="Version shown"
            value={view}
            onChange={setView}
            options={[
              { value: "draft", label: "Draft" },
              { value: "live", label: "Live" },
            ]}
          />
        ) : (
          <span className="px-1.5 font-semibold">{isLive ? "Live" : "Draft"}</span>
        )}
        <ReconnectingNote workspace={workspace} />
        <div className="ml-auto flex items-center gap-2">
          {!phone && screens.length > 0 && (
            <Segmented
              label="Preview size"
              value={narrow ? "phone" : "desktop"}
              onChange={(size) => setNarrow(size === "phone")}
              options={[
                { value: "desktop", label: <Monitor size={14} aria-hidden />, name: "Desktop size" },
                { value: "phone", label: <Smartphone size={14} aria-hidden />, name: "Phone size" },
              ]}
            />
          )}
          {screens.length > 0 && <ShareMenu compact={phone} />}
          {pending > 0 && (screens.length > 0 || !working) && (
            <Button kind={working ? "plain" : "primary"} size="s" onClick={() => setReviewing(true)}>
              {phone ? "Review" : "Review and apply"}
              <span className="tabular-nums" title={`${pending} changes`}>
                {pending}
              </span>
            </Button>
          )}
        </div>
      </div>
      {target === "draft" && isLive && <DraftNote />}
      <div
        className={cx(
          "min-h-0 flex-1 overflow-hidden rounded-panel bg-bg phone:rounded-none",
          narrow && !phone && screens.length > 0 && "mx-auto w-[390px]",
        )}
      >
        {screens.length ? (
          <AppShell
            source={target}
            app={app}
            tables={tables}
            screens={screens}
            me={snapshot.me}
            route={route}
            hrefFor={hrefFor}
            onRoute={(to, next) => navigate(withParams(hrefFor(to), next))}
            request={(request) => workspaceData(workspace.id, target, request)}
            subscribe={subscribe}
            layout={phone ? "compact" : narrow ? "phone" : "wide"}
            onAsk={(text) => workspace.ask(text)}
            onFix={(text) => workspace.submit({ text, uploads: [] }).catch(sayError)}
            screenOptions={screenOptions}
            navEnd={
              !phone && !narrow && progress.working && progress.now ? (
                <p className="flex gap-1.5 p-2 text-sm text-muted">
                  <LoaderCircle size={13} className="mt-0.5 shrink-0 animate-spin" aria-hidden />
                  <span className="line-clamp-3">{progress.now}</span>
                </p>
              ) : undefined
            }
          />
        ) : (
          <Building />
        )}
      </div>
      {reviewing && <ReviewDialog onClose={() => setReviewing(false)} />}
    </div>
  );
}

const withParams = (path: string, params: Record<string, string>) => {
  const query = new URLSearchParams(params).toString();
  return query ? `${path}?${query}` : path;
};

function DraftNote() {
  const [seen, setSeen] = useState(() => localStorage.getItem("draft-note") === "seen");
  if (seen) return null;
  return (
    <div className="mb-2 flex items-center justify-between gap-3 rounded-[10px] bg-raised py-1 pr-1 pl-3.5 text-sm phone:mx-3">
      <p>The draft uses a copy of your records, so you can try anything here.</p>
      <Button
        size="s"
        kind="quiet"
        onClick={() => {
          localStorage.setItem("draft-note", "seen");
          setSeen(true);
        }}
      >
        Got it
      </Button>
    </div>
  );
}
