const W = 480;
const H = 330;
const START = 6;
const END = 20;
const LOW = 12.17;

const x = (hour: number) => ((hour - START) / (END - START)) * W;
/** Height of the water: high around 6 and 18:20, low at 12:10. */
const y = (hour: number) => 205 - Math.cos(((hour - LOW + 6.2) / 12.4) * 2 * Math.PI) * 58;

const points = Array.from({ length: 57 }, (_, i) => START + i / 4);
const tide = `M0 ${H}${points.map((h) => `L${x(h).toFixed(1)} ${y(h).toFixed(1)}`).join("")}L${W} ${H}Z`;

const LESSONS: [hour: number, time: string, who: string, taken: number, places: number][] = [
  [8.5, "8:30", "Kids", 6, 8],
  [14.9, "15:00", "First wave", 8, 8],
  [17.7, "17:30", "Regulars", 5, 8],
];

export function SurfSchool() {
  return (
    <>
      <div className="g sea">
        <b className="logo">Low Tide</b>
        <span className="date">Saturday</span>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <circle className="sun" cx={x(LOW)} cy="178" r="62" />
          <path className="water" d={tide} />
          {[8, 10, 12, 14, 16, 18].map((hour) => (
            <text key={hour} x={x(hour)} y={H - 14}>
              {hour}
            </text>
          ))}
          <text className="low" x={x(LOW)} y={y(LOW) + 24}>
            Low at 12:10. Lunch.
          </text>
        </svg>
        {LESSONS.map(([hour, time, who, taken, places]) => (
          <div
            key={time}
            className={taken === places ? "lesson full" : "lesson"}
            style={{ left: `${(x(hour) / W) * 100}%`, top: y(hour) }}
          >
            <b>{time}</b>
            <span>{who}</span>
            <small>{taken === places ? "full" : `${taken} of ${places}`}</small>
          </div>
        ))}
      </div>
      <div className="g rack">
        <header>
          <b>Boards on Saturday</b>
          <small>
            <b>4</b> left
          </small>
        </header>
        <svg viewBox="0 0 452 84" aria-hidden="true">
          {Array.from({ length: 18 }, (_, i) => (
            <path
              key={i}
              className={i < 14 ? `out b${i % 3}` : "left"}
              transform={`translate(${i * 25.4 + 10} 2)`}
              d="M0 0C7 9 9.5 27 9.5 45S6.5 74 4 80H-4C-6.5 74-9.5 63-9.5 45S-7 9 0 0Z"
            />
          ))}
        </svg>
      </div>
      <ul className="g suits">
        {[
          ["XS", 3],
          ["S", 1],
          ["M", 0],
          ["L", 4],
          ["XL", 2],
        ].map(([size, left]) => (
          <li key={size} className={left ? undefined : "none"}>
            <b>{size}</b>
            <small>{left ? `${left} left` : "all out"}</small>
          </li>
        ))}
      </ul>
    </>
  );
}
