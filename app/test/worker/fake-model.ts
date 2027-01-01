/**
 * Stands in for an AI provider. A test writes the whole conversation into its message:
 * { "script": [{ "tool": "save_tables", "args": {…} }, { "text": "Done" }] }
 * and each request plays the next entry.
 */
export async function fakeModel(request: Request): Promise<Response> {
  const body = (await request.json()) as { messages: { role: string; content: unknown }[] };
  const lastUser = body.messages.findLastIndex((m) => m.role === "user");
  const content = body.messages[lastUser]?.content;
  const text = typeof content === "string" ? content : JSON.stringify(content);
  const played = body.messages.slice(lastUser + 1).filter((m) => m.role === "assistant").length;
  let script: { text?: string; tool?: string; args?: unknown }[] = [{ text: `Heard: ${text}` }];
  try {
    script = JSON.parse(text.split("\n[Attached]")[0] as string).script;
  } catch {}
  const entry = script[played] ?? { text: "Finished." };
  const delta = entry.tool
    ? {
        tool_calls: [
          {
            index: 0,
            id: `call-${played}`,
            type: "function",
            function: { name: entry.tool, arguments: JSON.stringify(entry.args ?? {}) },
          },
        ],
      }
    : { content: entry.text };
  const chunks = [
    { choices: [{ index: 0, delta: { role: "assistant", ...delta }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: entry.tool ? "tool_calls" : "stop" }] },
  ];
  return new Response(
    `${chunks.map((c) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 0, model: "fake", ...c })}\n\n`).join("")}data: [DONE]\n\n`,
    { headers: { "content-type": "text/event-stream" } },
  );
}
