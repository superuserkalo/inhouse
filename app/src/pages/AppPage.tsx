import { MessageSquare, PencilRuler, X } from "lucide-react";
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chat } from "../chat/Chat.tsx";
import { workspaceData } from "../lib/api.ts";
import { useIsPhone } from "../lib/media.ts";
import { navigate, useLocation } from "../lib/router.tsx";
import { useStore } from "../lib/store.ts";
import { canBuild, useWorkspace } from "../lib/workspace.ts";
import { AppShell } from "../shell/AppShell.tsx";
import { InstallDialog } from "../shell/InstallDialog.tsx";
import { AccountMenu } from "../shell/menus.tsx";
import { Button, ButtonLink, IconButton } from "../ui/Button.tsx";
import { MenuItem } from "../ui/Menu.tsx";
import { sayError } from "../ui/Toasts.tsx";
import { Message } from "./Message.tsx";
import { ReconnectingNote } from "./WorkspaceGate.tsx";

/** The finished app, for everyday use and when installed. Live only. */
export function AppPage({ screen }: { screen?: string }) {
  const { workspace, snapshot } = useWorkspace();
  const { query } = useLocation();
  const phone = useIsPhone();
  const [chatting, setChatting] = useState(false);
  const attention = useStore(workspace.attention);
  const firstAttention = useRef(attention);
  const openedFrom = useRef<Element | null>(null);
  const { install, ...params } = query;
  const [installing, setInstalling] = useState(install === "1");
  const { app, tables, screens } = snapshot.live;
  const builds = canBuild(snapshot);
  const home = `/a/${workspace.id}`;

  useInstallable(home, app.name, app.color);

  useEffect(() => {
    if (install) navigate(window.location.pathname, { replace: true });
  }, [install]);

  useEffect(() => {
    if (attention !== firstAttention.current) setChatting(true);
  }, [attention]);

  function openChat() {
    openedFrom.current = document.activeElement;
    setChatting(true);
  }

  function closeChat() {
    setChatting(false);
    if (openedFrom.current instanceof HTMLElement) openedFrom.current.focus();
  }

  function closeOnEscape({ key, target }: KeyboardEvent<HTMLDivElement>) {
    const inMenu = target instanceof Element && target.closest("[popover], dialog");
    if (key === "Escape" && !inMenu) closeChat();
  }

  const subscribe = useCallback(
    (changed: (tables: string[]) => void) => workspace.onData((at, names) => at === "live" && changed(names)),
    [workspace],
  );
  const paramText = JSON.stringify(params);
  const route = useMemo(
    () => ({ screen, params: JSON.parse(paramText) as Record<string, string> }),
    [screen, paramText],
  );

  if (!screens.length) {
    return (
      <Message
        title={`${app.name} is not ready yet`}
        text={
          builds
            ? "Apply the draft in the builder to give your team the first version."
            : "The first version is still being made. This page shows it as soon as it is live."
        }
      >
        {builds && (
          <ButtonLink kind="primary" href={`/w/${workspace.id}`}>
            Open the builder
          </ButtonLink>
        )}
      </Message>
    );
  }

  const account = (
    <AccountMenu installs={app.name}>
      {builds && (
        <MenuItem icon={PencilRuler} href={`/w/${workspace.id}`}>
          Change this app
        </MenuItem>
      )}
    </AccountMenu>
  );

  const navEnd = phone ? (
    <>
      <ReconnectingNote workspace={workspace} />
      <IconButton label="Open the chat" icon={MessageSquare} onClick={openChat} />
      {account}
    </>
  ) : (
    <div className="pt-2">
      <div className="px-2.5 pb-1">
        <ReconnectingNote workspace={workspace} />
      </div>
      <div className="flex items-center justify-between gap-1">
        <Button
          kind="quiet"
          size="s"
          icon={MessageSquare}
          aria-expanded={chatting}
          onClick={chatting ? closeChat : openChat}
        >
          Ask
        </Button>
        {account}
      </div>
    </div>
  );

  return (
    <div className="flex h-full">
      <main className="min-w-0 flex-1" inert={phone && chatting}>
        <AppShell
          app={app}
          tables={tables}
          screens={screens}
          me={snapshot.me}
          route={route}
          hrefFor={(to) => `${home}/${to}`}
          onRoute={(to, next) => {
            const text = new URLSearchParams(next).toString();
            navigate(`${home}/${to}${text && `?${text}`}`);
          }}
          request={(request) => workspaceData(workspace.id, "live", request)}
          subscribe={subscribe}
          layout={phone ? "phone" : "wide"}
          onAsk={(text) => workspace.ask(text)}
          onFix={builds ? (text) => workspace.submit({ text, uploads: [] }).catch(sayError) : undefined}
          navEnd={navEnd}
        />
      </main>
      {chatting && (
        // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the panel from anywhere inside it
        <div
          onKeyDown={closeOnEscape}
          className="on-shell w-[400px] shrink-0 pt-3 phone:fixed phone:inset-0 phone:z-10 phone:w-auto"
        >
          <Chat focused actions={<IconButton label="Close the chat" icon={X} onClick={closeChat} />} />
        </div>
      )}
      {installing && <InstallDialog name={app.name} onClose={() => setInstalling(false)} />}
    </div>
  );
}

/** Makes the browser offer this page as an app with the business's own name, colour and icon. */
function useInstallable(home: string, name: string, color: string) {
  useEffect(() => {
    document.title = name;
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const before = themeColor?.content ?? "";
    if (themeColor) themeColor.content = color;
    const links = [
      { rel: "manifest", href: `${home}/manifest.webmanifest`, crossOrigin: "use-credentials" },
      { rel: "apple-touch-icon", href: `${home}/icon-192.png` },
    ].map((attributes) => Object.assign(document.createElement("link"), attributes));
    document.head.append(...links);
    return () => {
      for (const link of links) link.remove();
      if (themeColor) themeColor.content = before;
    };
  }, [home, name, color]);
}
