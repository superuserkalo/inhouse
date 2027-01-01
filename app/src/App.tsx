import { type ReactNode, useEffect, useState } from "react";
import { errorText, meStore, refreshMe } from "./lib/api.ts";
import { match, navigate, useLocation } from "./lib/router.tsx";
import { useStore } from "./lib/store.ts";
import { AppPage } from "./pages/AppPage.tsx";
import { JoinPage, LoginPage, ResetPage, SignupPage } from "./pages/Auth.tsx";
import { Builder } from "./pages/Builder.tsx";
import { Message } from "./pages/Message.tsx";
import { PublicPage } from "./pages/PublicPage.tsx";
import { Start } from "./pages/Start.tsx";
import { WorkspaceGate } from "./pages/WorkspaceGate.tsx";
import { Settings } from "./settings/Settings.tsx";
import { homeOf } from "./shell/menus.tsx";
import { Button } from "./ui/Button.tsx";
import { Toasts } from "./ui/Toasts.tsx";

export function App() {
  const { path } = useLocation();
  const open = match("/p/:slug/:screen?", path);
  return (
    <>
      {open?.slug ? <PublicPage slug={open.slug} screen={open.screen} /> : <SignedInPages />}
      <Toasts />
    </>
  );
}

function SignedInPages() {
  const me = useStore(meStore);
  const [error, setError] = useState("");

  const load = () => {
    setError("");
    refreshMe().catch((problem) => setError(errorText(problem)));
  };
  useEffect(load, []);

  if (error) {
    return (
      <Message title="Inhouse could not load" text={error}>
        <Button kind="primary" onClick={load}>
          Try again
        </Button>
      </Message>
    );
  }
  return me && <Pages />;
}

function Pages(): ReactNode {
  const { path, query } = useLocation();
  const me = useStore(meStore);
  const signedIn = Boolean(me?.user);

  const token = match("/join/:token", path)?.token;
  if (token) return <JoinPage key={token} token={token} />;
  const reset = match("/reset/:token", path)?.token;
  if (reset) return <ResetPage token={reset} />;

  if (!signedIn) {
    if (path === "/signup" && me?.signups !== "invite") return <SignupPage />;
    if (path === "/" && me?.signups === "first") return <Redirect to="/signup" />;
    if (path === "/login") return <LoginPage next={query.next} />;
    return <Redirect to={path === "/" ? "/login" : `/login?next=${encodeURIComponent(path)}`} />;
  }

  if (path === "/new") return <Start />;
  const app = match("/a/:id/:screen?", path);
  if (app?.id) {
    return (
      <WorkspaceGate key={app.id} id={app.id}>
        <AppPage screen={app.screen} />
      </WorkspaceGate>
    );
  }
  const builder =
    match("/w/:id", path) ?? match("/w/:id/s/:screen", path) ?? match("/w/:id/:settings/:tab?", path);
  if (builder?.id && (!builder.settings || builder.settings === "settings")) {
    return (
      <WorkspaceGate key={builder.id} id={builder.id}>
        {builder.settings ? <Settings tab={builder.tab} /> : <Builder screen={builder.screen} />}
      </WorkspaceGate>
    );
  }

  if (path === "/" || path === "/login" || path === "/signup") {
    const last = localStorage.getItem("workspace");
    const workspace = me?.workspaces.find(({ id }) => id === last) ?? me?.workspaces[0];
    return workspace ? <Redirect to={homeOf(workspace)} /> : <Start />;
  }
  return (
    <Message title="There is nothing at this address" text="The link may be old, or a letter may be missing.">
      <Button kind="primary" onClick={() => navigate("/")}>
        Go to your business
      </Button>
    </Message>
  );
}

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}
