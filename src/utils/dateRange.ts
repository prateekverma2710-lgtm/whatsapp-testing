import { env } from '../config/env';
import type { CollectionPeriodId, DateRangeSelection } from '../types/whatsapp';

interface CalendarParts {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
}

function getCalendarPartsInTimeZone(date: Date, timeZone: string): CalendarParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  return { year, month, day };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatYmd(parts: CalendarParts): string {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function shiftCalendarDays(parts: CalendarParts, deltaDays: number): CalendarParts {
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

/**
 * Computes the UTC offset in milliseconds for an IANA timeZone at a given UTC instant,
 * avoiding any dependence on the host server's OS timezone.
 */
function getTimeZoneOffsetMs(utcDate: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(utcDate);
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  const m = Number(parts.find((p) => p.type === 'month')?.value);
  const d = Number(parts.find((p) => p.type === 'day')?.value);
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value);
  const hr = rawHour === 24 ? 0 : rawHour;
  const min = Number(parts.find((p) => p.type === 'minute')?.value);
  const sec = Number(parts.find((p) => p.type === 'second')?.value);

  const asUtcMs = Date.UTC(y, m - 1, d, hr, min, sec);
  const truncatedUtcMs = Math.floor(utcDate.getTime() / 1000) * 1000;
  return asUtcMs - truncatedUtcMs;
}

function zonedWallTimeToUtcIso(
  parts: CalendarParts,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string
): string {
  const approxUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute, second, ms);
  const offset1 = getTimeZoneOffsetMs(new Date(approxUtcMs), timeZone);
  const firstPassMs = approxUtcMs - offset1;
  const offset2 = getTimeZoneOffsetMs(new Date(firstPassMs), timeZone);
  return new Date(approxUtcMs - offset2).toISOString();
}

/**
 * Calculates calendar date boundaries (YYYY-MM-DD) and exact UTC ISO instants
 * in the configured business timezone (never assuming UTC === business timezone).
 */
export function calculateCollectionDateRange(
  period: CollectionPeriodId,
  now = new Date(),
  timeZone = env.BUSINESS_TIMEZONE
): DateRangeSelection {
  const today = getCalendarPartsInTimeZone(now, timeZone);

  let startParts: CalendarParts;
  let endParts: CalendarParts;

  switch (period) {
    case 'PERIOD_TODAY':
      startParts = today;
      endParts = today;
      break;
    case 'PERIOD_YESTERDAY': {
      const yesterday = shiftCalendarDays(today, -1);
      startParts = yesterday;
      endParts = yesterday;
      break;
    }
    case 'PERIOD_LAST_7_DAYS':
      startParts = shiftCalendarDays(today, -6);
      endParts = today;
      break;
    case 'PERIOD_THIS_MONTH':
      startParts = { year: today.year, month: today.month, day: 1 };
      endParts = today;
      break;
    case 'PERIOD_LAST_MONTH': {
      const prevMonth = today.month === 1 ? 12 : today.month - 1;
      const prevYear = today.month === 1 ? today.year - 1 : today.year;
      startParts = { year: prevYear, month: prevMonth, day: 1 };
      endParts = {
        year: prevYear,
        month: prevMonth,
        day: getDaysInMonth(prevYear, prevMonth),
      };
      break;
    }
  }

  return {
    period,
    startDate: formatYmd(startParts),
    endDate: formatYmd(endParts),
    startIso: zonedWallTimeToUtcIso(startParts, 0, 0, 0, 0, timeZone),
    endIso: zonedWallTimeToUtcIso(endParts, 23, 59, 59, 999, timeZone),
    timezone: timeZone,
  };
}
