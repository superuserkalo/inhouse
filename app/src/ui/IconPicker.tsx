import { useId, useState } from "react";
import { cx } from "./cx.ts";
import { inputLook } from "./Field.tsx";
import { NamedIcon, useIconLibrary } from "./NamedIcon.tsx";

const COMMON =
  "house layout-dashboard calendar-days clipboard-list users user-round contact building-2 briefcase hammer wrench truck package shopping-cart store tag receipt wallet credit-card banknote chart-column trending-up clock bell mail phone message-square map-pin file-text folder book-open camera palette scissors utensils coffee leaf flower-2 dog heart star dumbbell car key shield sparkles bot list-checks".split(
    " ",
  );
const LIMIT = 48;

export function IconPicker({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  const [search, setSearch] = useState("");
  const library = useIconLibrary();
  const id = useId();
  const wanted = search.trim().toLowerCase().replaceAll(" ", "-");
  const found = wanted
    ? (library?.iconNames ?? []).filter((name) => name.includes(wanted)).slice(0, LIMIT)
    : COMMON;

  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 text-sm font-medium">Icon</legend>
      <input
        type="search"
        aria-label="Search icons"
        placeholder="Search icons, for example truck"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className={cx(inputLook, "h-8 phone:h-11")}
      />
      <div className="grid max-h-44 grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] gap-1 overflow-y-auto p-1">
        {found.map((name) => (
          <label
            key={name}
            title={name.replaceAll("-", " ")}
            className="hover-tone relative grid h-9 phone:h-11 place-items-center rounded-m has-checked:bg-accent has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-accent-text"
          >
            <input
              type="radio"
              name={id}
              value={name}
              checked={name === value}
              onChange={() => onChange(name)}
              aria-label={name.replaceAll("-", " ")}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <NamedIcon name={name} size={17} />
          </label>
        ))}
      </div>
      {!found.length && <p className="text-sm text-muted">No icon matches “{search}”.</p>}
    </fieldset>
  );
}
