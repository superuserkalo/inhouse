import { addDays } from "../format.ts";
import { session } from "../runtime.ts";

/** 0 for Sunday. */
export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** 0 for Sunday, as the locale has it. */
function firstWeekday(): number {
  try {
    const locale = new Intl.Locale(session().app.locale || "en") as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
  } catch {
    return 1;
  }
}

/** The first day of the week this day is in. */
export const weekStart = (day: string) => addDays(day, -((weekday(day) - firstWeekday() + 7) % 7));
