import type { Draft } from "./workspace.ts";

const waiting = new Map<string, Draft>();

/** Carries the first message from the start page into the new workspace, where it is sent. */
export const handOver = (workspaceId: string, draft: Draft) => waiting.set(workspaceId, draft);

export function takeOver(workspaceId: string) {
  const draft = waiting.get(workspaceId);
  waiting.delete(workspaceId);
  return draft;
}
