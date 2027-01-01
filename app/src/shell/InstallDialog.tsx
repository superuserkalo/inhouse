import { useEffect } from "react";
import { installPrompt, installSteps } from "../lib/install.ts";
import { useStore } from "../lib/store.ts";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";

/** Uses the browser's own install window where there is one, and explains the menu everywhere else. */
export function InstallDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const prompt = useStore(installPrompt);
  const { where, steps } = installSteps();

  // biome-ignore lint/correctness/useExhaustiveDependencies: asks once, when the dialog opens
  useEffect(() => {
    if (prompt) install();
  }, []);

  async function install() {
    if (!prompt) return;
    await prompt.prompt().catch(() => null);
    installPrompt.set(null);
    onClose();
  }

  return (
    <Dialog
      title={`Install ${name}`}
      onClose={onClose}
      footer={
        prompt ? (
          <Button kind="primary" onClick={install}>
            Install
          </Button>
        ) : (
          <Button onClick={onClose}>Done</Button>
        )
      }
    >
      <p className="text-muted">It gets its own window and icon, like any other app.</p>
      {!prompt && (
        <div className="mt-4 rounded-m bg-surface p-3.5">
          <h3 className="font-semibold">{where}</h3>
          <ol className="mt-2 grid list-decimal gap-1.5 pl-5">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      )}
    </Dialog>
  );
}
