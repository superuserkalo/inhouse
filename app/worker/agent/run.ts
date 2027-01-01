import { isStepCount, type ModelMessage, streamText, type ToolSet } from "ai";
import type { Actor, Message, Part } from "../../shared/types.ts";
import { canBuild, visibleBlueprint } from "../access.ts";
import { shortId } from "../crypto.ts";
import { message as text } from "../errors.ts";
import type { Workspace } from "../workspace.ts";
import { languageModel } from "./model.ts";
import { instructions } from "./prompt.ts";
import { buildTools } from "./tools.ts";
import { publicUrl } from "./website.ts";

const MAX_STEPS = 60;

/** One reply of the assistant: talks to the model, runs its tools and streams both to open browsers. */
export async function runTurn(
  workspace: Workspace,
  threadId: string,
  actor: Actor,
  stop: AbortSignal,
): Promise<void> {
  const reply: Message = {
    id: shortId(),
    threadId,
    role: "assistant",
    parts: [],
    status: "running",
    createdAt: Date.now(),
  };
  const save = () => {
    if (!workspace.store.get("thread", threadId)) return;
    workspace.store.putMessage(reply);
    workspace.pushThread(threadId, { type: "message", message: reply });
  };
  const stream = new TextStream((delta) =>
    workspace.pushThread(threadId, { type: "delta", threadId, messageId: reply.id, text: delta }),
  );
  const steps = new Map<string, Extract<Part, { type: "step" }>>();
  const setStep = (id: string, patch: Partial<Extract<Part, { type: "step" }>>) => {
    stream.flush();
    let step = steps.get(id);
    if (!step) {
      step = { type: "step", id, label: "Working", status: "running" };
      steps.set(id, step);
      reply.parts.push(step);
    }
    Object.assign(step, patch);
    save();
  };

  try {
    const thread = workspace.store.get("thread", threadId);
    if (!thread) return;
    const agent = workspace.store.get("agent", thread.agentId) ?? workspace.store.get("agent", "assistant");
    if (!agent) throw new Error("This agent no longer exists.");
    save();

    const history = workspace.store.history(threadId).filter((m) => m.id !== reply.id);
    const builds = agent.canBuild && canBuild(actor) && actor.userId !== "routine";
    await workspace.mcp.waitForConnections({ timeout: 8000 });
    const written = new Set(
      history
        .filter((m) => m.role === "user" && m.by)
        .flatMap((m) =>
          [
            ...textOf(m)
              .toLowerCase()
              .matchAll(/(?:[a-z0-9-]+\.)+[a-z]{2,}/g),
          ].map(([host]) => host),
        ),
    );
    let waiting = false;
    const toolbox = buildTools(
      workspace,
      {
        actor,
        agent,
        threadId,
        mentioned: (address) => {
          try {
            const { hostname } = publicUrl(address);
            return written.has(hostname) || written.has(hostname.replace(/^www\./, ""));
          } catch {
            return false;
          }
        },
        asked: (approvalId) => {
          waiting = true;
          reply.parts.push({ type: "approval", approvalId });
        },
      },
      builds,
    );
    const label = (name: string, input: unknown) => {
      try {
        return toolbox[name]?.label(input as never) ?? name;
      } catch {
        return "Working";
      }
    };

    const live = visibleBlueprint(actor, workspace.store.live.get());
    const counts = await workspace.data("live").counts();
    const result = streamText({
      model: await languageModel(workspace, workspace.bindings),
      instructions: instructions({
        builds,
        agent,
        actor,
        thread,
        live,
        draft: workspace.store.draft.get(),
        counts: Object.fromEntries(live.tables.map(({ id }) => [id, counts[id] ?? 0])),
        recent: recentSteps(history),
        now: new Date(),
      }),
      messages: toModelMessages(history),
      tools: Object.fromEntries(Object.entries(toolbox).map(([name, { tool }]) => [name, tool])) as ToolSet,
      stopWhen: [isStepCount(MAX_STEPS), () => waiting],
      abortSignal: stop,
      maxOutputTokens: 32_000,
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
      onError: () => {},
    });

    for await (const part of result.stream) {
      switch (part.type) {
        case "text-delta": {
          const last = reply.parts.at(-1);
          if (last?.type === "text") {
            last.text += part.text;
            stream.add(part.text);
          } else if (part.text.trim()) {
            reply.parts.push({ type: "text", text: part.text.trimStart() });
            save();
          }
          break;
        }
        case "tool-input-start":
          setStep(part.id, { label: startLabel(part.toolName) });
          break;
        case "tool-call":
          setStep(part.toolCallId, { label: label(part.toolName, part.input) });
          break;
        case "tool-result":
          setStep(part.toolCallId, { status: "done" });
          break;
        case "tool-error":
          setStep(part.toolCallId, { status: "failed", detail: describeFailure(part.error) });
          break;
        case "error":
          throw part.error;
      }
    }
    stream.flush();
    reply.status = stop.aborted ? "stopped" : "done";
    if (reply.status === "done" && !reply.parts.length)
      throw new Error("The AI model answered with nothing.");
  } catch (error) {
    stream.flush();
    reply.status = stop.aborted ? "stopped" : "failed";
    if (!stop.aborted) {
      console.error("turn failed", error);
      reply.error = explain(error);
    }
  }
  for (const step of steps.values())
    if (step.status === "running") step.status = reply.status === "done" ? "done" : "failed";
  save();
}

