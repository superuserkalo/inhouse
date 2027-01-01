import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { label as axisLabel, date as formatDate, money, number, toNumber } from "../format.ts";
import { isKnownChoice, toneOf } from "../theme.ts";
import { type Common, cx, dom } from "./base.tsx";
import { Empty, Loading } from "./layout.tsx";

type DataRow = Record<string, unknown>;
type Read = string | ((row: never) => unknown);
type Format = "money" | "number" | "percent" | ((value: number) => ReactNode);

interface ChartProps extends Common {
  /** Rows, for example from useSql. */
  data?: DataRow[] | null;
  /** The column with the names along the axis. Found by itself when left out. */
  label?: Read;
  /** The column with the numbers, or several for more than one series. */
  value?: Read | (string | { key: string; label?: string })[];
  format?: Format;
  height?: number;
  /** What the chart shows, for people who cannot see it. */
  title?: string;
  loading?: boolean;
  empty?: ReactNode;
  x?: Read;
  y?: ChartProps["value"];
}

interface Series {
  name: string;
  color: string;
  values: number[];
}

const MAX_SERIES = 8;
const slot = (index: number) => `var(--series-${(index % MAX_SERIES) + 1})`;

const read = (row: DataRow, key: Read): unknown => (typeof key === "function" ? key(row as never) : row[key]);

const words = (key: string) => {
  const text = key.replaceAll("_", " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Works out which columns hold the names and the numbers. */
function prepare({ data, label, value, x, y }: ChartProps) {
  const rows = (Array.isArray(data) ? data : []).filter((r) => r && typeof r === "object");
  const first = rows[0] ?? {};
  const keys = Object.keys(first).filter((k) => !["id", "created_at", "updated_at"].includes(k));
  const isNumber = (k: string) =>
    rows.some((r) => typeof r[k] === "number") || rows.every((r) => toNumber(r[k]) !== null);
  const wanted = value ?? y;
  const names = label ?? x ?? keys.find((k) => !isNumber(k)) ?? keys[0] ?? "label";
  const numbers: (Read | { key: string; label?: string })[] = Array.isArray(wanted)
    ? wanted
    : [wanted ?? keys.find((k) => k !== names && isNumber(k)) ?? "value"];
  const series: Series[] = numbers.slice(0, MAX_SERIES).map((entry, index) => {
    const key = typeof entry === "object" ? entry.key : entry;
    return {
      name: (typeof entry === "object" && entry.label) || (typeof key === "string" ? words(key) : "Value"),
      color: numbers.length > 1 ? slot(index) : "var(--accent-text)",
      values: rows.map((row) => toNumber(read(row, key)) ?? 0),
    };
  });
  return {
    raw: rows.map((row) => read(row, names)),
    labels: rows.map((row) => axisLabel(read(row, names))),
    series,
  };
}

const formatter =
  (format: Format | undefined) =>
  (value: number, compact = false): string => {
    if (format === "money")
      return money(value, { compact, decimals: compact || Number.isInteger(value) ? 0 : undefined });
    if (format === "percent") return `${number(value, { decimals: 0 })}%`;
    if (typeof format === "function") return String(format(value));
    return number(value, { compact });
  };

function niceTicks(low: number, high: number, count = 4): number[] {
  const span = high - low || 1;
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= rough) ?? 10) * power;
  const ticks: number[] = [];
  for (let t = Math.floor(low / step) * step; t < high + step * 0.999; t += step)
    ticks.push(Number(t.toFixed(10)));
  return ticks;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => setWidth(box.clientWidth || 560);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** The point under the mouse, or the one chosen with the arrow keys. */
function useActive(count: number, indexAt: (x: number, y: number) => number | null) {
  const [active, setActive] = useState<number | null>(null);
  const bounded = active !== null && active < count ? active : null;
  return {
    active: bounded,
    props: {
      tabIndex: 0,
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const box = event.currentTarget.getBoundingClientRect();
        setActive(indexAt(event.clientX - box.left, event.clientY - box.top));
      },
      onPointerLeave: () => setActive(null),
      onBlur: () => setActive(null),
      onKeyDown(event: KeyboardEvent) {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (event.key === "Escape") setActive(null);
        if (!step || !count) return;
        event.preventDefault();
        setActive((a) => (a === null ? (step > 0 ? 0 : count - 1) : (a + step + count) % count));
      },
    },
  };
}

