export type Every = "hour" | "day" | "weekday" | "week" | "month" | "custom";

export interface Schedule {
  every: Every;
  /** "07:30" */
  time: string;
  /** 0 is Sunday. */
  weekday: number;
  date: number;
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function toCron({ every, time, weekday, date }: Schedule): string {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  switch (every) {
    case "hour":
      return `${minute} * * * *`;
    case "weekday":
      return `${minute} ${hour} * * 1-5`;
    case "week":
      return `${minute} ${hour} * * ${weekday}`;
    case "month":
      return `${minute} ${hour} ${date} * *`;
    default:
      return `${minute} ${hour} * * *`;
  }
}

export function fromCron(cron: string): Schedule {
  const plain: Schedule = { every: "custom", time: "07:00", weekday: 1, date: 1 };
  const [minute = "", hour = "", date = "", month = "", weekday = ""] = cron.trim().split(/\s+/);
  const isNumber = (text: string) => /^\d+$/.test(text);
  if (!isNumber(minute) || month !== "*") return plain;
  const two = (text: string) => text.padStart(2, "0");
  if (hour === "*" && date === "*" && weekday === "*")
    return { ...plain, every: "hour", time: `00:${two(minute)}` };
  if (!isNumber(hour)) return plain;
  const time = `${two(hour)}:${two(minute)}`;
  if (date === "*" && weekday === "*") return { ...plain, every: "day", time };
  if (date === "*" && weekday === "1-5") return { ...plain, every: "weekday", time };
  if (date === "*" && /^[0-7]$/.test(weekday))
    return { ...plain, every: "week", time, weekday: Number(weekday) % 7 };
  if (isNumber(date) && weekday === "*") return { ...plain, every: "month", time, date: Number(date) };
  return plain;
}

export function describeCron(cron: string): string {
  const { every, time, weekday, date } = fromCron(cron);
  switch (every) {
    case "hour":
      return `Every hour at ${time.slice(3)} minutes past`;
    case "day":
      return `Every day at ${time}`;
    case "weekday":
      return `Monday to Friday at ${time}`;
    case "week":
      return `Every ${WEEKDAYS[weekday]} at ${time}`;
    case "month":
      return `On day ${date} of each month at ${time}`;
    default:
      return `Custom schedule (${cron})`;
  }
}
