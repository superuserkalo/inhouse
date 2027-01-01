import {
  createContext,
  type FormEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toNumber } from "../format.ts";
import { DataError, session } from "../runtime.ts";
import { type Common, cx, dom, Icon, useBusy } from "./base.tsx";
import { Button, Notice } from "./layout.tsx";

/* ---------------------------------------------------------------- Form */

interface FormState {
  values: Record<string, unknown>;
  errors: Record<string, string>;
  set(name: string, value: unknown): void;
  /** Called by every input so the form knows what is required. */
  register(name: string, check: () => string | null): () => void;
}

const FormContext = createContext<FormState | null>(null);

interface FormProps extends Common {
  /** Gets every input's value by its `name`. May return a promise. */
  onSubmit?: (values: Record<string, unknown>) => unknown;
  /** Starting values by name. */
  defaults?: Record<string, unknown>;
  submitLabel?: string;
  /** Shown instead of the form once it has been sent. */
  success?: ReactNode;
  /** Shown next to the submit button. */
  actions?: ReactNode;
  children?: ReactNode;
}

export function Form({
  onSubmit,
  defaults,
  submitLabel = "Save",
  success,
  actions,
  className,
  children,
  ...rest
}: FormProps) {
  const [values, setValues] = useState<Record<string, unknown>>(defaults ?? {});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const checks = useRef(new Map<string, () => string | null>());
  const form = useRef<HTMLFormElement>(null);
  const own = useRef<HTMLDivElement>(null);
  const { busy, run } = useBusy();

  const context = useMemo<FormState>(
    () => ({
      values,
      errors,
      set(name, value) {
        setValues((v) => ({ ...v, [name]: value }));
        setErrors(({ [name]: _, ...others }) => others);
      },
      register(name, check) {
        checks.current.set(name, check);
        return () => checks.current.delete(name);
      },
    }),
    [values, errors],
  );

  // A screen that brings its own submit button does not need a second one.
  useLayoutEffect(() => {
    const extra = [...(form.current?.querySelectorAll("[type=submit]") ?? [])].some(
      (b) => !own.current?.contains(b),
    );
    if (own.current) own.current.hidden = extra;
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const found: Record<string, string> = {};
    for (const [name, check] of checks.current) {
      const problem = check();
      if (problem) found[name] = problem;
    }
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) {
      window.setTimeout(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    void run(async () => {
      try {
        await onSubmit?.(values);
        if (success) setSent(true);
      } catch (error) {
        if (!(error instanceof DataError)) throw error;
        setFailure(error.message);
      }
    });
  };

  if (sent)
    return (
      <Notice tone="success" title={success}>
        <button
          type="button"
          className="mt-2 font-medium text-accent-text underline underline-offset-4"
          onClick={() => {
            setValues(defaults ?? {});
            setSent(false);
          }}
        >
          Send another
        </button>
      </Notice>
    );

  return (
    <FormContext value={context}>
      <form
        {...dom(rest)}
        ref={form}
        noValidate
        onSubmit={submit}
        className={cx("flex flex-col gap-5", className)}
      >
        {children}
        {failure && <Notice tone="danger" title={failure} />}
        <div ref={own} className="[&[hidden]]:hidden">
          <div className="flex flex-wrap gap-2 max-sm:*:flex-1">
            <Button type="submit" variant="primary" loading={busy}>
              {submitLabel}
            </Button>
            {actions}
          </div>
        </div>
      </form>
    </FormContext>
  );
}

/* ------------------------------------------------------------- Plumbing */

export interface Control<T> extends Common {
  label?: ReactNode;
  /** Inside a Form: where the value goes in the submitted values. */
  name?: string;
  value?: T | null;
  defaultValue?: T | null;
  /** Gets the value itself, not an event. */
  onChange?: (value: T) => void;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  /** Keeps the label for screen readers only. */
  hideLabel?: boolean;
}

const slug = (label: unknown) =>
  typeof label === "string"
    ? label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "")
    : "";

/** Calls `onChange` with the value, and with an event-like object if the screen turns out to expect an event. */
function emit(onChange: ((value: never) => void) | undefined, value: unknown) {
  if (!onChange) return;
  try {
    onChange(value as never);
  } catch (error) {
    if (!(error instanceof TypeError) || !/target|'value'|'checked'|preventDefault/.test(error.message))
      throw error;
    const target = { value: value ?? "", checked: value === true };
    onChange({ target, currentTarget: target, preventDefault() {}, stopPropagation() {} } as never);
  }
}

/** Value from props, from the surrounding Form, or kept here when the screen gives neither. */
export function useControl<T>(props: Control<T>) {
  const form = useContext(FormContext);
  const [own, setOwn] = useState<T | null | undefined>(props.defaultValue);
  const name = props.name ?? (props.value === undefined ? slug(props.label) : "");
  const inForm = !!form && !!name && props.value === undefined;
  const value = props.value !== undefined ? props.value : inForm ? (form.values[name] as T) : own;
  const latest = useRef({ value, props });
  latest.current = { value, props };

  useEffect(() => {
    if (!form || !name) return;
    return form.register(name, () => {
      const { value, props } = latest.current;
      const empty = value === undefined || value === null || value === "" || value === false;
      return props.required && empty
        ? `${typeof props.label === "string" ? props.label : "This"} is required.`
        : null;
    });
  }, [form?.register, name, form]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a starting value counts once
  useEffect(() => {
    if (inForm && form.values[name] === undefined && props.defaultValue !== undefined)
      form.set(name, props.defaultValue);
  }, []);

  return {
    value,
    error: props.error ?? (form && name ? form.errors[name] : undefined),
    change(next: unknown) {
      setOwn(next as T);
      if (inForm) form.set(name, next);
      emit(props.onChange as never, next);
    },
  };
}

interface FrameProps {
  props: Control<never>;
  error: ReactNode;
  children: (ids: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: true;
    "aria-required"?: true;
  }) => ReactNode;
}

/** Label, hint and error around one input. */
export function FieldFrame({ props, error, children }: FrameProps) {
  const own = useId();
  const id = props.id ?? own;
  const note = error || props.hint;
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5", props.className)} style={props.style}>
      {props.label && (
        <label htmlFor={id} className={props.hideLabel ? "sr-only" : "text-sm font-medium"}>
          {props.label}
          {props.required && (
            <span aria-hidden="true" className="text-muted">
              {" "}
              *
            </span>
          )}
        </label>
      )}
      {children({
        id,
        ...(note ? { "aria-describedby": `${id}-note` } : {}),
        ...(error ? { "aria-invalid": true } : {}),
        ...(props.required ? { "aria-required": true } : {}),
      })}
      {note && (
        <p id={`${id}-note`} className={cx("text-sm", error ? "text-danger" : "text-muted")}>
          {error || props.hint}
        </p>
      )}
    </div>
  );
}

