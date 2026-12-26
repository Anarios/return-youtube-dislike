import { ENGLISH_COUNTRY_NAMES } from "./constants";

let countryNames = null;

export function getEnglishCountryName(countryCode, countryName) {
  return ENGLISH_COUNTRY_NAMES.get(normalizeCountryCode(countryCode)) ?? countryName;
}

export function getCountryDisplayName(countryCode, countryName) {
  const code = normalizeCountryCode(countryCode);
  const names = getLocalizedCountryNames();
  if (names.language.startsWith("en") && ENGLISH_COUNTRY_NAMES.has(code)) return ENGLISH_COUNTRY_NAMES.get(code);
  return (/^[A-Z]{2}$/.test(code) && names.display.of(code)) || countryName;
}

function normalizeCountryCode(countryCode) {
  return typeof countryCode === "string" ? countryCode.trim().toUpperCase() : "";
}

function getLocalizedCountryNames() {
  const requested = globalThis.chrome?.i18n?.getUILanguage?.();
  if (countryNames === null || countryNames.requested !== requested) {
    const display = new Intl.DisplayNames(requested, { type: "region", fallback: "none" });
    countryNames = { requested, display, language: display.resolvedOptions().locale };
  }
  return countryNames;
}

export function sanitizeCount(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    return 0;
  }
  return Math.trunc(number);
}

export function toEpoch(value) {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function capitalize(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "";
}

export function debounce(fn, delay) {
  let timeoutId;
  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

export function createRetryTimer(callback, delay) {
  let timeoutId = null;
  return {
    schedule() {
      if (timeoutId !== null) return;
      timeoutId = setTimeout(() => {
        timeoutId = null;
        callback();
      }, delay);
    },
    cancel() {
      if (timeoutId === null) return;
      clearTimeout(timeoutId);
      timeoutId = null;
    },
  };
}

export function safeJson(response) {
  return response
    .clone()
    .json()
    .catch(() => null);
}
