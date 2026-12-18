// Departure times for commute scoring, in America/New_York, converted to UTC
// with the real offset for that date (DST-safe, nothing hardcoded).
// Uses the next Mon–Thu week where none of the four days is a US federal holiday
// and every departure is still in the future.

const TZ = "America/New_York";

// Offset (ms) of TZ from UTC at a given instant.
function tzOffsetMs(utcMs) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(utcMs))
    .reduce((o, p) => ((o[p.type] = p.value), o), {});
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return asUtc - utcMs;
}

// Local wall time in New York -> UTC Date.
export function nyToUtc(y, m, d, hh, mm) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let utc = guess - tzOffsetMs(guess);
  utc = guess - tzOffsetMs(utc); // second pass settles DST edges
  return new Date(utc);
}

// ---- US federal holidays (observed dates) ----
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
function nthWeekday(y, m, weekday, n) { // weekday 0=Sun
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}
function lastWeekday(y, m, weekday) {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const wd = new Date(Date.UTC(y, m - 1, last)).getUTCDay();
  return last - ((wd - weekday + 7) % 7);
}
function observed(y, m, d) {
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const dt = new Date(Date.UTC(y, m - 1, d + (wd === 6 ? -1 : wd === 0 ? 1 : 0)));
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}
export function federalHolidays(y) {
  return new Set([
    observed(y, 1, 1), ymd(y, 1, nthWeekday(y, 1, 1, 3)), ymd(y, 2, nthWeekday(y, 2, 1, 3)),
    ymd(y, 5, lastWeekday(y, 5, 1)), observed(y, 6, 19), observed(y, 7, 4),
    ymd(y, 9, nthWeekday(y, 9, 1, 1)), ymd(y, 10, nthWeekday(y, 10, 1, 2)), observed(y, 11, 11),
    ymd(y, 11, nthWeekday(y, 11, 4, 4)), observed(y, 12, 25),
    observed(y + 1, 1, 1), // Jan 1 of next year can be observed on Dec 31
  ]);
}

const DAY_OFFSET = { Mon: 0, Tue: 1, Wed: 2, Thu: 3 };

// Returns { Mon: "YYYY-MM-DD", ... } for the chosen week.
export function chooseWeek(now = new Date()) {
  // start from the Monday after today (New York date)
  const nyNow = new Date(now.getTime() + tzOffsetMs(now.getTime()));
  let base = Date.UTC(nyNow.getUTCFullYear(), nyNow.getUTCMonth(), nyNow.getUTCDate());
  const wd = new Date(base).getUTCDay();
  base += ((8 - wd) % 7 || 7) * 86400000; // next Monday, never today
  for (let w = 0; w < 10; w++) {
    const mon = new Date(base + w * 7 * 86400000);
    const days = {};
    let ok = true;
    for (const [name, off] of Object.entries(DAY_OFFSET)) {
      const dt = new Date(mon.getTime() + off * 86400000);
      const s = ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      if (federalHolidays(dt.getUTCFullYear()).has(s)) ok = false;
      days[name] = s;
    }
    if (ok) return days;
  }
  throw new Error("No holiday-free week found");
}

// UTC ISO departure for a weekday + "HH:MM" New York time.
export function departureIso(week, day, hm) {
  const [y, m, d] = week[day].split("-").map(Number);
  const [hh, mm] = hm.split(":").map(Number);
  return nyToUtc(y, m, d, hh, mm).toISOString();
}
