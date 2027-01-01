import type { Message, Part } from "@shared/types.ts";
import { FileSpreadsheet, RotateCcw } from "lucide-react";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { ApprovalCard } from "./ApprovalCard.tsx";
import { Markdown } from "./Markdown.tsx";
import { type Step, Steps } from "./Steps.tsx";

type Block = Exclude<Part, { type: "step" }> | { type: "steps"; steps: Step[] };

/** Puts neighbouring steps together and drops empty text between them. */
function group(parts: Part[]): Block[] {
  const blocks: Block[] = [];
  for (const part of parts) {
    const last = blocks.at(-1);
    if (part.type === "text" && !part.text.trim()) continue;
    if (part.type !== "step") blocks.push(part);
    else if (last?.type === "steps") last.steps.push(part);
    else blocks.push({ type: "steps", steps: [part] });
  }
  return blocks;
}

export function UserBubble({ text, files = [], by }: { text: string; files?: string[]; by?: string }) {
  return (
    <div className="ml-auto grid max-w-[86%] justify-items-end gap-1.5">
      {by && <span className="text-sm text-muted">{by}</span>}
      {files.map((file) => (
        <span key={file} className="flex items-center gap-1.5 rounded-bubble bg-raised px-3 py-1.5 text-sm">
          <FileSpreadsheet size={14} aria-hidden /> {file}
        </span>
      ))}
      {text && (
        <p className="rounded-bubble bg-accent px-3 py-1.75 whitespace-pre-wrap text-accent-ink [overflow-wrap:anywhere]">
          {text}
        </p>
      )}
    </div>
  );
}

/** The server notes an import as "jobs: 120 rows, imported as the draft table …". */
function fileLabel(label: string) {
  const [, name, rows] = /^(.+): ([\d.,]+) rows\b/.exec(label) ?? [];
  return name ? `${name}, ${rows} rows` : label;
}

export function MessageView({ message, onRetry }: { message: Message; onRetry?: () => void }) {
  const { snapshot } = useWorkspace();

  if (message.role === "user") {
    const text = message.parts.map((part) => (part.type === "text" ? part.text : "")).join("\n");
    const files = message.parts.flatMap((part) => (part.type === "step" ? [fileLabel(part.label)] : []));
    return (
      <UserBubble
        text={text}
        files={files}
        by={message.by && message.by !== snapshot.me.name ? message.by : undefined}
      />
    );
  }

  const blocks = group(message.parts);
  const running = message.status === "running";
  const waiting = message.parts.some(
    (part) =>
      part.type === "approval" &&
      snapshot.approvals.some((approval) => approval.id === part.approvalId && approval.status === "waiting"),
  );
  const lastBlock = blocks.at(-1);
  const quiet =
    running && !waiting && !(lastBlock?.type === "steps" && lastBlock.steps.at(-1)?.status === "running");

  return (
    <article aria-label="Reply" className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      {blocks.map((block, index) => {
        const key = `${block.type}-${index}`;
        if (block.type === "text")
          return (
            <div
              key={key}
              className="max-w-[92%] justify-self-start rounded-bubble bg-card px-3 py-1.75 has-[table,pre]:w-full has-[table,pre]:max-w-full"
            >
              <Markdown text={block.text} />
            </div>
          );
        if (block.type === "steps") {
          return <Steps key={key} steps={block.steps} running={running && block === lastBlock} />;
        }
        const approval = snapshot.approvals.find((other) => other.id === block.approvalId);
        return approval ? <ApprovalCard key={key} approval={approval} /> : null;
      })}
      {quiet && (
        <p className="animate-pulse px-3 py-1 text-sm text-muted">{blocks.length ? "Working" : "Thinking"}</p>
      )}
      {message.status === "failed" && (
        <Ended text={message.error ?? "The assistant could not finish this."} failed onRetry={onRetry} />
      )}
      {message.status === "stopped" && <Ended text="You stopped this reply." onRetry={onRetry} />}
    </article>
  );
}

function Ended({ text, failed, onRetry }: { text: string; failed?: boolean; onRetry?: () => void }) {
  return (
    <div
      className={
        failed
          ? "grid gap-2.5 rounded-bubble bg-danger-soft p-3 text-danger"
          : "flex items-center justify-between gap-3 px-3 text-muted"
      }
    >
      <p className="text-sm [overflow-wrap:anywhere]">{text}</p>
      {onRetry && (
        <Button size="s" icon={RotateCcw} onClick={onRetry} className="justify-self-start">
          Try again
        </Button>
      )}
    </div>
  );
}
