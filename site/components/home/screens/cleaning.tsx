type Place = "school" | "dentist" | "office" | "gym" | "library";

const NAMES: Record<Place, string> = {
  school: "School",
  dentist: "Dentist",
  office: "Offices",
  gym: "Gym",
  library: "Library",
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

type Shift = [Place, hours: number, fresh?: true];

const PLAN: [person: string, week: Shift[][]][] = [
  ["Ana", [[["school", 8]], [["school", 8]], [["school", 8]], [["school", 8]], [["office", 5]]]],
  [
    "Marta",
    [
      [["office", 8]],
      [["office", 8]],
      [
        ["office", 5],
        ["gym", 5],
      ],
      [
        ["office", 5],
        ["gym", 5],
      ],
      [["library", 8]],
    ],
  ],
  ["Dele", [[["gym", 8]], [["gym", 8]], [], [], [["gym", 8]]]],
  ["Yusuf", [[["library", 8]], [["library", 8]], [["dentist", 8]], [["library", 8]], [["dentist", 3, true]]]],
  ["Ines", [[["dentist", 6]], [], [["library", 6]], [["school", 5]], [["school", 8]]]],
];

export function Cleaning() {
  return (
    <>
      <header className="g bar-head">
        <div>
          <b className="logo">Bright Side</b>
          <small>Week 32, five people, five buildings</small>
        </div>
        <span className="cta">Send the plan</span>
      </header>
      <div className="g week">
        <div className="week-days">
          {DAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        {PLAN.map(([person, week]) => {
          const hours = week.flat().reduce((sum, [, h]) => sum + h, 0);
          return (
            <div key={person} className={hours > 40 ? "person over" : "person"}>
              <div className="who">
                <b>{person}</b>
                <small>{hours} h</small>
              </div>
              {week.map((shifts, day) => (
                <div key={DAYS[day]} className="cell">
                  {shifts.length ? (
                    shifts.map(([place, h, fresh]) => (
                      <span key={place} className={fresh ? `${place} fresh` : place} style={{ "--h": h }}>
                        {NAMES[place]}
                        <small>{h}</small>
                      </span>
                    ))
                  ) : (
                    <span className="off">off</span>
                  )}
                </div>
              ))}
              {hours > 40 && <em>{hours - 40} over</em>}
            </div>
          );
        })}
      </div>
      <div className="g note">
        <span className="tag">New</span>
        <p>
          <b>Yusuf, dentist, Friday 18:00 to 21:00</b>
          <small>Key 14. Water the plant at the front desk.</small>
        </p>
        <strong>35 h</strong>
      </div>
    </>
  );
}
