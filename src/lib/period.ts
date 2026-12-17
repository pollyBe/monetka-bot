export type Frequency = "daily" | "weekly" | "unlimited" | "once";

/** Календарная дата в заданном часовом поясе. */
export function localDate(date: Date, timeZone: string): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** ISO-неделя (понедельник — первый день) для календарной даты. */
export function isoWeek(y: number, m: number, d: number): { year: number; week: number } {
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNum = date.getUTCDay() || 7; // 1..7, понедельник = 1
  date.setUTCDate(date.getUTCDate() + 4 - dayNum); // четверг этой недели
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: date.getUTCFullYear(), week };
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Ключ периода, в котором дело можно отметить один раз.
 * null — ограничения нет.
 */
export function periodKey(frequency: Frequency, date: Date, timeZone: string): string | null {
  switch (frequency) {
    case "unlimited":
      return null;
    case "once":
      return "once";
    case "daily": {
      const { y, m, d } = localDate(date, timeZone);
      return `d:${y}-${pad(m)}-${pad(d)}`;
    }
    case "weekly": {
      const { y, m, d } = localDate(date, timeZone);
      const { year, week } = isoWeek(y, m, d);
      return `w:${year}-W${pad(week)}`;
    }
  }
}

export const FREQUENCIES: Frequency[] = ["daily", "weekly", "unlimited", "once"];