const named = (props: Control<never>, id: string) =>
  props.label ? {} : { "aria-label": props.placeholder ?? props.name ?? id };

/* --------------------------------------------------------------- Inputs */

interface TextInputProps extends Control<string> {
  type?: string;
  autoComplete?: string;
  maxLength?: number;
}

export function TextInput(props: TextInputProps) {
  const { value, error, change } = useControl(props);
  if (props.type === "number") return <NumberInput {...(props as unknown as NumberInputProps)} />;
  return (
    <FieldFrame props={props as Control<never>} error={error}>
      {(ids) => (
        <input
          {...ids}
          {...named(props as Control<never>, "Text")}
          type={props.type ?? "text"}
          autoComplete={props.autoComplete ?? "off"}
          maxLength={props.maxLength}
          value={value === null || value === undefined ? "" : String(value)}
          placeholder={props.placeholder}
          disabled={props.disabled}
          // biome-ignore lint/a11y/noAutofocus: only when a screen asks for it
          autoFocus={props.autoFocus}
          onChange={(e) => change(e.target.value)}
          className="field"
        />
      )}
    </FieldFrame>
  );
}

export function TextArea(props: Control<string> & { rows?: number }) {
  const { value, error, change } = useControl(props);
  return (
    <FieldFrame props={props as Control<never>} error={error}>
      {(ids) => (
        <textarea
          {...ids}
          {...named(props as Control<never>, "Text")}
          rows={props.rows ?? 3}
          value={value === null || value === undefined ? "" : String(value)}
          placeholder={props.placeholder}
          disabled={props.disabled}
          onChange={(e) => change(e.target.value)}
          className="field"
        />
      )}
    </FieldFrame>
  );
}

export interface NumberInputProps extends Control<number | null> {
  min?: number;
  max?: number;
  step?: number;
  /** Shown inside the field, for example "hours". */
  unit?: ReactNode;
  prefix?: ReactNode;
  /** Decimals shown while nobody types, when there are any. */
  decimals?: number;
}

