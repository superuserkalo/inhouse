import type { Field, Row, Table, Value } from "@shared/types.ts";
import { type FormEvent, type KeyboardEvent, type ReactNode, useId, useMemo, useRef, useState } from "react";

import { ScreenError } from "../runtime.ts";
import {
  can,
  coerceValues,
  isEmpty,
  resolveField,
  resolveTable,
  titleField,
  visibleFields,
} from "../schema.ts";
import { addRow, removeRow, updateRow, useDebounced, useList, useReport, useRow } from "../store.ts";
import { toast } from "../toast.ts";
import { type Common, cx, dom, Icon, useBusy } from "../ui/base.tsx";
import {
  Checkbox,
  type Control,
  DateInput,
  DateTimeInput,
  FieldFrame,
  MoneyInput,
  NumberInput,
  Select,
  TextArea,
  TextInput,
  useControl,
} from "../ui/inputs.tsx";
import { Button, Loading, Notice, Problem } from "../ui/layout.tsx";
import { confirm, Dialog, Floating } from "../ui/overlay.tsx";
import { CellValue, findTable, rowTitle, useCellText } from "./cells.tsx";

/* ---------------------------------------------------------- Link picker */

interface LinkInputProps extends Control<string | null> {
  /** The table to pick a row from. */
  table: string;
  /** Lets people add a row that is not there yet. On by default. */
  create?: boolean;
}

