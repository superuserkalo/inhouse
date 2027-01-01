import type { Agent, Message, Thread } from "@shared/types.ts";
import { ArrowDown, ChevronDown, MessagesSquare, Plus, SquarePen } from "lucide-react";
import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { call } from "../lib/api.ts";
import { Link } from "../lib/router.tsx";
import { SOURCE_URL } from "../lib/source.ts";
import { useStore } from "../lib/store.ts";
import {
  canAnswer,
  canBuild,
  type Draft,
  useConversation,
  useCurrentThread,
  useWorkspace,
} from "../lib/workspace.ts";
import { Mark } from "../ui/Brand.tsx";
import { Button, IconButton } from "../ui/Button.tsx";
import { ConfirmDialog } from "../ui/Dialog.tsx";
import { Menu, MenuGroup, MenuItem, Popover } from "../ui/Menu.tsx";
import { NamedIcon } from "../ui/NamedIcon.tsx";
import { sayError } from "../ui/Toasts.tsx";
import { Composer } from "./Composer.tsx";
import { MessageView, UserBubble } from "./MessageView.tsx";
import { ThreadList } from "./ThreadList.tsx";

const NEAR = 80;

const dayFormat = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" });
const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** "Today", "Yesterday", then the date. */
function dayName(time: number | undefined) {
  if (time === undefined) return "";
  const days = Math.round((midnight(Date.now()) - midnight(time)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : dayFormat.format(time);
}

interface Props {
  /** The left side of the header. Who you talk to, when left out. */
  start?: ReactNode;
  actions?: ReactNode;
  /** Shown after the newest message. */
  end?: ReactNode;
  focused?: boolean;
}

export function Chat({ start, actions, end, focused }: Props) {
  const { workspace, snapshot } = useWorkspace();
  const thread = useCurrentThread();
  const nextAgent = useStore(workspace.nextAgent);
  const draft = useStore(workspace.composer);
  const { messages, loaded, error, sending } = useConversation(workspace, thread?.id ?? null);
  const input = useRef<HTMLTextAreaElement>(null);
  const attention = useStore(workspace.attention);
  const firstAttention = useRef(attention);

  const agent =
    snapshot.agents.find(({ id }) => id === (thread?.agentId ?? nextAgent)) ??
    snapshot.agents.find(({ builtin }) => builtin) ??
    snapshot.agents[0];
  const running = thread?.status === "running";
  const waiting = thread?.status === "waiting";
  const answers = canAnswer(snapshot, thread);

  useEffect(() => {
    if (attention !== firstAttention.current) input.current?.focus();
  }, [attention]);

  useEffect(() => {
    if (focused) input.current?.focus();
  }, [focused]);

  const submit = (next: Draft) => void workspace.submit(next).catch(sayError);
  const last = messages.at(-1);

  return (
    <section aria-label="Chat" className="flex h-full min-h-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-1 px-2.5 phone:h-13">
        {start ?? (
          <span className="flex min-w-0 items-center gap-2 px-1.5 font-semibold">
            <Mark />
            <span className="truncate">{agent?.name ?? "Assistant"}</span>
          </span>
        )}
        <div className="ml-auto flex shrink-0">
          <ThreadsButton />
          <IconButton label="New chat" icon={SquarePen} onClick={() => workspace.show(null)} />
          {actions}
        </div>
      </header>

      <Scroller threadId={thread?.id} follow={messages} sending={sending}>
        {error && (
          <div className="grid justify-items-start gap-2.5 rounded-bubble bg-danger-soft p-3 text-sm text-danger">
            {error}
            {thread && (
              <Button size="s" onClick={() => workspace.loadMessages(thread.id)}>
                Load again
              </Button>
            )}
          </div>
        )}
        {loaded && !error && !messages.length && !sending && <Welcome agent={agent} />}
        {messages.map((message, index) => {
          const day = dayName(message.createdAt);
          return (
            <Fragment key={message.id}>
              {day !== dayName(messages[index - 1]?.createdAt) && (
                <p className="pt-2 text-center text-xs text-muted first:pt-0">{day}</p>
              )}
              <MessageView
                message={message}
                onRetry={
                  message === last && !running && answers
                    ? () => submit({ text: "Try again", uploads: [] })
                    : undefined
                }
              />
            </Fragment>
          );
        })}
        {sending && <UserBubble text={sending.text} files={sending.files} />}
        {!sending && last?.role === "assistant" && last.status === "done" && end}
      </Scroller>

      <div className="px-2.5 pt-1.5 pb-2.5">
        {answers ? (
          <>
            {!snapshot.ai.ready && <NotReady reason={snapshot.ai.reason} />}
            {snapshot.me.role !== "guest" && (
              <Composer
                inputRef={input}
                draft={draft}
                onDraft={(change) => workspace.composer.set(change(workspace.composer.get()))}
                onSend={submit}
                onStop={() =>
                  thread && call(workspace.id, "chat.stop", { threadId: thread.id }).catch(sayError)
                }
                running={running}
                sending={sending !== undefined}
                disabled={!snapshot.ai.ready}
                label={`Message ${agent?.name ?? "the assistant"}`}
                placeholder={waiting ? "Answer above, or say what to do instead" : "Ask for anything"}
                start={
                  agent && (snapshot.agents.length > 1 || canBuild(snapshot)) && <AgentMenu current={agent} />
                }
              />
            )}
          </>
        ) : (
          <NotYours />
        )}
      </div>
      <Announcer status={thread?.status ?? "idle"} reply={last} />
    </section>
  );
}

function Welcome({ agent }: { agent?: Agent }) {
  const { snapshot } = useWorkspace();
  const builds = agent?.canBuild && snapshot.draft;
  return (
    <div className="m-auto max-w-72 text-center">
      <h2 className="font-display text-xl">{builds ? "What should change?" : "What do you need?"}</h2>
      <p className="mt-1 text-muted">
        {builds
          ? "Describe a screen, a report or a field you are missing. You see it before your team does."
          : "Ask about your records, or have something added or updated for you."}
      </p>
    </div>
  );
}

function NotYours() {
  const { workspace } = useWorkspace();
  return (
    <div className="grid justify-items-start gap-3 rounded-bubble bg-card p-3.5">
      <p>Someone else started this chat, so you can only read it. Start your own chat to continue.</p>
      <Button kind="primary" size="s" onClick={() => workspace.show(null)}>
        Start a chat
      </Button>
    </div>
  );
}

function NotReady({ reason }: { reason: string }) {
  const { workspace, snapshot } = useWorkspace();
  if (snapshot.me.role === "guest") {
    return (
      <div className="grid gap-3 rounded-bubble bg-card p-3.5">
        <p>{reason}</p>
        <a
          href={SOURCE_URL}
          target="_blank"
          rel="noreferrer"
          className="justify-self-start font-semibold underline underline-offset-2"
        >
          Get your own copy
        </a>
      </div>
    );
  }
  return (
    <div className="mb-2 grid gap-1.5 rounded-bubble bg-warn-soft p-3 text-sm text-warn">
      <p>{reason}</p>
      {canBuild(snapshot) && (
        <Link
          href={`/w/${workspace.id}/settings/model`}
          className="justify-self-start font-semibold underline underline-offset-2"
        >
          Choose an AI model
        </Link>
      )}
    </div>
  );
}

function AgentMenu({ current }: { current: Agent }) {
  const { workspace, snapshot } = useWorkspace();
  return (
    <Menu
      label="Agents"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="hover-tone flex h-7 min-w-0 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:text-ink phone:h-11"
        >
          <NamedIcon name={current.icon} size={14} />
          <span className="truncate">{current.name}</span>
          <ChevronDown size={12} className="shrink-0" aria-hidden />
        </button>
      )}
    >
      <MenuGroup label="Start a chat with">
        {snapshot.agents.map((agent) => (
          <MenuItem
            key={agent.id}
            start={<NamedIcon name={agent.icon} size={16} />}
            checked={agent.id === current.id}
            onSelect={() => workspace.show(null, agent.id)}
          >
            {agent.name}
          </MenuItem>
        ))}
      </MenuGroup>
      {canBuild(snapshot) && (
        <MenuGroup>
          <MenuItem icon={Plus} href={`/w/${workspace.id}/settings/agents`}>
            Add an agent
          </MenuItem>
        </MenuGroup>
      )}
    </Menu>
  );
}

