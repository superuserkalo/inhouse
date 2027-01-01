import type { Upload } from "@shared/types.ts";
import { ArrowUp, FileSpreadsheet, LoaderCircle, Paperclip, Square, X } from "lucide-react";
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useRef,
  useState,
} from "react";
import { errorText } from "../lib/api.ts";
import { count } from "../lib/format.ts";
import { MAX_FILES, readFiles, readPastedTable, SPREADSHEETS } from "../lib/uploads.ts";
import type { Draft } from "../lib/workspace.ts";
import { cx } from "../ui/cx.ts";

interface Props {
  draft: Draft;
  onDraft: (change: (now: Draft) => Draft) => void;
  onSend: (draft: Draft) => void;
  onStop?: () => void;
  running?: boolean;
  sending?: boolean;
  disabled?: boolean;
  label: string;
  placeholder: string;
  sendLabel?: ReactNode;
  tall?: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
}

/** The one text box of Inhouse: type, paste cells, or drop a spreadsheet. */
export function Composer({
  draft,
  onDraft,
  onSend,
  onStop,
  running,
  sending,
  disabled,
  label,
  placeholder,
  sendLabel,
  tall,
  inputRef,
}: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState("");
  const empty = !draft.text.trim() && !draft.uploads.length;
  const blocked = empty || sending || disabled || reading;

  function send() {
    if (running) setNote("You can send this when the reply is finished, or stop it first.");
    else if (!blocked) onSend(draft);
  }

  async function attach(read: () => Promise<Upload[]>) {
    setNote("");
    setReading(true);
    try {
      const uploads = await read();
      if (draft.uploads.length + uploads.length > MAX_FILES) {
        throw new Error(
          `You can attach up to ${MAX_FILES} tables at once. Send these first, then add the rest.`,
        );
      }
      onDraft((now) => ({ ...now, uploads: [...now.uploads, ...uploads] }));
    } catch (error) {
      setNote(errorText(error));
    }
    setReading(false);
  }

  function paste(event: ClipboardEvent) {
    const files = [...event.clipboardData.files];
    const text = event.clipboardData.getData("text/plain");
    if (files.length && !text) {
      event.preventDefault();
      void attach(() => readFiles(files));
    } else if (/\t/.test(text) && /\n./.test(text)) {
      event.preventDefault();
      void attach(async () => {
        const table = await readPastedTable(text);
        if (table) return [table];
        onDraft((now) => ({ ...now, text: now.text + text }));
        return [];
      });
    }
  }

  function key(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    const files = [...event.dataTransfer.files];
    if (files.length) void attach(() => readFiles(files));
  }

  return (
    <div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: dropping is an extra to the attach button */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cx(
          "rounded-panel bg-surface has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-ink",
          over && "bg-accent-soft",
        )}
      >
        {draft.uploads.length > 0 && (
          <ul aria-label="Attached spreadsheets" className="flex flex-wrap gap-2 px-3 pt-3">
            {draft.uploads.map((upload) => (
              <li
                key={upload.name}
                className="flex max-w-full items-center gap-2 rounded-m bg-raised py-1 pr-1 pl-3 text-sm"
              >
                <FileSpreadsheet size={16} className="shrink-0 text-muted" aria-hidden />
                <span className="truncate font-medium">{upload.name}</span>
                <span className="shrink-0 text-muted">{count(upload.rows.length, "row")}</span>
                <button
                  type="button"
                  aria-label={`Remove ${upload.name}`}
                  onClick={() =>
                    onDraft((now) => ({ ...now, uploads: now.uploads.filter((other) => other !== upload) }))
                  }
                  className="hover-tone grid size-7 shrink-0 place-items-center rounded-small phone:size-11"
                >
                  <X size={15} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={inputRef}
          aria-label={label}
          placeholder={placeholder}
          value={draft.text}
          rows={tall ? 4 : 2}
          onChange={({ target }) => onDraft((now) => ({ ...now, text: target.value }))}
          onKeyDown={key}
          onPaste={paste}
          className={cx(
            "field-sizing-content block w-full resize-none bg-transparent outline-none",
            tall ? "max-h-80 min-h-32 px-5 pt-5 pb-2 text-lg" : "max-h-60 min-h-16 px-4 pt-3.5 pb-1",
          )}
        />
        <div className={cx("flex items-center justify-between gap-2", tall ? "p-3" : "p-2")}>
          <input
            ref={picker}
            type="file"
            accept={SPREADSHEETS}
            multiple
            hidden
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              if (files.length) void attach(() => readFiles(files));
            }}
          />
          <button
            type="button"
            aria-label="Attach a spreadsheet"
            title="Attach a spreadsheet"
            onClick={() => picker.current?.click()}
            className="hover-tone flex h-9 items-center gap-2 rounded-m px-2.5 text-sm text-muted hover:text-ink phone:h-11"
          >
            {reading ? (
              <LoaderCircle size={18} className="animate-spin" aria-hidden />
            ) : (
              <Paperclip size={18} aria-hidden />
            )}
            {tall && "Add a spreadsheet"}
          </button>
          {running && onStop ? (
            <button
              type="button"
              aria-label="Stop"
              title="Stop"
              onClick={onStop}
              className="grid size-9 place-items-center rounded-m bg-raised text-ink phone:size-11"
            >
              <Square size={14} fill="currentColor" aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              aria-label={typeof sendLabel === "string" ? undefined : "Send"}
              title={sendLabel ? undefined : "Send"}
              disabled={blocked}
              onClick={send}
              className={cx(
                "flex h-9 items-center justify-center gap-2 rounded-m font-medium disabled:bg-raised disabled:text-muted phone:h-11",
                sendLabel ? "px-4" : "w-9 phone:w-11",
                "bg-accent text-accent-ink",
              )}
            >
              {sendLabel}
              {sending ? (
                <LoaderCircle size={18} className="animate-spin" aria-hidden />
              ) : (
                <ArrowUp size={18} aria-hidden />
              )}
            </button>
          )}
        </div>
      </div>
      <p aria-live="polite" className={cx("px-2 text-sm text-muted", note && "pt-2")}>
        {note}
      </p>
    </div>
  );
}