/** Finds a row of another table by typing. Gives its id. */
export function LinkInput(props: LinkInputProps) {
  const target = findTable(props.table);
  const { value, error, change } = useControl(props);
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const open = text !== null;

  const all = useList(target ?? null, { limit: 1000 });
  const isBig = all.total > all.rows.length;
  const search = useDebounced((text ?? "").trim());
  const found = useList(isBig && search ? (target ?? null) : null, { search, limit: 50 });
  const known = all.rows.find((r) => r.id === value);
  const other = useRow(target?.id ?? props.table, value && !known && !all.loading && target ? value : null);

  if (!target)
    return (
      <FieldFrame props={props as Control<never>} error="The list to pick from is not available to you.">
        {(ids) => <input {...ids} className="field" disabled />}
      </FieldFrame>
    );

  const selected = known ?? other.row;
  const words = (text ?? "").toLowerCase().trim();
  const detail = visibleFields(target).find((f) => ["email", "phone"].includes(f.type));
  const label = (row: Row) => rowTitle(target, row);
  const options = (isBig && words ? found.rows : all.rows)
    .filter(
      (r) => !words || `${label(r)} ${detail ? (r[detail.id] ?? "") : ""}`.toLowerCase().includes(words),
    )
    .sort((a, b) => label(a).localeCompare(label(b)))
    .slice(0, 50);
  const isNew = !!words && !options.some((r) => label(r).toLowerCase() === words);
  const mayCreate = props.create !== false && can(target, "add") && isNew;
  const count = options.length + (mayCreate ? 1 : 0);
  const at = Math.min(active, count - 1);

  const pick = (row: Row) => {
    change(row.id);
    setText(null);
  };
  const create = async () => {
    const name = (text ?? "").trim();
    const title = titleField(target);
    const needsMore = visibleFields(target).some((f) => f.required && f.id !== title.id);
    if (needsMore || title.type !== "text") {
      setAdding(name);
      setText(null);
      return;
    }
    const row = await addRow(target.id, { [title.id]: name });
    toast(`${target.singular} added`);
    pick(row);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setText("");
      else setActive((at + (event.key === "ArrowDown" ? 1 : -1) + count) % Math.max(count, 1));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const row = options[at];
      if (row) pick(row);
      else if (mayCreate) create().catch(() => {});
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setText(null);
    }
  };

  return (
    <>
      <FieldFrame props={props as Control<never>} error={error}>
        {(ids) => (
          <div className="relative">
            <input
              {...ids}
              ref={input}
              aria-label={props.label ? undefined : target.singular}
              role="combobox"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={open && count ? `${listId}-${at}` : undefined}
              autoComplete="off"
              className="field pr-10!"
              disabled={props.disabled}
              placeholder={props.placeholder ?? `Find a ${target.singular.toLowerCase()}`}
              value={text ?? (selected ? label(selected) : "")}
              onClick={() => setText((t) => t ?? "")}
              onChange={(e) => {
                setText(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              onBlur={(e) => {
                if (!(e.relatedTarget as Element | null)?.closest(`[id="${listId}"]`)) setText(null);
              }}
            />
            {value && !props.disabled ? (
              <button
                type="button"
                aria-label="Clear"
                onClick={() => {
                  change(null);
                  input.current?.focus();
                }}
                className="absolute top-1/2 right-1 flex size-8 -translate-y-1/2 items-center justify-center rounded-sm text-muted hover:text-ink"
              >
                <Icon name="x" size={16} />
              </button>
            ) : (
              <Icon
                name="chevrons-up-down"
                size={16}
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
              />
            )}
          </div>
        )}
      </FieldFrame>
      {open && (
        <Floating anchor={input} match onClose={() => setText(null)}>
          {/* Pressing the mouse must not move focus out of the input, or the list closes before the click. */}
          <div id={listId} role="listbox" aria-label={target.name} onPointerDown={(e) => e.preventDefault()}>
            {options.map((row, index) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: the input handles the keys
              // biome-ignore lint/a11y/useFocusableInteractive: focus stays in the input
              <div
                key={row.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={row.id === value}
                onClick={() => pick(row)}
                onPointerMove={() => setActive(index)}
                className={cx(
                  "control flex cursor-pointer items-center justify-between gap-4 rounded-sm px-2.5",
                  index === at && "bg-hover",
                )}
              >
                <span className="truncate">{label(row)}</span>
                {detail && (
                  <span className="truncate text-sm text-muted">{String(row[detail.id] ?? "")}</span>
                )}
              </div>
            ))}
            {mayCreate && (
              // biome-ignore lint/a11y/useKeyWithClickEvents: the input handles the keys
              // biome-ignore lint/a11y/useFocusableInteractive: focus stays in the input
              <div
                id={`${listId}-${options.length}`}
                role="option"
                aria-selected={false}
                onClick={() => create().catch(() => {})}
                onPointerMove={() => setActive(options.length)}
                className={cx(
                  "control flex cursor-pointer items-center gap-2 rounded-sm px-2.5 font-medium text-accent-text",
                  at === options.length && "bg-hover",
                )}
              >
                <Icon name="plus" size={16} />
                <span className="truncate">Add “{(text ?? "").trim()}”</span>
              </div>
            )}
            {!count && (
              <p className="px-2.5 py-2 text-muted">
                {all.loading || found.loading
                  ? "Loading"
                  : words
                    ? "Nothing found"
                    : `No ${target.name.toLowerCase()} yet. Type a name to add one.`}
              </p>
            )}
          </div>
        </Floating>
      )}
      {adding !== null && (
        <RecordDialog
          table={target.id}
          defaults={{ [titleField(target).id]: adding }}
          onSaved={(row) => pick(row)}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}

/* ----------------------------------------------------------- One field */

type FieldInputProps = Omit<Control<Value>, "label"> & { field: Field; label?: ReactNode };

/** The right input for a field of a table. */
export function FieldInput({ field, ...given }: FieldInputProps) {
  const shared = { label: field.name, required: field.required, value: null, ...given };
  const text = shared as Control<string>;
  const amount = shared as Control<number | null>;
  switch (field.type) {
    case "longtext":
      return <TextArea {...text} />;
    case "number":
      return <NumberInput {...amount} />;
    case "money":
      return <MoneyInput {...amount} />;
    case "date":
      return <DateInput {...text} />;
    case "datetime":
      return <DateTimeInput {...text} />;
    case "checkbox":
      return <Checkbox {...(shared as Control<boolean>)} required={false} />;
    case "choice":
      return <Select {...text} options={field.options ?? []} />;
    case "link":
      return <LinkInput {...(shared as Control<string | null>)} table={field.table ?? ""} />;
    default:
      return (
        <TextInput
          {...text}
          type={{ email: "email", phone: "tel", url: "url" }[field.type as string] ?? "text"}
        />
      );
  }
}

/* ---------------------------------------------------------------- Form */

interface RecordFormProps extends Omit<Common, "id"> {
  table: string;
  /** Edit this row. Without it the form adds a new one. */
  id?: string | null;
  /** Field ids to ask for, in order. All by default. */
  fields?: string[];
  /** Starting values. Fields that are not shown are saved with them too. */
  defaults?: Record<string, unknown>;
  submitLabel?: string;
  /** Shown instead of the form once it was sent. Use it on public screens. */
  success?: ReactNode;
  onSaved?: (row: Row) => void;
  onCancel?: () => void;
  onRemoved?: () => void;
  /** Offer to delete the row while editing. On by default. */
  remove?: boolean;
}

function prepare(tableId: string, fieldIds: string[] | undefined) {
  try {
    const table = resolveTable(tableId);
    return {
      table,
      fields: fieldIds?.map((id) => resolveField(table, id)) ?? visibleFields(table),
      error: null,
    };
  } catch (error) {
    if (!(error instanceof ScreenError)) throw error;
    return { table: null, fields: [], error: error.message };
  }
}

export function RecordForm(props: RecordFormProps) {
  const { table, error } = prepare(props.table, props.fields);
  const loaded = useRow(table?.id ?? props.table, props.id);
  useReport(error);
  if (!table) return <Problem error={error ?? ""} />;
  if (!props.id) return <Editor {...props} table={table.id} row={null} />;
  if (loaded.loading) return <Loading rows={5} />;
  if (!loaded.row)
    return (
      <Notice
        title={loaded.error ?? `This ${table.singular.toLowerCase()} no longer exists.`}
        tone="warning"
      />
    );
  return <Editor key={loaded.row.id} {...props} table={table.id} row={loaded.row} />;
}

interface EditorProps extends RecordFormProps {
  row: Row | null;
  inDialog?: boolean;
  onDirty?: () => void;
}

function Editor({
  table: tableId,
  row,
  fields: fieldIds,
  defaults,
  submitLabel,
  success,
  onSaved,
  onCancel,
  onRemoved,
  remove = true,
  inDialog,
  onDirty,
  className,
  ...rest
}: EditorProps) {
  const { table, fields } = prepare(tableId, fieldIds) as { table: Table; fields: Field[] };
  const initial = useMemo(() => {
    const start: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(defaults ?? {})) {
      const field = visibleFields(table).find((f) => f.id === key || f.name === key);
      if (field) start[field.id] = value;
    }
    return start;
  }, [defaults, table]);
  const [values, setValues] = useState<Record<string, unknown>>(() => (row ? { ...row } : initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const { busy, run } = useBusy();

  const set = (field: Field, value: unknown) => {
    setValues((v) => ({ ...v, [field.id]: value }));
    setErrors(({ [field.id]: _, ...others }) => others);
    onDirty?.();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const found: Record<string, string> = {};
    for (const field of fields) {
      const value = values[field.id];
      if (field.required && field.type !== "checkbox" && (isEmpty(value) || String(value).trim() === ""))
        found[field.id] = `${field.name} is required.`;
      else if (field.type === "email" && !isEmpty(value) && !/^\S+@\S+\.\S+$/.test(String(value).trim()))
        found[field.id] = "This does not look like an email address.";
    }
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) {
      window.setTimeout(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    void run(async () => {
      try {
        const clean = coerceValues(table, values);
        const changed = row
          ? Object.fromEntries(Object.entries(clean).filter(([id, value]) => value !== (row[id] ?? null)))
          : clean;
        const saved = row
          ? Object.keys(changed).length
            ? await updateRow(table.id, row.id, changed)
            : row
          : await addRow(table.id, changed);
        if (success) setSent(true);
        else toast(row ? "Saved" : `${table.singular} added`);
        if (!row) setValues(initial);
        onSaved?.(saved);
      } catch (error) {
        setFailure((error as Error).message);
      }
    });
  };

  const askRemove = async () => {
    const name = table.singular.toLowerCase();
    if (
      !row ||
      !(await confirm(`Delete this ${name}?`, {
        description: `“${rowTitle(table, row)}” will be gone for everyone. This cannot be undone.`,
        action: `Delete ${name}`,
        danger: true,
      }))
    )
      return;
    await removeRow(table.id, row.id);
    toast(`${table.singular} deleted`);
    onRemoved?.();
  };

  if (sent)
    return (
      <Notice tone="success" title={success}>
        <button
          type="button"
          className="mt-1 font-medium text-accent-text underline underline-offset-4"
          onClick={() => setSent(false)}
        >
          Send another
        </button>
      </Notice>
    );
  if (!can(table, row ? "edit" : "add"))
    return row ? (
      <RecordDetails table={table.id} id={row.id} />
    ) : (
      <Notice title={`You cannot add ${table.name.toLowerCase()} here.`} />
    );

  return (
    <form
      {...dom(rest)}
      ref={form}
      noValidate
      onSubmit={submit}
      className={cx("flex flex-col gap-6", className)}
    >
      <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
        {fields.map((field) => (
          <div
            key={field.id}
            className={cx(
              "flex min-w-0 flex-col",
              field.type === "checkbox" && "justify-end",
              (field.type === "longtext" || fields.length === 1) && "sm:col-span-2",
            )}
          >
            <FieldInput
              field={field}
              value={(values[field.id] ?? null) as Value}
              error={errors[field.id]}
              onChange={(value) => set(field, value)}
            />
          </div>
        ))}
      </div>
      {failure && <Notice tone="danger" title={failure} />}
      <div
        className={cx(
          "flex flex-wrap items-center gap-2",
          inDialog && "sticky -bottom-6 -mb-6 justify-end bg-surface pt-3 pb-5 sm:pb-6",
        )}
      >
        {row && remove && (
          <Button
            variant="ghost"
            icon="trash-2"
            onClick={askRemove}
            className={cx("text-danger!", inDialog ? "-ml-3 mr-auto" : "order-last")}
          >
            Delete
          </Button>
        )}
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
        <Button type="submit" variant="primary" loading={busy} className={onCancel ? "" : "max-sm:flex-1"}>
          {submitLabel ?? (row ? "Save" : `Add ${table.singular.toLowerCase()}`)}
        </Button>
      </div>
    </form>
  );
}

interface RecordDialogProps extends RecordFormProps {
  open?: boolean;
  onClose?: () => void;
  title?: ReactNode;
  /** More about the row, shown under the form. */
  children?: ReactNode;
}

/** Add or edit one row in a dialog. */
export function RecordDialog({
  open,
  onClose,
  title,
  children,
  onSaved,
  onRemoved,
  ...form
}: RecordDialogProps) {
  const dirty = useRef(false);
  const { table, error } = prepare(form.table, form.fields);
  const loaded = useRow(table?.id ?? form.table, open === false ? null : form.id);
  useReport(error);
  if (open === false) return null;
  const close = () => {
    dirty.current = false;
    onClose?.();
  };
  const tryClose = async () => {
    if (
      dirty.current &&
      !(await confirm("Close without saving?", {
        description: "Your changes will be lost.",
        action: "Close",
        danger: true,
      }))
    )
      return;
    close();
  };
  const row = form.id ? loaded.row : null;
  return (
    <Dialog
      open
      onClose={tryClose}
      title={
        title ??
        (!table
          ? "Something is missing"
          : form.id
            ? row
              ? rowTitle(table, row)
              : table.singular
            : `Add ${table.singular.toLowerCase()}`)
      }
    >
      {!table ? (
        <Problem error={error ?? ""} />
      ) : form.id && loaded.loading ? (
        <Loading rows={5} />
      ) : form.id && !row ? (
        <Notice
          tone="warning"
          title={loaded.error ?? `This ${table.singular.toLowerCase()} no longer exists.`}
        />
      ) : (
        <>
          {children && <div className="mb-6">{children}</div>}
          <Editor
            key={form.id ?? "new"}
            {...form}
            table={table.id}
            row={row}
            inDialog
            onDirty={() => {
              dirty.current = true;
            }}
            onCancel={form.id ? undefined : tryClose}
            onSaved={(saved) => {
              onSaved?.(saved);
              close();
            }}
            onRemoved={() => {
              onRemoved?.();
              close();
            }}
          />
        </>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------- Details */

interface RecordDetailsProps extends Omit<Common, "id"> {
  table: string;
  id?: string | null;
  fields?: string[];
}

/** One row, read only. */
export function RecordDetails({
  table: tableId,
  id,
  fields: fieldIds,
  className,
  ...rest
}: RecordDetailsProps) {
  const { table, fields, error } = prepare(tableId, fieldIds);
  const { row, loading, error: failed, reload } = useRow(table?.id ?? tableId, id);
  const rows = useMemo(() => (row ? [row] : []), [row]);
  const { text } = useCellText(table, rows);
  useReport(error);
  if (error || !table) return <Problem error={error ?? ""} />;
  if (loading) return <Loading rows={4} />;
  if (failed) return <Problem error={failed} retry={reload} />;
  if (!row) return <Notice tone="warning" title={`This ${table.singular.toLowerCase()} no longer exists.`} />;
  return (
    <dl {...dom(rest)} className={cx("grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2", className)}>
      {fields.map((field) => {
        const shown = text(field, row);
        return (
          <div key={field.id} className={cx("min-w-0", field.type === "longtext" && "sm:col-span-2")}>
            <dt className="text-sm text-muted">{field.name}</dt>
            <dd className="mt-0.5 whitespace-pre-wrap break-words">
              {shown ? (
                <CellValue field={field} row={row} text={shown} />
              ) : (
                <span className="text-muted">–</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
