import type { Approval } from "@shared/types.ts";
import { Check, CircleAlert, X } from "lucide-react";
import { useState } from "react";
import { call } from "../lib/api.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button } from "../ui/Button.tsx";
import { sayError } from "../ui/Toasts.tsx";

type Decision = "once" | "always" | "decline";

export function ApprovalCard({ approval }: { approval: Approval }) {
  const { workspace } = useWorkspace();
  const [busy, setBusy] = useState<Decision | null>(null);

  async function decide(decision: Decision) {
    setBusy(decision);
    await call(workspace.id, "approvals.decide", { id: approval.id, decision }).catch(sayError);
    setBusy(null);
  }

  if (approval.status !== "waiting") return <Decided approval={approval} />;

  return (
    <section
      aria-label={`Needs your approval: ${approval.title}`}
      className="grid gap-4 rounded-m bg-surface p-4"
    >
      <div>
        <p className="text-sm text-muted">Needs your approval</p>
        <h3 className="font-semibold">{approval.title}</h3>
      </div>
      <Preview approval={approval} />
      <div className="grid gap-2">
        <Button kind="primary" busy={busy === "once"} disabled={busy !== null} onClick={() => decide("once")}>
          Allow once
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button busy={busy === "always"} disabled={busy !== null} onClick={() => decide("always")}>
            Always allow
          </Button>
          <Button busy={busy === "decline"} disabled={busy !== null} onClick={() => decide("decline")}>
            Decline
          </Button>
        </div>
      </div>
    </section>
  );
}

function Preview({ approval }: { approval: Approval }) {
  if (!approval.preview.length) return null;
  return (
    <dl className="grid max-h-72 gap-2.5 overflow-y-auto rounded-m bg-raised p-3 text-sm">
      {approval.preview.map(({ label, value }, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: labels may repeat and the list never changes
        <div key={index}>
          <dt className="text-muted">{label}</dt>
          <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const DECIDED = {
  approved: { icon: Check, word: "Allowed" },
  declined: { icon: X, word: "Declined" },
  failed: { icon: CircleAlert, word: "Did not work" },
};

export function Decided({ approval }: { approval: Approval }) {
  if (approval.status === "waiting") return null;
  const { icon: Icon, word } = DECIDED[approval.status];
  return (
    <details className="text-sm text-muted">
      <summary className="flex min-h-8 list-none items-start gap-2 rounded-small py-1 hover:text-ink phone:min-h-11 phone:items-center [&::-webkit-details-marker]:hidden">
        <Icon size={15} className="mt-[3px] shrink-0 phone:mt-0" aria-hidden />
        <span>
          {word}
          {approval.decidedBy && ` by ${approval.decidedBy}`}: {approval.title}
        </span>
      </summary>
      <div className="mt-1 grid gap-2 pl-6">
        <Preview approval={approval} />
        {approval.result && <p className="[overflow-wrap:anywhere]">{approval.result}</p>}
      </div>
    </details>
  );
}
