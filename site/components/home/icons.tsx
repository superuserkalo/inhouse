const PATHS = {
  home: "M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z",
  chat: "M4 6h16v11h-9l-4 3.5V17H4z",
  table: "M4 5h16v14H4zM4 10h16M10 10v9",
  people:
    "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c0-3 2.4-5 5.5-5s5.5 2 5.5 5M16 11.5a2.6 2.6 0 1 0-1-5M17 14.5c2.2.5 3.5 2.2 3.5 4.5",
  clock: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 7.5V12l3 2",
  box: "M4 8.5h16V20H4zM4 8.5 6.5 4h11L20 8.5M9.5 12.5h5",
  check: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM8.5 12.2l2.5 2.5 4.5-5",
  cake: "M4 20h16M5.5 20v-7h13v7M8 13V9.5h8V13M12 9.5V6",
  list: "M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01",
  card: "M3.5 6h17v12h-17zM3.5 10h17",
  flower:
    "M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 7.5c0-5 5-3.5 3.5 0M14.5 10c5 0 3.5 5 0 3M9.5 10c-5 0-3.5 5 0 3M12 7.5c0-5-5-3.5-3.5 0M12 12.5V21",
  calendar: "M4 6h16v14H4zM4 10.5h16M8.5 3.5V7M15.5 3.5V7",
  building: "M6 20V4.5h12V20M4 20h16M10 8.5h.01M14 8.5h.01M10 12.5h.01M14 12.5h.01M11 20v-3.5h2V20",
  key: "M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 12l8-8M16 7l2.5 2.5",
  wave: "M3 9c3-4 5-4 8 0s5 4 10 0M3 16c3-4 5-4 8 0s5 4 10 0",
  board: "M12 3c3.5 3 4.5 7 4.5 10.5S14.5 20 12 21c-2.5-1-4.5-4-4.5-7.5S8.5 6 12 3zM12 3v18",
  truck:
    "M3 6h11v10.5H3zM14 9.5h4l3 3.5v3.5h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  send: "M12 19V5M6 11l6-6 6 6",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="w-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The Inhouse mark: a house made of four cells. */
export function Mark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect className="mark-tile" width="32" height="32" rx="9" />
      <path
        className="mark-house"
        d="M7 15.4 15.2 7.2v8.2zM25 15.4 16.8 7.2v8.2zM7 17h8.2v8H7zM16.8 17H25v8h-8.2z"
      />
    </svg>
  );
}
