type Flavour = "lemon" | "choc" | "pistachio" | "raspberry" | "vanilla" | "fig";
interface CakeOrder {
  /** From the bottom tier up. */
  tiers: Flavour[];
  size: number;
  name: string;
  note: string;
  top?: "candles" | "berries" | "flowers";
}

const SHELVES: [day: string, cakes: CakeOrder[]][] = [
  [
    "Fri",
    [
      { tiers: ["choc"], size: 64, name: "Noah is 7", note: "15:00", top: "candles" },
      { tiers: ["vanilla", "raspberry"], size: 76, name: "Amara", note: "16:30", top: "berries" },
      { tiers: ["pistachio"], size: 104, name: "Law office", note: "no nuts on top" },
    ],
  ],
  [
    "Sat",
    [
      { tiers: ["lemon", "vanilla", "lemon"], size: 92, name: "Mrs Ruiz", note: "€120 open", top: "flowers" },
      { tiers: ["raspberry"], size: 56, name: "Ella", note: "11:00", top: "berries" },
      { tiers: ["fig", "vanilla"], size: 70, name: "Golden 50th", note: "12:00", top: "berries" },
      { tiers: ["choc"], size: 52, name: "Ben", note: "no candles" },
      { tiers: ["lemon"], size: 54, name: "Priya", note: "13:30", top: "candles" },
    ],
  ],
  [
    "Sun",
    [
      { tiers: ["vanilla", "choc"], size: 88, name: "Christening", note: "9:00", top: "flowers" },
      { tiers: ["pistachio", "raspberry"], size: 72, name: "Tom’s mum", note: "10:00", top: "berries" },
      { tiers: ["fig"], size: 72, name: "Café Linde", note: "10:30" },
    ],
  ],
];

const BAKE: [Flavour, string, number][] = [
  ["lemon", "Lemon", 3],
  ["choc", "Chocolate", 3],
  ["vanilla", "Vanilla", 4],
  ["raspberry", "Raspberry", 3],
  ["pistachio", "Pistachio", 2],
  ["fig", "Fig", 2],
];

function Cake({ tiers, size, top }: CakeOrder) {
  const tall = 26;
  const height = tiers.length * tall + 24;
  const mid = size / 2 + 6;
  return (
    <svg width={size + 12} height={height} viewBox={`0 0 ${size + 12} ${height}`} aria-hidden="true">
      {tiers.map((flavour, i) => {
        const w = size * (1 - i * 0.27);
        const x = mid - w / 2;
        const y = height - 7 - (i + 1) * tall;
        const drops = Math.max(3, Math.round(w / 11));
        const d = w / drops;
        return (
          <g key={i}>
            <rect className={flavour} x={x} y={y} width={w} height={tall} rx="3.5" />
            <path
              className="icing"
              d={`M${x} ${y + 7}V${y + 3.5}q0-3.5 3.5-3.5H${x + w - 3.5}q3.5 0 3.5 3.5V${y + 7}${`q${-d / 2} ${d * 0.95} ${-d} 0`.repeat(drops)}Z`}
            />
          </g>
        );
      })}
      <rect className="plate" x="0" y={height - 7} width={size + 12} height="4" rx="2" />
      <Topping kind={top} x={mid} y={height - 7 - tiers.length * tall} />
    </svg>
  );
}

function Topping({ kind, x, y }: { kind: CakeOrder["top"]; x: number; y: number }) {
  if (kind === "candles")
    return [-10, 0, 10].map((dx) => (
      <g key={dx}>
        <rect className="candle" x={x + dx - 1.2} y={y - 9} width="2.4" height="9" />
        <ellipse className="flame" cx={x + dx} cy={y - 12} rx="1.8" ry="2.8" />
      </g>
    ));
  if (kind === "berries")
    return [-8, 0, 8].map((dx) => (
      <circle key={dx} className={dx ? "berry" : "fig"} cx={x + dx} cy={y - 3} r="4" />
    ));
  if (kind === "flowers")
    return [-7, 1, 8].map((dx, i) => (
      <g key={dx} className={i === 1 ? "bloom big" : "bloom"}>
        <circle cx={x + dx} cy={y - 4} r={i === 1 ? 5.5 : 4} />
        <circle className="eye" cx={x + dx} cy={y - 4} r="1.7" />
      </g>
    ));
  return null;
}

export function Bakery() {
  return (
    <>
      <header className="g bar-head">
        <div>
          <b className="logo">Butter & Fig</b>
          <small>Eleven cakes this weekend</small>
        </div>
        <span className="cta">New cake</span>
      </header>
      {SHELVES.map(([day, cakes]) => (
        <section key={day} className="g shelf">
          <b className="day">{day}</b>
          <ul>
            {cakes.map((cake) => (
              <li key={cake.name}>
                <Cake {...cake} />
                <b>{cake.name}</b>
                <small className={cake.note.startsWith("€") ? "open" : undefined}>{cake.note}</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="g sponge">
        <b>Sponges for Thursday night</b>
        <ul>
          {BAKE.map(([flavour, name, count]) => (
            <li key={name} className={flavour}>
              <strong>{count}</strong>
              {name}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
