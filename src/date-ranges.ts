// Turns a tool's period into two exact instants, as the REST API does
// (lib/rest-dates.ts in the repository: the two are held to the same answers
// by src/tests/period-agreement.test.ts).
//
// A calendar day is the whole day in one named timezone: the machine's own,
// which is the user's for the local server and UTC for the hosted one. The
// same zone is sent with the report (see queryAnalytics), so the days a
// report is grouped into are the days the period was cut along. Before, the
// period began at the machine's midnight and the report was grouped by UTC
// days, so its first and last day were part days.

export interface DateRange {
  start: Date;
  end: Date;
  interval: "hour" | "day";
  /** The zone the days were read in, and the one the report is grouped by. */
  timeZone: string;
  /** Set when the period is whole days: its first and last, as YYYY-MM-DD. */
  days?: { first: string; last: string };
}

type CalendarDay = { y: number; m: number; d: number };

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// A name as IANA writes them, with a place in it, or UTC. An offset
// ("+01:00") is not taken: the database reads it the other way round. Nor is
// a short name: "PST" is Los Angeles with its summer time here and a fixed
// eight hours in the database, which groups the rows by it.
const ZONE_NAME = /^(?:UTC|utc|[A-Za-z][A-Za-z0-9_]*(?:\/[A-Za-z0-9_+-]+)+)$/;

/** The machine's timezone by name, or UTC when it has none the API takes. */
export function hostTimeZone(): string {
  try {
    const name = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof name === "string" && ZONE_NAME.test(name)) {
      new Intl.DateTimeFormat("en-GB", { timeZone: name });
      return name;
    }
  } catch {
    // An environment without timezone data.
  }
  return "UTC";
}

// A real calendar day, or null for anything else (2026-02-30 included).
function parseDay(value: string): CalendarDay | null {
  const match = DAY.exec(value);
  if (!match) return null;
  const [y, m, d] = match.slice(1).map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return { y, m, d };
}

