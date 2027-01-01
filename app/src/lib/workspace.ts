import type { ClientEvent, Message, ServerEvent, Snapshot, Target, Thread, Upload } from "@shared/types.ts";
import { createContext, useContext, useEffect, useState } from "react";
import { call, errorText } from "./api.ts";
import { count } from "./format.ts";
import { Store, useStore } from "./store.ts";

type Check = Extract<ServerEvent, { type: "check" }>;
type Connection = "connecting" | "open" | "reconnecting" | "signed-out" | "deleted";

const SIGNED_OUT = 4001;
const DELETED = 4004;

interface Conversation {
  messages: Message[];
  loaded: boolean;
  error?: string;
  /** Shown until the server has saved it. */
  sending?: { text: string; files: string[] };
}

/** What is in the chat box but not sent yet. */
export interface Draft {
  text: string;
  uploads: Upload[];
}

export const NO_DRAFT: Draft = { text: "", uploads: [] };

const EMPTY: Conversation = { messages: [], loaded: false };
const NEW: Conversation = { messages: [], loaded: true };

/** One socket per workspace. The snapshot it pushes is the only source of truth. */
export class Workspace {
  readonly snapshot = new Store<Snapshot | null>(null);
  readonly connection = new Store<Connection>("connecting");
  readonly conversations = new Store<Record<string, Conversation>>({});
  readonly checks = new Store<Check[]>([]);
  /** The open chat. Null is a new one, `undefined` means nothing was chosen yet. */
  readonly openThread = new Store<string | null | undefined>(undefined);
  /** The agent a new chat will start with. */
  readonly nextAgent = new Store<string | undefined>(undefined);
  readonly composer = new Store<Draft>(NO_DRAFT);
  /** Counts requests to bring the chat box into view. */
  readonly attention = new Store(0);
  private dataListeners = new Set<(target: Target, tables: string[]) => void>();
  private socket: WebSocket | null = null;
  private attempts = 0;
  private timer = 0;
  private closed = false;

  constructor(readonly id: string) {
    this.connect();
    window.addEventListener("online", this.retryNow);
    document.addEventListener("visibilitychange", this.retryNow);
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    window.removeEventListener("online", this.retryNow);
    document.removeEventListener("visibilitychange", this.retryNow);
    this.socket?.close();
  }

  show(threadId: string | null, agentId?: string) {
    this.openThread.set(threadId);
    this.nextAgent.set(agentId);
    if (threadId) localStorage.setItem(`thread:${this.id}`, threadId);
    this.attention.set(this.attention.get() + 1);
  }

  /** Puts text in the chat box for the person to finish and send. */
  ask(text: string) {
    this.composer.set({ ...this.composer.get(), text });
    this.attention.set(this.attention.get() + 1);
  }

  /** Sends to the open chat, or starts one. Puts the text back in the box when that fails. */
  async submit({ text, uploads }: Draft) {
    this.composer.set(NO_DRAFT);
    try {
      const snapshot = this.snapshot.get();
      const open = this.currentThread();
      let threadId = snapshot && canAnswer(snapshot, open) ? open?.id : undefined;
      if (!threadId) {
        const thread = await call(this.id, "threads.create", { agentId: this.nextAgent.get() });
        threadId = thread.id;
        this.edit(threadId, (now) => ({ ...now, loaded: true }));
        this.show(threadId);
      }
      const files = count(uploads.length, "spreadsheet");
      await this.sendMessage(threadId, text.trim() || `Use the attached ${files}.`, uploads);
    } catch (error) {
      if (this.composer.get() === NO_DRAFT) this.composer.set({ text, uploads });
      throw error;
    }
  }

  currentThread(): Thread | undefined {
    const snapshot = this.snapshot.get();
    return snapshot ? pickThread(snapshot, this.openThread.get()) : undefined;
  }

