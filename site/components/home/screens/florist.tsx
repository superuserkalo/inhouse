import type { ReactNode } from "react";

const petals = (count: number, draw: (angle: number) => ReactNode) =>
  Array.from({ length: count }, (_, i) => draw((360 / count) * i));

/** Each flower is drawn around 0,0. */
const HEADS = {
  ranunculus: (
    <>
      {petals(8, (a) => (
        <circle key={a} r="11" cy="-14" transform={`rotate(${a})`} />
      ))}
      {petals(7, (a) => (
        <circle key={a} className="in1" r="8.5" cy="-9.5" transform={`rotate(${a + 20})`} />
      ))}
      {petals(5, (a) => (
        <circle key={a} className="in2" r="5.5" cy="-4.5" transform={`rotate(${a + 8})`} />
      ))}
      <circle r="3.5" className="eye" />
    </>
  ),
  tulip: (
    <>
      <path d="M-16-14C-8-10-5-6 0-20 5-6 8-10 16-14 20 10 10 18 0 18S-20 10-16-14Z" />
      <path className="in1" d="M0-20C9-8 9 8 0 18-9 8-9-8 0-20Z" />
    </>
  ),
  pea: (
    <>
      <path d="M0 4C-26 8-28-18-12-18-6-18-2-14 0-9 2-14 6-18 12-18 28-18 26 8 0 4Z" />
      <path className="in1" d="M0-4C-11-3-11 14 0 15 11 14 11-3 0-4Z" />
      <path d="M0 42C-17 44-18 27-8 27-4 27-1 29 0 32 1 29 4 27 8 27 18 27 17 44 0 42Z" />
      <path className="in1" d="M0 36C-7 37-7 48 0 49 7 48 7 37 0 36Z" />
    </>
  ),
  anemone: (
    <>
      {petals(7, (a) => (
        <ellipse key={a} rx="8.5" ry="12" cy="-11" transform={`rotate(${a})`} />
      ))}
      <circle r="6.5" className="eye" />
    </>
  ),
  daisy: (
    <>
      {petals(12, (a) => (
        <ellipse key={a} rx="3.6" ry="9.5" cy="-12" transform={`rotate(${a})`} />
      ))}
      <circle r="6.5" className="eye" />
    </>
  ),
  sprig: petals(1, () =>
    [0, 1, 2, 3, 4, 5].map((i) => (
      <g key={i} transform={`translate(0 ${i * 15 - 8})`}>
        <ellipse rx="10" ry="6" cx="-10" transform="rotate(24)" />
        <ellipse rx="10" ry="6" cx="10" transform="rotate(-24)" />
      </g>
    )),
  ),
};

const LIST: [name: string, stems: number, head: keyof typeof HEADS][] = [
  ["Ranunculus", 208, "ranunculus"],
  ["Tulip", 150, "tulip"],
  ["Eucalyptus", 120, "sprig"],
  ["Sweet pea", 90, "pea"],
  ["Anemone", 60, "anemone"],
  ["Daisy", 40, "daisy"],
];

const FOOT = 346;

export function Florist() {
  return (
    <>
      <header className="g bar-head">
        <div>
          <b className="logo">Stem</b>
          <small>Flower market, Tuesday 5:00</small>
        </div>
        <span className="cta">Bought it all</span>
      </header>
      <div className="g bed">
        <svg viewBox="0 0 480 372" aria-hidden="true">
          {LIST.map(([name, stems, head], i) => {
            const x = 42 + i * 79;
            const y = FOOT - 44 - stems * 1.06;
            return (
              <g key={name}>
                <path className="stem" d={`M${x} ${FOOT}V${y}`} />
                {head !== "sprig" && (
                  <path
                    className="leaf"
                    d={`M${x} ${FOOT - 8}C${x + 2} ${FOOT - 30} ${x + 14} ${FOOT - 40} ${x + 20} ${FOOT - 42} ${x + 20} ${FOOT - 22} ${x + 12} ${FOOT - 10} ${x} ${FOOT - 8}Z`}
                  />
                )}
                <g className={head} transform={`translate(${x} ${y})`}>
                  {HEADS[head]}
                </g>
                <text className="count" x={x} y={y - 30}>
                  {stems}
                </text>
                <text className="label" x={x} y={FOOT + 18}>
                  {name}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="g jobs">
        <li>
          <i className="s1" />
          <b>Hart wedding</b>
          <span>26 tables, one arch</span>
          <small>Saturday</small>
        </li>
        <li>
          <i className="s2" />
          <b>Café Noor</b>
          <span>6 jars, nothing that smells</span>
          <small>Every Tuesday</small>
        </li>
        <li>
          <i className="s3" />
          <b>Mr Lindqvist</b>
          <span>An apology, a big one</span>
          <small>Today</small>
        </li>
      </ul>
    </>
  );
}
