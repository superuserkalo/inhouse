const STOPS: [time: string, place: string, note: string][] = [
  ["8:00", "Load at Lindenstrasse 14", "Third floor, no lift. Bring the piano straps."],
  ["11:30", "Self storage, unit 212", "Twelve boxes stay here."],
  ["13:00", "Unload at Hafenweg 3", "Ground floor. The dog is called Bruno."],
];

export function Moving() {
  return (
    <>
      <header className="g bar-head">
        <div>
          <b className="logo">HAUL</b>
          <small>Tuesday, the Novak family</small>
        </div>
        <p className="volume">
          <b>24.5</b>
          <small>of 28 m³</small>
        </p>
      </header>
      <svg className="g truck" viewBox="0 0 480 246" aria-hidden="true">
        <rect className="floor" x="0" y="0" width="362" height="196" rx="10" />
        <path
          className="cab"
          d="M370 58h52q9 0 14 8l25 42q5 8 5 17v63q0 8-8 8h-88zM386 76v40h60l-20-35q-3-5-9-5z"
          fillRule="evenodd"
        />
        <path className="chassis" d="M6 200h464q6 0 6 6v8H0v-8q0-6 6-6z" />
        {[58, 116, 420].map((cx) => (
          <g key={cx}>
            <circle className="tyre" cx={cx} cy="218" r="27" />
            <circle className="hub" cx={cx} cy="218" r="11" />
          </g>
        ))}
        <g className="piano">
          <path d="M268 104q0-6 6-6h74q6 0 6 6v84h-86z" />
          <path className="keys" d="M268 138h86v10h-86z" />
          <text x="278" y="124">
            Piano
          </text>
        </g>
        <g className="fridge">
          <rect x="268" y="10" width="86" height="82" rx="5" />
          <path className="seam" d="M268 36h86" />
          <text x="278" y="62">
            Fridge
          </text>
        </g>
        <g className="wardrobe">
          <rect x="206" y="10" width="56" height="178" rx="5" />
          <path className="seam" d="M234 10v178" />
          <text transform="translate(224 112) rotate(-90)">Wardrobe</text>
        </g>
        <g className="sofa">
          <path d="M92 140q0-9 9-9h90q9 0 9 9v48H92z" />
          <path className="seam" d="M104 152h84v14h-84z" />
          <text x="104" y="147">
            Sofa
          </text>
        </g>
        {Array.from({ length: 30 }, (_, i) => {
          const column = i % 6;
          const row = Math.floor(i / 6);
          return (
            <g
              key={i}
              className={`carton c${(i * 7) % 3}`}
              transform={`translate(${182 - column * 18} ${113 - row * 18})`}
            >
              <rect width="17" height="17" rx="2" />
              <path d="M7 0h3v6H7z" />
            </g>
          );
        })}
        {Array.from({ length: 12 }, (_, i) => (
          <g
            key={i}
            className={`carton c${(i * 5) % 3}`}
            transform={`translate(${74 - (i % 3) * 18} ${171 - Math.floor(i / 3) * 18})`}
          >
            <rect width="17" height="17" rx="2" />
            <path d="M7 0h3v6H7z" />
          </g>
        ))}
        <rect className="space" x="10" y="10" width="76" height="98" rx="6" />
        <text className="free" x="20" y="32">
          3.5 m³
        </text>
        <text className="free-note" x="20" y="48">
          still free
        </text>
      </svg>
      <div className="g manifest">
        <span>
          <b>42</b> boxes
        </span>
        <span>
          <b>4</b> heavy pieces
        </span>
        <span>
          <b>3</b> movers: Bo, Tunde, Elif
        </span>
      </div>
      <ol className="g route">
        {STOPS.map(([time, place, note]) => (
          <li key={time}>
            <time>{time}</time>
            <i />
            <p>
              <b>{place}</b>
              <small>{note}</small>
            </p>
          </li>
        ))}
      </ol>
    </>
  );
}
