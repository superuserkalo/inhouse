import type { ModelSettings } from "@shared/types.ts";
import { type FormEvent, useState } from "react";
import { call } from "../lib/api.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { cx } from "../ui/cx.ts";
import { TextField } from "../ui/Field.tsx";
import { say } from "../ui/Toasts.tsx";
import { DemoNote, Section, useAction } from "./parts.tsx";

type Provider = ModelSettings["provider"];

const PROVIDERS: { id: Provider; name: string; text: string; example: string }[] = [
  {
    id: "cloudflare",
    name: "Built in",
    text: "Runs on the Cloudflare account Inhouse is installed on. No key needed.",
    example: "@cf/zai-org/glm-5.3",
  },
  {
    id: "anthropic",
    name: "Anthropic",
    text: "Claude, with your own API key. Anthropic bills you directly.",
    example: "claude-opus-5-6",
  },
  {
    id: "openai-compatible",
    name: "Another service",
    text: "Any service with an OpenAI-compatible address, such as OpenRouter or a model on your own server.",
    example: "provider/model-name",
  },
];

export function ModelTab() {
  const { snapshot } = useWorkspace();
  const { model } = snapshot;
  return (
    <>
      {snapshot.me.role === "guest" && <DemoNote />}
      {model && <Form key={JSON.stringify(model)} saved={model} disabled={snapshot.me.role === "guest"} />}
    </>
  );
}

function Form({ saved, disabled }: { saved: ModelSettings; disabled: boolean }) {
  const { workspace } = useWorkspace();
  const [provider, setProvider] = useState<Provider>(saved.provider);
  const [model, setModel] = useState(saved.model);
  const [baseUrl, setBaseUrl] = useState(saved.baseUrl ?? "");
  const [key, setKey] = useState("");
  const { busy, run } = useAction();
  const chosen = PROVIDERS.find(({ id }) => id === provider);
  const keeps = saved.hasKey && saved.provider === provider && (saved.baseUrl ?? "") === baseUrl;

  function choose(next: Provider) {
    setProvider(next);
    setModel(
      next === saved.provider
        ? saved.model
        : next === "openai-compatible"
          ? ""
          : (PROVIDERS.find(({ id }) => id === next)?.example ?? ""),
    );
    setKey("");
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run("save", async () => {
      await call(workspace.id, "model.save", {
        provider,
        model: model.trim(),
        baseUrl: provider === "openai-compatible" ? baseUrl.trim() : undefined,
        key: key.trim() || undefined,
      });
      say("Saved. New replies use this model.");
    });
  }

  return (
    <Section
      page
      title="AI model"
      text="Every agent in this business uses this model. Stronger models build better screens and cost more."
    >
      <form onSubmit={save} className="grid gap-4">
        <fieldset disabled={disabled} className="grid gap-2">
          <legend className="sr-only">Service</legend>
          {PROVIDERS.map(({ id, name, text }) => (
            <label
              key={id}
              className={cx(
                "flex items-start gap-3 rounded-m p-4 has-focus-visible:outline-2 has-focus-visible:outline-ink",
                provider === id ? "bg-accent-soft" : "bg-surface",
              )}
            >
              <input
                type="radio"
                name="provider"
                checked={provider === id}
                onChange={() => choose(id)}
                className="mt-1 size-4 accent-accent outline-none"
              />
              <span>
                <span className="block font-semibold">{name}</span>
                <span className="block text-sm text-muted">{text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {provider === "openai-compatible" && (
          <TextField
            label="Address"
            type="url"
            required
            disabled={disabled}
            placeholder="https://openrouter.ai/api/v1"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
          />
        )}
        <TextField
          label="Model name"
          required
          disabled={disabled}
          spellCheck={false}
          placeholder={chosen?.example}
          value={model}
          onChange={(event) => setModel(event.target.value)}
        />
        {provider !== "cloudflare" && (
          <TextField
            label="API key"
            type="password"
            autoComplete="off"
            required={provider === "anthropic" && !keeps}
            disabled={disabled}
            hint={
              keeps
                ? "A key is saved. Leave this empty to keep it."
                : "Stored encrypted and never shown again."
            }
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        )}
        <Button
          type="submit"
          kind="primary"
          busy={busy !== null}
          disabled={disabled}
          className="justify-self-start"
        >
          Save
        </Button>
      </form>
    </Section>
  );
}
