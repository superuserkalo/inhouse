import type { DataRequest, ScreenReport, ServerEvent } from "@shared/types.ts";
import { useEffect, useRef, useState } from "react";
import { workspaceData } from "../lib/api.ts";
import { useStore } from "../lib/store.ts";
import { useWorkspace } from "../lib/workspace.ts";
import { Frame } from "./Frame.tsx";

const AT_ONCE = 2;
const LIMIT = 8000;
const SETTLE = 300;

/** Renders draft screens out of sight when the assistant asks whether they work. */
export function Checker() {
  const { workspace } = useWorkspace();
  const [check] = useStore(workspace.checks);
  return check ? <Run key={check.id} check={check} /> : null;
}

function Run({ check }: { check: Extract<ServerEvent, { type: "check" }> }) {
  const { workspace } = useWorkspace();
  const [reports, setReports] = useState<ScreenReport[]>([]);
  const left = check.screens.filter((screen) => !reports.some((report) => report.screen === screen));

  useEffect(() => {
    if (left.length) return;
    workspace.send({ type: "checked", id: check.id, reports });
    workspace.finishCheck(check.id);
  }, [workspace, check.id, left.length, reports]);

  return (
    <div aria-hidden inert className="pointer-events-none fixed top-0 left-0 -z-10 opacity-0">
      {left.slice(0, AT_ONCE).map((screen) => (
        <Probe
          key={screen}
          screenId={screen}
          onReport={(report) => setReports((now) => [...now, { screen, ...report }])}
        />
      ))}
    </div>
  );
}

function Probe({
  screenId,
  onReport,
}: {
  screenId: string;
  onReport: (report: Omit<ScreenReport, "screen">) => void;
}) {
  const { workspace, snapshot } = useWorkspace();
  const screen = snapshot.draft?.screens.find(({ id }) => id === screenId);
  const report = useRef(onReport);
  report.current = onReport;
  const settled = useRef(0);

  useEffect(() => {
    const timer = setTimeout(
      () =>
        report.current({
          ok: false,
          error: `The screen did not finish loading within ${LIMIT / 1000} seconds.`,
        }),
      LIMIT,
    );
    return () => {
      clearTimeout(timer);
      clearTimeout(settled.current);
    };
  }, []);

  if (!snapshot.draft || !screen) return null;
  const { app, tables, screens } = snapshot.draft;

  return (
    <div className="absolute h-[800px] w-[1100px]">
      <Frame
        title={`Checking ${screen.name}`}
        init={{
          app,
          tables,
          screens: screens.map(({ id, name, icon }) => ({ id, name, icon })),
          screen: { id: screen.id, compiled: screen.compiled },
          params: {},
          me: snapshot.me,
          dark: false,
        }}
        request={(request) => readOnly(workspace.id, request)}
        onEvent={(event) => {
          if (event.type === "error") report.current({ ok: false, error: event.message });
          else if (event.type === "ready") {
            clearTimeout(settled.current);
            settled.current = window.setTimeout(() => report.current({ ok: true, text: event.text }), SETTLE);
          }
        }}
      />
    </div>
  );
}

function readOnly(workspace: string, request: DataRequest) {
  if (request.op === "add" || request.op === "update" || request.op === "remove") {
    throw new Error(
      "The screen changed records while it was loading. Only do that when someone asks for it.",
    );
  }
  return workspaceData(workspace, "draft", request);
}