/** Gives a number, or null while it is empty. */
export function NumberInput(props: NumberInputProps) {
  const { value, error, change } = useControl(props);
  const [text, setText] = useState<string | null>(null);
  const resting =
    props.decimals && !Number.isInteger(toNumber(value) ?? 0)
      ? toNumber(value)?.toFixed(props.decimals)
      : value;
  const shown =
    text !== null && toNumber(text.replace(",", ".")) === toNumber(value) ? text : (resting ?? "");
  const clamp = (n: number) =>
    Math.min(Math.max(n, props.min ?? Number.NEGATIVE_INFINITY), props.max ?? Number.POSITIVE_INFINITY);
  return (
    <FieldFrame props={props as Control<never>} error={error}>
      {(ids) => (
        <div className="relative">
          {props.prefix && (
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
              {props.prefix}
            </span>
          )}
          <input
            {...ids}
            {...named(props as Control<never>, "Number")}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={String(shown)}
            placeholder={props.placeholder}
            disabled={props.disabled}
            onChange={(e) => {
              const typed = e.target.value.replace(/[^\d.,-]/g, "");
              setText(typed);
              const n = toNumber(typed.replace(",", "."));
              change(n);
            }}
            onKeyDown={(e) => {
              const step = { ArrowUp: 1, ArrowDown: -1 }[e.key];
              if (!step) return;
              e.preventDefault();
              setText(null);
              const next = (toNumber(value) ?? 0) + step * (props.step ?? 1);
              change(clamp(Number(next.toFixed(6))));
            }}
            onBlur={() => {
              setText(null);
              const n = toNumber(value);
              if (n !== null && clamp(n) !== n) change(clamp(n));
            }}
            className="field tabular-nums"
            style={{
              paddingLeft: props.prefix ? `${1.35 + String(props.prefix).length * 0.55}rem` : undefined,
              paddingRight: props.unit ? `${1.35 + String(props.unit).length * 0.5}rem` : undefined,
            }}
          />
          {props.unit && (
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">
              {props.unit}
            </span>
          )}
        </div>
      )}
    </FieldFrame>
  );
}

export function currencySymbol(): string {
  const { locale, currency } = session().app;
  try {
    return (
      new Intl.NumberFormat(locale || "en", {
        style: "currency",
        currency: currency || "USD",
        currencyDisplay: "narrowSymbol",
      })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? ""
    );
  } catch {
    return currency ?? "";
  }
}

export const MoneyInput = (props: NumberInputProps) => (
  <NumberInput prefix={currencySymbol()} decimals={2} {...props} />
);

export interface DateInputProps extends Control<string> {
  min?: string;
  max?: string;
}

function DateLikeInput({ type, ...props }: DateInputProps & { type: "date" | "datetime-local" | "time" }) {
  const { value, error, change } = useControl(props);
  const length = { date: 10, "datetime-local": 16, time: 5 }[type];
  const text = value ? String(value).replace(" ", "T").slice(0, length) : "";
  return (
    <FieldFrame props={props as Control<never>} error={error}>
      {(ids) => (
        <input
          {...ids}
          {...named(props as Control<never>, type === "time" ? "Time" : "Date")}
          type={type}
          value={type === "datetime-local" && text.length === 10 ? `${text}T09:00` : text}
          min={props.min}
          max={props.max}
          disabled={props.disabled}
          onChange={(e) => change(e.target.value)}
          className="field tabular-nums"
        />
      )}
    </FieldFrame>
  );
}

/** Gives "YYYY-MM-DD". */
export const DateInput = (props: DateInputProps) => <DateLikeInput {...props} type="date" />;
/** Gives "YYYY-MM-DDTHH:mm". */
export const DateTimeInput = (props: DateInputProps) => <DateLikeInput {...props} type="datetime-local" />;
/** Gives "HH:mm". */
export const TimeInput = (props: DateInputProps) => <DateLikeInput {...props} type="time" />;

type Option = string | number | { value?: unknown; label?: ReactNode; id?: string; name?: string };

export interface SelectProps extends Control<string> {
  /** Plain values, or `{ value, label }`. */
  options?: Option[];
  children?: ReactNode;
}

const readOption = (option: Option) => {
  if (typeof option !== "object" || option === null) return { value: option, label: String(option) };
  const value = option.value ?? option.id ?? option.name ?? "";
  return { value, label: String(option.label ?? option.name ?? value) };
};

