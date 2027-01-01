const BIKES = [
  { days: 9, name: "Cargo bike", who: "Mrs Okafor", why: "brake pads, Thursday", kind: "cargo" },
  { days: 6, name: "Red tourer", who: "Jan", why: "says he’ll decide", kind: "road" },
  { days: 4, name: "Kid’s bike, 20 inch", who: "Lena’s dad", why: "brake pads, Thursday", kind: "kids" },
  { days: 2, name: "Folding bike", who: "Mr Abadi", why: "cable, Thursday", kind: "folding" },
  { days: 1, name: "City bike", who: "Ines", why: "quote sent", kind: "city" },
] as const;

const SHAPES: Record<(typeof BIKES)[number]["kind"], [wheels: number[][], frame: string]> = {
  cargo: [
    [
      [13, 29, 10],
      [75, 32, 7],
    ],
    "M13 29 26 12H38L31 29ZM22 8h8M31 29H75M38 12 41 29M36 12l-2-6h7M43 14H67V27H43Z",
  ],
  road: [
    [
      [13, 28, 11],
      [53, 28, 11],
    ],
    "M13 28 24 12H43L29 28ZM24 12 29 28M21 8h7M53 28 42 8h6q4 1 1 6",
  ],
  kids: [
    [
      [14, 31, 8],
      [42, 31, 8],
    ],
    "M14 31 23 18 36 17 27 31ZM23 18 27 31M20 15h7M42 31 34 12l6-1",
  ],
  folding: [
    [
      [14, 32, 7],
      [50, 32, 7],
    ],
    "M14 32 24 25 44 24M14 32H27L21 7M17 7h8M50 32 42 7h7",
  ],
  city: [
    [
      [13, 28, 11],
      [53, 28, 11],
    ],
    "M13 28 23 15 29 28ZM29 28Q33 24 44 13M19 8h8M23 15 22 8M53 28 42 7h-7M47 9h10v8H49Z",
  ],
};

export function BikeShop() {
  return (
    <>
      <header className="g bar-head">
        <div>
          <b className="logo">FLAT FIX</b>
          <small>Waiting, longest first</small>
        </div>
        <span className="cta">New bike in</span>
      </header>
      <ul className="g waits">
        {BIKES.map(({ days, name, who, why, kind }, i) => {
          const [wheels, frame] = SHAPES[kind];
          return (
            <li key={name} className={days > 7 ? "late" : undefined} style={{ "--w": days, "--n": i }}>
              <b className="days">{days}</b>
              <span>
                <b>{name}</b>
                <small>
                  {who}, {why}
                </small>
              </span>
              <svg viewBox="0 0 84 42" aria-hidden="true">
                {wheels.map(([x, y, r]) => (
                  <circle key={x} cx={x} cy={y} r={r} />
                ))}
                <path d={frame} />
              </svg>
            </li>
          );
        })}
      </ul>
      <div className="g stands">
        <section>
          <b>On the stands</b>
          <p>
            <i>Aylin</i>
            <span>Gravel bike, new cassette</span>
            <em>14:00</em>
          </p>
          <p>
            <i>Jonas</i>
            <span>Tandem, both wheels true</span>
            <em>16:30</em>
          </p>
        </section>
        <section className="ready">
          <b>Call today</b>
          <strong>4</strong>
          <small>bikes are ready</small>
        </section>
      </div>
    </>
  );
}
