import {
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from "react";
import { cx } from "./cx.ts";

export const inputLook =
  "w-full rounded-m bg-surface px-2.5 text-ink enabled:hover:bg-raised dark:bg-raised aria-invalid:bg-danger-soft disabled:opacity-60 focus-visible:outline-offset-0";

interface Around {
  label: string;
  hint?: ReactNode;
  error?: string;
  hideLabel?: boolean;
}

function Labelled({
  id,
  label,
  hint,
  error,
  hideLabel,
  children,
}: Around & { id: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-sm font-medium"}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-note`} className="text-sm text-danger">
          {error}
        </p>
      ) : (
        hint && (
          <div id={`${id}-note`} className="text-sm text-muted">
            {hint}
          </div>
        )
      )}
    </div>
  );
}

const describedBy = (id: string, { hint, error }: Around) => (hint || error ? `${id}-note` : undefined);

export function TextField({
  label,
  hint,
  error,
  hideLabel,
  className,
  ...rest
}: Around & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const around = { label, hint, error, hideLabel };
  return (
    <Labelled id={id} {...around}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, around)}
        className={cx(inputLook, "h-8 phone:h-11", className)}
        {...rest}
      />
    </Labelled>
  );
}

export function TextArea({
  label,
  hint,
  error,
  hideLabel,
  className,
  ...rest
}: Around & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const around = { label, hint, error, hideLabel };
  return (
    <Labelled id={id} {...around}>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, around)}
        className={cx(inputLook, "field-sizing-content max-h-80 min-h-20 resize-none py-2", className)}
        {...rest}
      />
    </Labelled>
  );
}

export function Select({
  label,
  hint,
  error,
  hideLabel,
  className,
  children,
  ...rest
}: Around & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  const around = { label, hint, error, hideLabel };
  return (
    <Labelled id={id} {...around}>
      <select
        id={id}
        aria-describedby={describedBy(id, around)}
        className={cx(inputLook, "select-arrow h-8 appearance-none pr-8 phone:h-11", className)}
        {...rest}
      >
        {children}
      </select>
    </Labelled>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
  hideLabel,
  disabled,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: string;
  hint?: string;
  hideLabel?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3 phone:min-h-11 phone:items-center">
      <button
        type="button"
        role="switch"
        id={id}
        aria-checked={checked}
        aria-label={hideLabel ? label : undefined}
        aria-labelledby={hideLabel ? undefined : `${id}-label`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative h-5 w-8 shrink-0 rounded-full transition-colors disabled:opacity-50",
          "after:absolute after:top-1 after:left-1 after:size-3 after:rounded-full after:transition-transform",
          checked ? "bg-accent after:translate-x-3 after:bg-accent-ink" : "bg-muted after:bg-bg",
        )}
      />
      {!hideLabel && (
        <div>
          <label id={`${id}-label`} htmlFor={id} className="font-medium">
            {label}
          </label>
          {hint && <p className="text-sm text-muted">{hint}</p>}
        </div>
      )}
    </div>
  );
}

/** A small set of choices shown side by side. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; name?: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={cx("flex min-w-0 rounded-m bg-raised p-0.5", className)}>
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          title={option.name}
          className="relative flex h-6 flex-1 items-center justify-center rounded-small px-2.5 text-sm font-medium whitespace-nowrap text-muted hover:text-ink has-checked:bg-card dark:has-checked:bg-accent-soft has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-accent-text phone:h-10"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            aria-label={option.name}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