const text = ({ y, m, d }: CalendarDay): string =>
  `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// How far the timezone is ahead of UTC at this instant, in milliseconds.
function offsetAt(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

// The instant a calendar day starts in the timezone: the first instant whose
// local date is that day. Midnight is tried with the offset in force a day
// and a half before and after it. A try is right when the offset it used is
// the offset at the instant it gives. Where the clocks go forward at midnight
// that midnight does not exist and neither try is right: the day starts at
// the change, the later of the two. Where they go back onto midnight it
// happens twice, and the day starts at the first.
function startOfDay({ y, m, d }: CalendarDay, timeZone: string): number {
  const guess = Date.UTC(y, m - 1, d);
  const reach = 36 * HOUR_MS;
  const tries = [...new Set([offsetAt(guess - reach, timeZone), offsetAt(guess + reach, timeZone)])]
    .map((offset) => ({ at: guess - offset, offset }));
  const right = tries.filter((t) => offsetAt(t.at, timeZone) === t.offset).map((t) => t.at);
  return right.length > 0 ? Math.min(...right) : Math.max(...tries.map((t) => t.at));
}

function addDays({ y, m, d }: CalendarDay, days: number): CalendarDay {
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return { y: next.getUTCFullYear(), m: next.getUTCMonth() + 1, d: next.getUTCDate() };
}

// The last millisecond of a calendar day: one before the next day starts.
// The reports take both ends of a period as part of it, so a day that ended
// where the next began shared that instant with it.
function endOfDay(day: CalendarDay, timeZone: string): number {
  return startOfDay(addDays(day, 1), timeZone) - 1;
}

function todayIn(now: Date, timeZone: string): CalendarDay {
  const local = new Date(now.getTime() + offsetAt(now.getTime(), timeZone));
  return { y: local.getUTCFullYear(), m: local.getUTCMonth() + 1, d: local.getUTCDate() };
}

const daysBetween = (first: CalendarDay, last: CalendarDay): number =>
  Math.round((Date.UTC(last.y, last.m - 1, last.d) - Date.UTC(first.y, first.m - 1, first.d)) / DAY_MS);

// Up to two calendar days are read by the hour. Counted in days: the two
// days around the night the clocks go back are 49 hours.
const intervalFor = (first: CalendarDay, last: CalendarDay): "hour" | "day" => (daysBetween(first, last) <= 1 ? "hour" : "day");

// Null when the run holds no instant: a day the zone never had (Samoa
// skipped 30 December 2011) starts where the next one does and would end a
// millisecond before that.
function wholeDays(first: CalendarDay, last: CalendarDay, timeZone: string): DateRange | null {
  const start = startOfDay(first, timeZone);
  const end = endOfDay(last, timeZone);
  if (end < start) return null;
  return {
    start: new Date(start), end: new Date(end), interval: intervalFor(first, last),
    timeZone, days: { first: text(first), last: text(last) },
  };
}

function invalid(period: string): Error {
  return new Error(
    `Invalid period: "${period}". Use "today", "yesterday", "7d", "30d", "90d" (any number of days), or "YYYY-MM-DD..YYYY-MM-DD"`,
  );
}

/**
 * Parse a period into a date range.
 * "today": the day so far. "yesterday": the whole of it. "7d" (any number of
 * days up to 9999): that many whole days before today, and today so far.
 * "YYYY-MM-DD..YYYY-MM-DD": those days, whole.
 */
export function parsePeriod(period: string, now: Date = new Date(), timeZone: string = hostTimeZone()): DateRange {
  const today = todayIn(now, timeZone);
  const toNow = (first: CalendarDay): DateRange => {
    const start = startOfDay(first, timeZone);
    return { start: new Date(start), end: new Date(now.getTime()), interval: intervalFor(first, today), timeZone };
  };

  if (period === "today") return { ...toNow(today), interval: "hour" };
  if (period === "yesterday") {
    const yesterday = addDays(today, -1);
    const whole = wholeDays(yesterday, yesterday, timeZone);
    if (whole) return { ...whole, interval: "hour" };
    throw invalid(period);
  }
  const days = /^(\d{1,4})d$/.exec(period);
  if (days) return toNow(addDays(today, -Number(days[1])));

  const range = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(period);
  if (range) {
    const first = parseDay(range[1]);
    const last = parseDay(range[2]);
    const whole = first && last && daysBetween(first, last) >= 0 ? wholeDays(first, last, timeZone) : null;
    if (whole) return whole;
  }
  throw invalid(period);
}

/**
 * The instants of a run of whole days in a timezone, or null when either is
 * not a calendar day. For a report that names its own days (Search Console's
 * are Pacific days).
 */
export function dayRange(first: string, last: string, timeZone: string): { start: Date; end: Date } | null {
  const from = parseDay(first);
  const to = parseDay(last);
  if (!from || !to) return null;
  const start = startOfDay(from, timeZone);
  const end = endOfDay(to, timeZone);
  return end < start ? null : { start: new Date(start), end: new Date(end) };
}

/**
 * The period before, for comparison, sharing no instant with this one.
 * Whole days are compared with the same number of whole days before them
 * (which need not be the same number of hours: clocks change). A period that
 * ends now is compared with the same length of time just before it began.
 */
export function getPreviousPeriod(range: DateRange): DateRange {
  const first = range.days ? parseDay(range.days.first) : null;
  const last = range.days ? parseDay(range.days.last) : null;
  if (first && last) {
    const count = daysBetween(first, last) + 1;
    const before = wholeDays(addDays(first, -count), addDays(first, -1), range.timeZone);
    if (before) return { ...before, interval: range.interval };
  }
  const end = range.start.getTime() - 1;
  const length = range.end.getTime() - range.start.getTime();
  return { start: new Date(end - length), end: new Date(end), interval: range.interval, timeZone: range.timeZone };
}
