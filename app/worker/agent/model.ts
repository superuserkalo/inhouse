import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createAI } from "agents/models/ai-sdk";
import type { LanguageModel } from "ai";
import type { Workspace } from "../workspace.ts";

export async function languageModel(workspace: Workspace, env: Env): Promise<LanguageModel> {
  const { provider, model, baseUrl, key } = workspace.modelSettings();
  const apiKey = key ? await workspace.unseal(key) : undefined;
  switch (provider) {
    case "anthropic":
      return createAnthropic({ apiKey })(model);
    case "openai-compatible":
      return createOpenAICompatible({ name: "custom", baseURL: baseUrl as string, apiKey })(model);
    case "cloudflare":
      // Some models think at full length unless told otherwise, which leaves people waiting for minutes.
      return createAI({ binding: env.AI }).languageModel(model, { reasoningEffort: "low" });
  }
}
