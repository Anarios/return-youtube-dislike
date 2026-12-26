const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const BUCKET_SIZES_MS = { hour: MS_PER_HOUR, day: MS_PER_DAY, week: 7 * MS_PER_DAY };
const MIN_VOTES_FOR_CHARTS = 10;
const MIN_VOTES_FOR_RATIO = 5;
const EXPANDABLE_SECTIONS = new Set(["activity", "map", "lists"]);
const ENGLISH_COUNTRY_NAMES = new Map([["TR", "Turkey"]]);

export {
  MS_PER_DAY,
  BUCKET_SIZES_MS,
  MIN_VOTES_FOR_CHARTS,
  MIN_VOTES_FOR_RATIO,
  EXPANDABLE_SECTIONS,
  ENGLISH_COUNTRY_NAMES,
};