/** Groups small pieces of text so a fast model does not send hundreds of socket messages per second. */
class TextStream {
  private pending = "";
  private last = 0;
  constructor(private send: (text: string) => void) {}
  add(text: string): void {
    this.pending += text;
    if (Date.now() - this.last > 40) this.flush();
  }
  flush(): void {
    if (!this.pending) return;
    this.send(this.pending);
    this.pending = "";
    this.last = Date.now();
  }
}

const START: Record<string, string> = {
  write_screen: "Building a screen",
  edit_screen: "Changing a screen",
  save_tables: "Setting up tables",
  add_example_rows: "Adding examples",
  reshape_rows: "Sorting the imported rows",
  query: "Looking at the data",
  read_website: "Reading the website",
  set_app: "Setting up the app",
};
const startLabel = (tool: string) => START[tool] ?? "Working";

/** Errors made for people are shown as they are. A malformed tool call only matters to the model, which tries again. */
const describeFailure = (error: unknown) =>
  text(error).startsWith("AI_") || (error instanceof Error && error.name.startsWith("AI_"))
    ? "Made a mistake here and tried again."
    : text(error).slice(0, 500);

const textOf = (message: Message) =>
  message.parts
    .filter((p) => p.type === "text")
    .map((p) => p.text)
    .join("\n\n");

function toModelMessages(history: Message[]): ModelMessage[] {
  return history.slice(-40).flatMap((message): ModelMessage[] => {
    const attached =
      message.role === "user"
        ? message.parts.flatMap((p) => (p.type === "step" ? [`[Attached] ${p.label}`] : []))
        : [];
    const content = [textOf(message), ...attached].filter(Boolean).join("\n");
    return content ? [{ role: message.role, content }] : [];
  });
}

const recentSteps = (history: Message[]) =>
  history
    .filter((m) => m.role === "assistant")
    .slice(-6)
    .flatMap((m) =>
      m.parts.flatMap((p) => (p.type === "step" && p.status === "done" ? [`- ${p.label}`] : [])),
    )
    .slice(-60);

function explain(error: unknown): string {
  const reason = text(error);
  if (/\b(401|403)\b|api.?key|unauthori[sz]ed|authentication/i.test(reason))
    return "The AI provider did not accept the key. Check it in Settings, AI model.";
  if (/workers paid|paid (plan|access)|upgrade to|\b402\b/i.test(reason))
    return "This AI model needs Cloudflare's paid plan. Choose another model in Settings, AI model, or upgrade your Cloudflare account.";
  if (/\b429\b|rate.?limit|quota|neurons|capacity/i.test(reason))
    return `The AI provider is at its limit right now. Wait a minute and try again. (${reason.slice(0, 160)})`;
  return `The AI model stopped with an error. Try again. (${reason.slice(0, 200)})`;
}