function Tooltip({
  x,
  y,
  width,
  title,
  lines,
}: {
  x: number;
  y: number;
  width: number;
  title: string;
  lines: { name?: string; color: string; text: string }[];
}) {
  const left = Math.min(Math.max(x, 76), Math.max(width - 76, 76));
  return (
    <div
      className="pointer-events-none absolute z-10 w-max max-w-56 rounded-sm bg-ink px-3 py-2 text-sm text-bg shadow-float"
      style={{ left, top: y, transform: "translate(-50%, calc(-100% - 10px))" }}
    >
      <div className="opacity-80">{title}</div>
      {lines.map((line) => (
        <div key={line.name ?? line.text} className="flex items-center gap-2 font-medium tabular-nums">
          {line.name && <span className="size-2 rounded-full" style={{ background: line.color }} />}
          {line.name && <span className="font-normal">{line.name}</span>}
          <span className={line.name ? "ml-auto" : ""}>{line.text}</span>
        </div>
      ))}
    </div>
  );
}

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {series.map((s) => (
        <li key={s.name} className="flex items-center gap-2">
          <span className="size-2.5 rounded-full" style={{ background: s.color }} />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

/** The same numbers as a table, for screen readers. */
function DataTable({
  title,
  labels,
  series,
  text,
}: {
  title: string;
  labels: string[];
  series: Series[];
  text: (n: number) => string;
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            {series.map((s) => (
              <th key={s.name} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((name, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: labels may repeat
            <tr key={i}>
              <th scope="row">{name}</th>
              {series.map((s) => (
                <td key={s.name}>{text(s.values[i] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function summary(
  title: string | undefined,
  kind: string,
  labels: string[],
  series: Series[],
  text: (n: number) => string,
) {
  const only = series.length === 1 ? series[0] : undefined;
  const top = only ? only.values.indexOf(Math.max(...only.values)) : -1;
  return `${title ?? `${kind} of ${series.map((s) => s.name.toLowerCase()).join(" and ")}`}. ${labels.length} values${
    only && top >= 0 ? `, highest ${labels[top]} with ${text(only.values[top] as number)}` : ""
  }. Use the arrow keys to read them.`;
}

function guard(props: ChartProps, count: number): ReactNode | null {
  if (props.loading) return <Loading rows={4} />;
  if (!count)
    return typeof props.empty === "object" && props.empty ? (
      props.empty
    ) : (
      <Empty title={props.empty ?? "No data yet"} className="py-8!" />
    );
  return null;
}

const textWidth = (text: string, size = 13) => text.length * size * 0.56;

/** Shows every label that fits, evenly spaced. */
const labelStep = (labels: string[], band: number) =>
  Math.max(1, Math.ceil((Math.max(...labels.map((l) => textWidth(l))) + 10) / band));

/* ---------------------------------------------------------------- Bars */

interface BarChartProps extends ChartProps {
  /** Lying bars, for long names. Chosen by itself when names do not fit. */
  horizontal?: boolean;
}

export function BarChart(props: BarChartProps) {
  const { raw, labels, series } = prepare(props);
  const instead = guard(props, labels.length);
  if (instead) return instead;
  return <Bars {...props} raw={raw} labels={labels} series={series} />;
}

const isTime = (values: unknown[]) => values.every((v) => /^\d{4}-\d{2}(-\d{2})?/.test(String(v)));

function Bars({
  labels,
  raw,
  series,
  horizontal,
  height = 240,
  format,
  title,
  className,
  ...rest
}: BarChartProps & { raw: unknown[]; labels: string[]; series: Series[] }) {
  const { ref, width } = useWidth();
  const text = formatter(format);
  const all = series.flatMap((s) => s.values);
  const single = series.length === 1;
  const tight = Math.max(...labels.map((l) => textWidth(l))) > width / labels.length - 8;
  const lying =
    horizontal ??
    (single && width > 0 && tight && labels.length <= 14 && !isTime(raw) && Math.min(...all) >= 0);

  const caps =
    single &&
    labels.length <= 14 &&
    Math.max(...all.map((v) => textWidth(text(v, true)))) < width / labels.length - 4;
  const ticks = niceTicks(Math.min(0, ...all), Math.max(...all, 0) || 1);
  const [low, high] = [
    caps ? Math.min(0, ...all) : (ticks[0] as number),
    caps ? Math.max(...all, 0) || 1 : (ticks.at(-1) as number),
  ];
  const left = caps ? 0 : Math.max(...ticks.map((t) => textWidth(text(t, true)))) + 12;
  const [top, bottom] = [caps ? 24 : 10, 28];
  const plot = height - top - bottom;
  const band = (width - left) / labels.length;
  const y = (v: number) => top + plot * (1 - (v - low) / (high - low || 1));
  const thick = Math.min(28, (band * 0.64) / series.length);
  const step = labelStep(labels, band);
  const hover = useActive(labels.length, (px) => {
    const index = Math.floor((px - left) / band);
    return index >= 0 && index < labels.length ? index : null;
  });
  const name = title ?? "Bar chart";

  if (lying)
    return (
      <LyingBars {...rest} className={className} title={title} labels={labels} series={series} text={text} />
    );

  const at = hover.active;
  return (
    <div {...dom(rest)} className={cx("min-w-0", className)}>
      <Legend series={series} />
      <div
        ref={ref}
        role="img"
        aria-label={summary(title, "Bar chart", labels, series, text)}
        className="relative rounded-sm"
        style={{ height }}
        {...hover.props}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true" className="block">
            {at !== null && (
              <rect
                x={left + at * band + 1}
                y={0}
                width={Math.max(band - 2, 1)}
                height={height}
                rx={6}
                fill="var(--hover)"
              />
            )}
            {!caps &&
              ticks.map((t) => (
                <text
                  key={t}
                  x={left - 10}
                  y={y(t) + 4}
                  textAnchor="end"
                  className="fill-muted text-[0.8125rem] tabular-nums"
                >
                  {text(t, true)}
                </text>
              ))}
            {labels.map((label, i) => {
              const center = left + band * (i + 0.5);
              const start = center - (thick * series.length + 2 * (series.length - 1)) / 2;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: labels may repeat
                <g key={i}>
                  {series.map((s, k) => (
                    <path
                      key={s.name}
                      d={bar(start + k * (thick + 2), thick, y(0), y(s.values[i] ?? 0))}
                      fill={s.color}
                    />
                  ))}
                  {caps && (
                    <text
                      x={center}
                      y={Math.min(y(series[0]?.values[i] ?? 0), y(0)) - 8}
                      textAnchor="middle"
                      className="fill-ink text-[0.8125rem] font-medium tabular-nums"
                    >
                      {text(series[0]?.values[i] ?? 0, true)}
                    </text>
                  )}
                  {i % step === 0 && (
                    <text
                      x={center}
                      y={height - 8}
                      textAnchor="middle"
                      className="fill-muted text-[0.8125rem]"
                    >
                      {label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {at !== null && (
          <Tooltip
            x={left + band * (at + 0.5)}
            y={Math.min(...series.map((s) => y(s.values[at] ?? 0))) - (caps ? 16 : 0)}
            width={width}
            title={longLabel(raw[at], labels[at] as string)}
            lines={series.map((s) => ({
              name: single ? undefined : s.name,
              color: s.color,
              text: text(s.values[at] ?? 0),
            }))}
          />
        )}
      </div>
      <DataTable title={name} labels={labels} series={series} text={text} />
    </div>
  );
}

/** Months and days in full, for the tooltip. */
const longLabel = (value: unknown, short: string) =>
  /^\d{4}-\d{2}$/.test(String(value))
    ? formatDate(`${value}-01`, { month: "long", year: "numeric" })
    : /^\d{4}-\d{2}-\d{2}/.test(String(value))
      ? formatDate(String(value), { weekday: "short", day: "numeric", month: "long" })
      : short;

/** A bar from zero, rounded only at the end that shows the value. */
function bar(x: number, width: number, zero: number, end: number): string {
  const size = Math.abs(zero - end);
  if (size < 0.5) return "";
  const r = Math.min(4, width / 2, size);
  const up = end < zero ? 1 : -1;
  return `M${x} ${zero}V${end + r * up}Q${x} ${end} ${x + r} ${end}H${x + width - r}Q${x + width} ${end} ${x + width} ${end + r * up}V${zero}Z`;
}

function LyingBars({
  labels,
  series,
  text,
  title,
  className,
  ...rest
}: Common & { labels: string[]; series: Series[]; text: (n: number) => string; title?: string }) {
  const values = series[0]?.values ?? [];
  const high = Math.max(...series.flatMap((s) => s.values), 0) || 1;
  return (
    <div {...dom(rest)} className={cx("min-w-0", className)}>
      <Legend series={series} />
      <ul aria-label={title ?? "Bar chart"} className="flex flex-col gap-3.5">
        {labels.map((label, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: labels may repeat
          <li key={i}>
            <div className="flex justify-between gap-4 text-sm">
              <span className="min-w-0 truncate">{label}</span>
              {series.length === 1 && (
                <span className="font-medium tabular-nums">{text(values[i] ?? 0)}</span>
              )}
            </div>
            {series.map((s) => (
              <div key={s.name} className="mt-1.5 flex items-center gap-2">
                <div
                  className="h-2.5 min-w-0.5 rounded-r-[4px]"
                  style={{ width: `${(Math.max(s.values[i] ?? 0, 0) / high) * 100}%`, background: s.color }}
                />
                {series.length > 1 && (
                  <span className="text-sm text-muted tabular-nums">{text(s.values[i] ?? 0)}</span>
                )}
              </div>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* --------------------------------------------------------------- Lines */

export function LineChart(props: ChartProps) {
  const { raw, labels, series } = prepare(props);
  const instead = guard(props, labels.length);
  if (instead) return instead;
  return <Lines {...props} raw={raw} labels={labels} series={series} />;
}

function Lines({
  labels,
  raw,
  series,
  height = 240,
  format,
  title,
  className,
  ...rest
}: ChartProps & { raw: unknown[]; labels: string[]; series: Series[] }) {
  const { ref, width } = useWidth();
  const text = formatter(format);
  const all = series.flatMap((s) => s.values);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(...all, 0) || 1);
  const [low, high] = [ticks[0] as number, ticks.at(-1) as number];
  const left = Math.max(...ticks.map((t) => textWidth(text(t, true)))) + 16;
  const [top, bottom, right] = [10, 30, Math.max(14, textWidth(labels.at(-1) ?? "") / 2)];
  const plot = height - top - bottom;
  const inner = Math.max(width - left - right, 1);
  const count = labels.length;
  const x = (i: number) => left + (count === 1 ? inner / 2 : (inner * i) / (count - 1));
  const y = (v: number) => top + plot * (1 - (v - low) / (high - low || 1));
  const step = labelStep(labels, inner / Math.max(count - 1, 1));
  const hover = useActive(count, (px) =>
    Math.min(Math.max(Math.round(((px - left) / inner) * (count - 1)), 0), count - 1),
  );
  const at = hover.active;
  const path = (values: number[]) => values.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join("");
  return (
    <div {...dom(rest)} className={cx("min-w-0", className)}>
      <Legend series={series} />
      <div
        ref={ref}
        role="img"
        aria-label={summary(title, "Line chart", labels, series, text)}
        className="relative rounded-sm"
        style={{ height }}
        {...hover.props}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true" className="block">
            {at !== null && (
              <rect x={x(at) - 10} y={0} width={20} height={height - bottom + 6} rx={6} fill="var(--hover)" />
            )}
            {ticks.map((t) => (
              <text
                key={t}
                x={left - 14}
                y={y(t) + 4}
                textAnchor="end"
                className="fill-muted text-[0.8125rem] tabular-nums"
              >
                {text(t, true)}
              </text>
            ))}
            {labels.map(
              (label, i) =>
                (count - 1 - i) % step === 0 && (
                  <text
                    // biome-ignore lint/suspicious/noArrayIndexKey: labels may repeat
                    key={i}
                    x={x(i)}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-muted text-[0.8125rem]"
                  >
                    {label}
                  </text>
                ),
            )}
            {series.length === 1 && series[0] && count > 1 && (
              <path
                d={`${path(series[0].values)}L${x(count - 1)} ${y(0)}L${x(0)} ${y(0)}Z`}
                fill={series[0].color}
                opacity={0.1}
              />
            )}
            {series.map((s) => (
              <g key={s.name}>
                <path
                  d={path(s.values)}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <circle
                  cx={x(count - 1)}
                  cy={y(s.values[count - 1] ?? 0)}
                  r={4}
                  fill={s.color}
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
                {at !== null && (
                  <circle
                    cx={x(at)}
                    cy={y(s.values[at] ?? 0)}
                    r={5}
                    fill={s.color}
                    stroke="var(--surface)"
                    strokeWidth={2}
                  />
                )}
              </g>
            ))}
          </svg>
        )}
        {at !== null && (
          <Tooltip
            x={x(at)}
            y={Math.min(...series.map((s) => y(s.values[at] ?? 0)))}
            width={width}
            title={longLabel(raw[at], labels[at] as string)}
            lines={series.map((s) => ({
              name: series.length > 1 ? s.name : undefined,
              color: s.color,
              text: text(s.values[at] ?? 0),
            }))}
          />
        )}
      </div>
      <DataTable title={title ?? "Line chart"} labels={labels} series={series} text={text} />
    </div>
  );
}

/* --------------------------------------------------------------- Donut */

export function DonutChart(props: ChartProps) {
  const { labels, series } = prepare({
    ...props,
    value: Array.isArray(props.value) ? (props.value[0] as string) : props.value,
  });
  const titleId = useId();
  const instead = guard(props, labels.length);
  const text = formatter(props.format);
  if (instead) return instead;
  const values = (series[0]?.values ?? []).map((v) => Math.max(v, 0));
  const all = labels.map((label, i) => ({ label, value: values[i] as number })).filter((p) => p.value > 0);
  // More than seven parts cannot be told apart, so the small ones are added up.
  const sorted = all.length > 7 ? [...all].sort((a, b) => b.value - a.value) : all;
  const rest = sorted.slice(6).reduce((t, p) => t + p.value, 0);
  const shown = all.length > 7 ? [...sorted.slice(0, 6), { label: "Other", value: rest }] : sorted;
  const total = shown.reduce((t, p) => t + p.value, 0);
  const tones = shown.map((p) => toneOf(p.label));
  const byTone = shown.every((p) => isKnownChoice(p.label)) && new Set(tones).size === tones.length;
  const [radius, ring] = [70, 20];
  const around = 2 * Math.PI * radius;
  let start = 0;
  if (!total) return <Empty title="No data yet" className="py-8!" />;
  return (
    <figure
      {...dom(props)}
      className={cx("my-auto flex flex-wrap items-center gap-x-8 gap-y-5", props.className)}
      aria-labelledby={titleId}
    >
      <figcaption id={titleId} className="sr-only">
        {props.title ?? "Shares of the total"}
      </figcaption>
      <svg viewBox="0 0 160 160" className="w-40 shrink-0" aria-hidden="true">
        {shown.map((part, i) => {
          const length = (part.value / total) * around;
          const gap = shown.length > 1 ? Math.min(2, length / 2) : 0;
          const offset = start;
          start += length;
          return (
            <circle
              key={part.label}
              className={byTone ? `tone-${tones[i]}` : undefined}
              cx={80}
              cy={80}
              r={radius}
              fill="none"
              stroke={byTone ? "var(--tone)" : slot(i)}
              strokeWidth={ring}
              strokeDasharray={`${length - gap} ${around - length + gap}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 80 80)"
            >
              <title>{`${part.label}: ${text(part.value)}`}</title>
            </circle>
          );
        })}
        <text
          x={80}
          y={80}
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-ink text-xl font-semibold"
        >
          {text(total, true)}
        </text>
      </svg>
      <ul className="flex min-w-44 flex-1 flex-col gap-1.5 text-sm">
        {shown.map((part, i) => (
          <li key={part.label} className="flex items-center gap-2.5">
            <span
              className={cx("size-2.5 shrink-0 rounded-full", byTone && `tone-${tones[i]}`)}
              style={{ background: byTone ? "var(--tone)" : slot(i) }}
            />
            <span className="min-w-0 flex-1 truncate">{part.label}</span>
            <span className="font-medium tabular-nums">{text(part.value)}</span>
            <span className="w-10 text-right text-muted tabular-nums">
              {Math.round((part.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
