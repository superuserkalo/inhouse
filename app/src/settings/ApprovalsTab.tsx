import { Decided } from "../chat/ApprovalCard.tsx";
import { call } from "../lib/api.ts";
import { ago } from "../lib/format.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { Empty, Row, Rows, Section, useAction } from "./parts.tsx";

const RECENT = 30;

export function ApprovalsTab() {
  const { workspace, snapshot } = useWorkspace();
  const { busy, run } = useAction();
  const waiting = snapshot.approvals.filter(({ status }) => status === "waiting");
  const decided = snapshot.approvals
    .filter(({ status }) => status !== "waiting")
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, RECENT);

  return (
    <>
      <Section
        page
        title="Approvals"
        text="Agents ask before they change live records or use another service. What you always allow is listed here."
      >
        {snapshot.rules.length ? (
          <Rows>
            {snapshot.rules.map(({ id, label, by, createdAt }) => (
              <Row key={id} title={label} text={`Allowed by ${by}, ${ago(createdAt)}`}>
                <Button
                  size="s"
                  busy={busy === id}
                  aria-label={`Remove: ${label}`}
                  onClick={() => run(id, () => call(workspace.id, "rules.remove", { id }))}
                >
                  Remove
                </Button>
              </Row>
            ))}
          </Rows>
        ) : (
          <Empty>Nothing is always allowed, so agents ask each time.</Empty>
        )}
      </Section>
      {waiting.length > 0 && (
        <Section title="Waiting for an answer">
          <Rows>
            {waiting.map(({ id, title, threadId, createdAt }) => (
              <Row key={id} title={title} text={ago(createdAt)}>
                <ButtonLink size="s" kind="primary" href={`/w/${workspace.id}?thread=${threadId}`}>
                  Open chat
                </ButtonLink>
              </Row>
            ))}
          </Rows>
        </Section>
      )}
      {decided.length > 0 && (
        <Section title="Recent decisions">
          <ul className="grid gap-1">
            {decided.map((approval) => (
              <li key={approval.id} className="rounded-[10px] bg-surface py-1.5">
                <Decided approval={approval} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