function ThreadsButton() {
  const { workspace, snapshot } = useWorkspace();
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  const waiting = snapshot.threads.some((thread) => thread.status === "waiting");

  async function remove(id: string) {
    setRemoving(null);
    await call(workspace.id, "threads.remove", { threadId: id }).catch(sayError);
  }

  return (
    <>
      <Popover
        label="Chats"
        align="end"
        className="w-80"
        trigger={(props) => (
          <div className="relative">
            <IconButton
              label={waiting ? "Chats, one needs your approval" : "Chats"}
              icon={MessagesSquare}
              {...props}
            />
            {waiting && (
              <span className="pointer-events-none absolute top-1 right-1 size-2 rounded-full bg-warn" />
            )}
          </div>
        )}
      >
        <ThreadList onRemove={setRemoving} />
      </Popover>
      {removing && (
        <ConfirmDialog
          title="Delete this chat?"
          action="Delete chat"
          onConfirm={() => remove(removing.id)}
          onClose={() => setRemoving(null)}
        >
          “{removing.title}” will be gone for everyone. Your app and your records stay as they are.
        </ConfirmDialog>
      )}
    </>
  );
}

/** Stays at the newest line until the reader scrolls up, then leaves them alone. */
function Scroller({
  threadId,
  follow,
  sending,
  children,
}: {
  threadId?: string;
  follow: unknown;
  sending: unknown;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [away, setAway] = useState(false);

  const toEnd = useCallback(() => box.current?.scrollTo({ top: box.current.scrollHeight }), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: opening a chat or sending always goes to the end
  useEffect(() => {
    pinned.current = true;
    toEnd();
  }, [threadId, sending]);

  useEffect(() => {
    if (!content.current) return;
    const observer = new ResizeObserver(() => pinned.current && toEnd());
    observer.observe(content.current);
    return () => observer.disconnect();
  }, [toEnd]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: follows new text as it arrives
  useEffect(() => {
    if (pinned.current) toEnd();
  }, [follow]);

  function track() {
    const element = box.current;
    if (!element) return;
    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < NEAR;
    setAway(!pinned.current);
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} onScroll={track} className="h-full overflow-y-auto overscroll-contain px-2.5 py-3">
        <div ref={content} className="mx-auto flex min-h-full max-w-2xl flex-col gap-2.5">
          {children}
        </div>
      </div>
      {away && (
        <Button
          size="s"
          icon={ArrowDown}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 shadow-float"
          onClick={() => {
            pinned.current = true;
            toEnd();
          }}
        >
          Newest
        </Button>
      )}
    </div>
  );
}

/** Reads a reply out once, when it is complete, instead of word by word. */
function Announcer({ status, reply }: { status: Thread["status"]; reply?: Message }) {
  const before = useRef(status);
  const [text, setText] = useState("");
  useEffect(() => {
    if (before.current === status) return;
    before.current = status;
    if (status === "running") setText("The assistant is working.");
    else if (status === "waiting") setText("The assistant needs your approval.");
    else if (reply?.role === "assistant") {
      const words = reply.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join(" ");
      setText(reply.status === "failed" ? `The reply failed. ${reply.error ?? ""}` : words || "Done.");
    }
  }, [status, reply]);
  return (
    <p aria-live="polite" className="sr-only">
      {text}
    </p>
  );
}
