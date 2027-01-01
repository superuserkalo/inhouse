import type { Role } from "@shared/types.ts";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { account, errorText, get, meStore } from "../lib/api.ts";
import { Link, navigate } from "../lib/router.tsx";
import { useStore } from "../lib/store.ts";
import { Button } from "../ui/Button.tsx";
import { TextField } from "../ui/Field.tsx";
import { Ground } from "./Ground.tsx";
import { Message } from "./Message.tsx";

const MIN_PASSWORD = 10;
const PROMISE =
  "Tell Inhouse how your business works, or drop in the spreadsheet it runs on, and get an app built for exactly that.";

/** One thing to do in a white box, next to a headline that says what it is for. */
function Page({
  title,
  headline = title,
  text,
  children,
}: {
  title: string;
  headline?: ReactNode;
  text?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} – Inhouse`;
  }, [title]);
  return (
    <Ground>
      <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center gap-x-12 gap-y-8 phone:grid-cols-1">
        <div className="max-w-xl">
          <h1 className="font-display text-4xl">{headline}</h1>
          {text && <p className="mt-4 max-w-md text-lg">{text}</p>}
        </div>
        <section
          aria-label={title}
          className="brand grid w-full max-w-md gap-5 rounded-[20px] bg-card p-8 text-ink shadow-float phone:p-5"
        >
          {headline !== title && <h2 className="font-display text-xl">{title}</h2>}
          {children}
        </section>
      </div>
    </Ground>
  );
}

/** Runs an account request, shows what went wrong, and keeps the button busy meanwhile. */
function useSubmit(work: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError(errorText(problem));
    }
    setBusy(false);
  }
  return { busy, error, submit };
}

function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className={text ? "rounded-m bg-danger-soft px-3 py-2 text-danger" : "hidden"}>
      {text}
    </p>
  );
}

const textLink = "font-semibold text-accent-text underline underline-offset-2";

function DemoButton() {
  const demo = useSubmit(async () => {
    const me = await account("/api/demo");
    navigate(me.workspaces[0] ? `/w/${me.workspaces[0].id}` : "/");
  });
  return (
    <div className="grid gap-3">
      <Button kind="primary" busy={demo.busy} onClick={() => demo.submit()}>
        Try the demo
      </Button>
      <p className="text-sm text-muted">
        Opens a made-up business you can click through. No account needed, and it is deleted after a day.
      </p>
      <Problem text={demo.error} />
    </div>
  );
}

export function LoginPage({ next }: { next?: string }) {
  const me = useStore(meStore);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await account("/api/login", { email, password });
    navigate(next?.startsWith("/") && !next.startsWith("//") ? next : "/", { replace: true });
  });

  return (
    <Page
      title="Sign in"
      headline={
        <>
          Software for
          <br />
          your business
        </>
      }
      text={PROMISE}
    >
      {me?.demo && <DemoButton />}
      <form onSubmit={submit} className="grid gap-3.5">
        <Email value={email} onChange={setEmail} />
        <Password value={password} onChange={setPassword} />
        <Problem text={error} />
        <Button type="submit" kind={me?.demo ? "plain" : "primary"} busy={busy}>
          Sign in
        </Button>
      </form>
      <p className="text-sm text-muted">
        {me?.signups === "invite" ? (
          "New here? Ask the person who runs this app for an invite link. They can also give you a link for a new password."
        ) : (
          <>
            New here?{" "}
            <Link href="/signup" className={textLink}>
              Create an account
            </Link>
          </>
        )}
      </p>
    </Page>
  );
}

export function SignupPage() {
  const me = useStore(meStore);
  const first = me?.signups === "first";
  return (
    <Page
      title="Create your account"
      headline={
        <>
          {first ? "Set up" : "Software for"}
          <br />
          {first ? "Inhouse" : "your business"}
        </>
      }
      text={
        first
          ? "This is the first account, so it will own this installation. You can invite your team later."
          : PROMISE
      }
    >
      {me?.demo && <DemoButton />}
      <SignupForm onDone={() => navigate("/", { replace: true })} quiet={me?.demo} />
      {!first && (
        <p className="text-sm text-muted">
          Already have an account?{" "}
          <Link href="/login" className={textLink}>
            Sign in
          </Link>
        </p>
      )}
    </Page>
  );
}

function SignupForm({ invite, quiet, onDone }: { invite?: string; quiet?: boolean; onDone: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await account("/api/signup", { name, email, password, invite });
    onDone();
  });
  return (
    <form onSubmit={submit} className="grid gap-3.5">
      <TextField
        label="Your name"
        hint="Your team sees this name."
        autoComplete="name"
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Email value={email} onChange={setEmail} />
      <Password fresh value={password} onChange={setPassword} />
      <Problem text={error} />
      <Button type="submit" kind={quiet ? "plain" : "primary"} busy={busy}>
        Create account
      </Button>
    </form>
  );
}

function Email({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <TextField
      label="Email"
      type="email"
      autoComplete="username"
      required
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function Password({
  value,
  onChange,
  fresh,
}: {
  value: string;
  onChange: (value: string) => void;
  fresh?: boolean;
}) {
  return (
    <TextField
      label={fresh ? "Choose a password" : "Password"}
      hint={fresh ? `At least ${MIN_PASSWORD} characters.` : undefined}
      type="password"
      autoComplete={fresh ? "new-password" : "current-password"}
      minLength={fresh ? MIN_PASSWORD : undefined}
      required
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function JoinPage({ token }: { token: string }) {
  const me = useStore(meStore);
  const [invite, setInvite] = useState<{ workspace: string; role: Role } | null>(null);
  const [problem, setProblem] = useState("");
  const [mode, setMode] = useState<"signup" | "login">("signup");

  useEffect(() => {
    get<{ workspace: string; role: Role }>(`/api/invite/${encodeURIComponent(token)}`)
      .then(setInvite)
      .catch((error) => setProblem(errorText(error)));
  }, [token]);

  async function accept() {
    const before = new Set(meStore.get()?.workspaces.map(({ id }) => id));
    const now = await account("/api/invite", { token });
    enter(now.workspaces.find(({ id }) => !before.has(id))?.id);
  }

  function enter(id?: string) {
    if (id) localStorage.setItem("workspace", id);
    navigate("/", { replace: true });
  }

  const join = useSubmit(accept);

  if (problem) {
    return (
      <Message title="This invite does not work" text={problem}>
        <Button onClick={() => navigate("/")}>Go to sign in</Button>
      </Message>
    );
  }
  if (!invite) return null;

  const title = `Join ${invite.workspace}`;
  const text =
    invite.role === "admin"
      ? "You are invited as an admin. You can use the app, change it and manage the team."
      : "You are invited as a member. You can use the app your team works with.";

  if (me?.user) {
    return (
      <Page title={title} text={text}>
        <Problem text={join.error} />
        <Button kind="primary" busy={join.busy} onClick={() => join.submit()}>
          Join as {me.user.name}
        </Button>
      </Page>
    );
  }

  return (
    <Page title={title} text={text}>
      {mode === "signup" ? (
        <SignupForm invite={token} onDone={() => navigate("/", { replace: true })} />
      ) : (
        <LoginForInvite onSignedIn={accept} />
      )}
      <p className="text-sm text-muted">
        {mode === "signup" ? "Already have an account here? " : "No account yet? "}
        <button
          type="button"
          onClick={() => setMode(mode === "signup" ? "login" : "signup")}
          className={textLink}
        >
          {mode === "signup" ? "Sign in to join" : "Create one"}
        </button>
      </p>
    </Page>
  );
}

function LoginForInvite({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await account("/api/login", { email, password });
    await onSignedIn();
  });
  return (
    <form onSubmit={submit} className="grid gap-3.5">
      <Email value={email} onChange={setEmail} />
      <Password value={password} onChange={setPassword} />
      <Problem text={error} />
      <Button type="submit" kind="primary" busy={busy}>
        Sign in and join
      </Button>
    </form>
  );
}

export function ResetPage({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    await account("/api/reset", { token, password });
    navigate("/", { replace: true });
  });
  return (
    <Page title="Choose a new password" text="You stay signed in on this device afterwards.">
      <form onSubmit={submit} className="grid gap-3.5">
        <Password fresh value={password} onChange={setPassword} />
        <Problem text={error} />
        <Button type="submit" kind="primary" busy={busy}>
          Save password
        </Button>
      </form>
    </Page>
  );
}