export function Select(props: SelectProps) {
  const { value, error, change } = useControl(props);
  const options = (props.options ?? []).map(readOption);
  const text = value === null || value === undefined ? "" : String(value);
  const known = options.some((o) => String(o.value) === text);
  return (
    <FieldFrame props={props as Control<never>} error={error}>
      {(ids) => (
        <div className="relative">
          <select
            {...ids}
            {...named(props as Control<never>, "Choose")}
            value={text}
            disabled={props.disabled}
            onChange={(e) =>
              change(options.find((o) => String(o.value) === e.target.value)?.value ?? e.target.value)
            }
            className="field"
          >
            {(!props.required || !text) &&
              !options.some((o) => String(o.value) === "") &&
              !props.children && (
                <option value="">{props.placeholder ?? (props.required ? "Choose" : "None")}</option>
              )}
            {text && !known && !props.children && <option value={text}>{text}</option>}
            {options.map((o) => (
              <option key={String(o.value)} value={String(o.value)}>
                {o.label}
              </option>
            ))}
            {props.children}
          </select>
          <Icon
            name="chevron-down"
            size={16}
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
          />
        </div>
      )}
    </FieldFrame>
  );
}

/** A few options side by side, one of them chosen. */
export function Choice(props: SelectProps) {
  const { value, error, change } = useControl(props);
  const group = useId();
  const options = (props.options ?? []).map(readOption);
  const note = error || props.hint;
  return (
    <fieldset
      className={cx("min-w-0", props.className)}
      style={props.style}
      aria-describedby={note ? `${group}note` : undefined}
    >
      {props.label && (
        <legend className={props.hideLabel ? "sr-only" : "mb-1.5 text-sm font-medium"}>{props.label}</legend>
      )}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={String(o.value)}
            className="control inline-flex cursor-pointer select-none items-center rounded-sm bg-raised px-3.5 transition-colors hover:bg-[color-mix(in_oklab,var(--raised),var(--ink)_6%)] has-checked:bg-accent has-checked:font-medium has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-accent-text has-focus-visible:outline-offset-2"
          >
            <input
              type="radio"
              name={group}
              className="sr-only"
              checked={String(value ?? "") === String(o.value)}
              disabled={props.disabled}
              aria-invalid={error ? true : undefined}
              onChange={() => change(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
      {note && (
        <p id={`${group}note`} className={cx("mt-1.5 text-sm", error ? "text-danger" : "text-muted")}>
          {note}
        </p>
      )}
    </fieldset>
  );
}

export function Checkbox(props: Control<boolean> & { checked?: boolean; children?: ReactNode }) {
  const own = useId();
  const id = props.id ?? own;
  const { value, error, change } = useControl({ ...props, value: props.value ?? props.checked });
  const note = error || props.hint;
  const text = props.label ?? props.children;
  return (
    <div className={cx("min-w-0", props.className)} style={props.style}>
      <label htmlFor={id} className="inline-flex min-h-10 cursor-pointer items-center gap-3 max-sm:min-h-11">
        <input
          id={id}
          type="checkbox"
          className="check"
          checked={value === true || (value as unknown) === 1}
          disabled={props.disabled}
          aria-label={text && !props.hideLabel ? undefined : typeof text === "string" ? text : "Yes"}
          aria-describedby={note ? `${id}-note` : undefined}
          aria-invalid={error ? true : undefined}
          onChange={(e) => change(e.target.checked)}
        />
        {text && !props.hideLabel && <span>{text}</span>}
      </label>
      {note && (
        <p id={`${id}-note`} className={cx("ml-8 text-sm", error ? "text-danger" : "text-muted")}>
          {note}
        </p>
      )}
    </div>
  );
}

export function SearchInput(props: Control<string>) {
  const { value, change } = useControl(props);
  return (
    <div className={cx("relative min-w-0", props.className)} style={props.style}>
      <Icon
        name="search"
        size={17}
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
      />
      <input
        {...dom(props)}
        type="search"
        aria-label={typeof props.label === "string" ? props.label : (props.placeholder ?? "Search")}
        placeholder={props.placeholder ?? "Search"}
        value={value ?? ""}
        onChange={(e) => change(e.target.value)}
        className="field pl-9.5! [&::-webkit-search-cancel-button]:hidden"
      />
    </div>
  );
}