  send(event: ClientEvent) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(event));
  }

  onData(listener: (target: Target, tables: string[]) => void) {
    this.dataListeners.add(listener);
    return () => {
      this.dataListeners.delete(listener);
    };
  }

  finishCheck(id: string) {
    this.checks.set(this.checks.get().filter((check) => check.id !== id));
  }

  async loadMessages(threadId: string) {
    try {
      const messages = await call(this.id, "threads.messages", { threadId });
      this.edit(threadId, (now) => {
        const known = new Set(messages.map((message) => message.id));
        const last = messages.at(-1)?.createdAt ?? 0;
        const newer = now.messages.filter((message) => !known.has(message.id) && message.createdAt >= last);
        return { ...now, messages: [...messages, ...newer], loaded: true, error: undefined };
      });
    } catch (error) {
      this.edit(threadId, (now) => ({ ...now, loaded: true, error: errorText(error) }));
    }
  }

  async sendMessage(threadId: string, text: string, uploads: Upload[] = []) {
    this.edit(threadId, (now) => ({
      ...now,
      sending: { text, files: uploads.map((upload) => upload.name) },
    }));
    try {
      const message = await call(
        this.id,
        "chat.send",
        uploads.length ? { threadId, text, uploads } : { threadId, text },
      );
      this.receive(message);
    } finally {
      this.edit(threadId, (now) => ({ ...now, sending: undefined }));
    }
  }

  private connect() {
    const url = new URL(`/api/w/${this.id}/socket`, window.location.href);
    url.protocol = url.protocol.replace("http", "ws");
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onopen = () => {
      const again = this.attempts > 0 || this.snapshot.get() !== null;
      this.attempts = 0;
      this.connection.set("open");
      if (again)
        for (const threadId of Object.keys(this.conversations.get())) void this.loadMessages(threadId);
    };
    socket.onmessage = ({ data }) => this.handle(JSON.parse(data as string) as ServerEvent);
    socket.onclose = ({ code }) => {
      if (this.closed || this.socket !== socket) return;
      if (code === SIGNED_OUT) return this.connection.set("signed-out");
      if (code === DELETED) return this.connection.set("deleted");
      this.connection.set(this.snapshot.get() ? "reconnecting" : "connecting");
      this.timer = window.setTimeout(() => this.connect(), Math.min(15_000, 500 * 2 ** this.attempts++));
    };
  }

  private retryNow = () => {
    const ended = this.connection.get() === "signed-out" || this.connection.get() === "deleted";
    if (ended || document.visibilityState !== "visible" || this.socket?.readyState !== WebSocket.CLOSED)
      return;
    clearTimeout(this.timer);
    this.connect();
  };

  private handle(event: ServerEvent) {
    switch (event.type) {
      case "snapshot":
        return this.snapshot.set(event.snapshot);
      case "message":
        return this.receive(event.message);
      case "delta":
        return this.edit(event.threadId, (now) => ({
          ...now,
          messages: now.messages.map((message) =>
            message.id === event.messageId
              ? { ...message, parts: append(message.parts, event.text) }
              : message,
          ),
        }));
      case "data":
        for (const listener of this.dataListeners) listener(event.target, event.tables);
        return;
      case "check":
        if (document.visibilityState === "visible") this.checks.set([...this.checks.get(), event]);
    }
  }

  private receive(message: Message) {
    this.edit(message.threadId, (now) => {
      const at = now.messages.findIndex((other) => other.id === message.id);
      const messages = at < 0 ? [...now.messages, message] : now.messages.with(at, message);
      return { ...now, messages, sending: message.role === "user" ? undefined : now.sending };
    });
  }

  private edit(threadId: string, change: (now: Conversation) => Conversation) {
    const all = this.conversations.get();
    this.conversations.set({ ...all, [threadId]: change(all[threadId] ?? EMPTY) });
  }
}

function append(parts: Message["parts"], text: string): Message["parts"] {
  const last = parts.at(-1);
  if (last?.type === "text") return parts.with(-1, { type: "text", text: last.text + text });
  return [...parts, { type: "text", text }];
}

/** The chosen chat, else the last one used here, else the newest the person started. */
function pickThread({ id, me, threads }: Snapshot, chosen: string | null | undefined) {
  if (chosen === null) return undefined;
  const last = chosen ?? localStorage.getItem(`thread:${id}`);
  const newest = threads
    .filter((thread) => thread.createdBy === me.userId)
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  return threads.find((thread) => thread.id === last) ?? newest;
}

export function useCurrentThread() {
  const { workspace, snapshot } = useWorkspace();
  return pickThread(snapshot, useStore(workspace.openThread));
}

export const WorkspaceContext = createContext<{ workspace: Workspace; snapshot: Snapshot } | null>(null);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace needs a WorkspaceContext");
  return value;
}

export function useWorkspaceConnection(id: string) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  useEffect(() => {
    const opened = new Workspace(id);
    setWorkspace(opened);
    return () => opened.close();
  }, [id]);
  return workspace?.id === id ? workspace : null;
}

export function useConversation(workspace: Workspace, threadId: string | null): Conversation {
  const all = useStore(workspace.conversations);
  const loaded = threadId ? all[threadId]?.loaded : true;
  useEffect(() => {
    if (threadId && !loaded) void workspace.loadMessages(threadId);
  }, [workspace, threadId, loaded]);
  return threadId ? (all[threadId] ?? EMPTY) : NEW;
}

/** People write in their own chats. Admins can also answer the ones a routine started. */
export const canAnswer = (snapshot: Snapshot, thread: Thread | undefined) =>
  !thread ||
  thread.createdBy === snapshot.me.userId ||
  (thread.routineId !== undefined && canBuild(snapshot));

/** Owners, admins and demo guests. Everyone else only uses the app. */
export const canBuild = (snapshot: Snapshot) => snapshot.draft !== null;
