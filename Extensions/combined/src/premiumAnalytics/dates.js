import { MS_PER_DAY } from "./constants";

const VOTE_DATES_START = Date.UTC(2022, 6, 15);
const VOTE_DATES_START_MONTH_END = Date.UTC(2022, 7, 1);

// Day and week buckets start at midnight UTC, so local time would move them to the previous day in the Americas.
function resolveTimeZone(bucketMs) {
  return usesUtcDays(bucketMs) ? "UTC" : undefined;
}

export function usesUtcDays(bucketMs) {
  return bucketMs >= MS_PER_DAY;
}

export function formatDate(ms, bucketMs = MS_PER_DAY) {
  return new Date(ms).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: resolveTimeZone(bucketMs) });
}

export function formatPointTime(ms, bucketMs) {
  return usesUtcDays(bucketMs)
    ? formatDate(ms, bucketMs)
    : new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function formatDateRange(range, bucketMs) {
  if (!range) return "";
  const from = formatDate(range.from, bucketMs);
  const to = formatDate(range.to, bucketMs);
  return from === to ? from : `${from} – ${to}`;
}

export function startsWhereVoteDatesStart(range) {
  return range != null && range.from < VOTE_DATES_START_MONTH_END;
}

export function formatVoteDatesStart() {
  return formatDate(VOTE_DATES_START);
}
