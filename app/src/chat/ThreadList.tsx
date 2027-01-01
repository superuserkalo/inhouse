import type { Thread } from "@shared/types.ts";
import { CalendarClock, Ellipsis, Pencil, Search, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { call } from "../lib/api.ts";
import { ago } from "../lib/format.ts";
import { useCurrentThread, useWorkspace } from "../lib/workspace.ts";
import { Button, IconButton } from "../ui/Button.tsx";
import { cx } from "../ui/cx.ts";
import { inputLook } from "../ui/Field.tsx";
import { Menu, MenuItem, useClosePopover } from "../ui/Menu.tsx";
import { sayError } from "../ui/Toasts.tsx";

const SEARCH_FROM = 6;

export function ThreadList({ onRemove }: { onRemove: (thread: { id: string; title: string }) => void }) {
  const { snapshot } = useWorkspace();
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const threads = snapshot.threads
    .filter((thread) => titleOf(thread).toLowerCase().includes(search.trim().toLowerCase()))
    .sort(
      (a, b) => Number(b.status === "waiting") - Number(a.status === "waiting") || b.updatedAt - a.updatedAt,
    );

  if (!snapshot.threads.length) {
    return <p className="px-3 py-4 text-center text-sm text-muted">Your chats will be listed here.</p>;
  }

  return (
    <div className="grid gap-1.5">
      {snapshot.threads.length >= SEARCH_FROM && (
        <div className="relative">
          <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            aria-label="Search chats"
            placeholder="Search chats"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={cx(inputLook, "h-9 pl-9 text-sm phone:h-11 dark:bg-surface")}
          />
        </div>
      )}
      <ul className="max-h-[min(28rem,70dvh)] overflow-y-auto">
        {threads.map((thread) =>
          renaming === thread.id ? (
            <Rename key={thread.id} thread={thread} onDone={() => setRenaming(null)} />
          ) : (
            <Item
              key={thread.id}
              thread={thread}
              onRename={() => setRenaming(thread.id)}
              onRemove={() => onRemove({ id: thread.id, title: titleOf(thread) })}
            />
          ),
        )}
      </ul>
      {!threads.length && (
        <p className="px-3 pb-3 text-center text-sm text-muted">No chat matches “{search}”.</p>
      )}
    </div>
  );
}

const titleOf = (thread: Thread) => thread.title || "New chat";

function Item({
  thread,
  onRename,
  onRemove,
}: {
  thread: Thread;
  onRename: () => void;
  onRemove: () => void;
}) {
  const { workspace, snapshot } = useWorkspace();
  const close = useClosePopover();
  const current = useCurrentThread()?.id === thread.id;
  const agent = snapshot.agents.find(({ id }) => id === thread.agentId);
  const facts = [agent && !agent.builtin && agent.name, ago(thread.updatedAt)].filter(Boolean).join(", ");

  return (
    <li className={cx("group flex items-center rounded-m pr-1", current ? "bg-accent-soft" : "hover-tone")}>
      <button
        type="button"
        aria-current={current || undefined}
        onClick={() => {
          workspace.show(thread.id);
          close();
        }}
        className="min-w-0 flex-1 rounded-m px-3 py-2 text-left"
      >
        <span className="flex items-center gap-2">
          {thread.routineId && (
            <CalendarClock size={15} className="shrink-0 text-muted" aria-label="Started by a routine" />
          )}
          <span className="truncate font-medium">{titleOf(thread)}</span>
        </span>
        <span className="block truncate text-sm text-muted">
          {thread.status === "waiting" && (
            <span className="font-medium text-warn">Needs your approval, </span>
          )}
          {thread.status === "running" && <span className="font-medium text-ink">Working, </span>}
          {facts}
        </span>
      </button>
      <Menu
        label={`Options for ${titleOf(thread)}`}
        align="end"
        trigger={(props) => (
          <IconButton label={`Options for ${titleOf(thread)}`} icon={Ellipsis} {...props} />
        )}
      >
        <MenuItem icon={Pencil} onSelect={() => onRename()}>
          Rename
        </MenuItem>
        <MenuItem icon={Trash2} danger onSelect={onRemove}>
          Delete
        </MenuItem>
      </Menu>
    </li>
  );
}

function Rename({ thread, onDone }: { thread: Thread; onDone: () => void }) {
  const { workspace } = useWorkspace();
  const [title, setTitle] = useState(titleOf(thread));

  function save(event: FormEvent) {
    event.preventDefault();
    onDone();
    if (title.trim()) {
      call(workspace.id, "threads.rename", { threadId: thread.id, title: title.trim() }).catch(sayError);
    }
  }

  return (
    <li>
      <form onSubmit={save} className="flex items-center gap-1.5 p-1">
        <input
          // biome-ignore lint/a11y/noAutofocus: the person just chose to rename
          autoFocus
          aria-label="Chat name"
          value={title}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
          onFocus={(event) => event.target.select()}
          className={cx(inputLook, "h-9 phone:h-11 dark:bg-surface")}
        />
        <Button type="submit" kind="primary" size="s">
          Save
        </Button>
      </form>
    </li>
  );
}
