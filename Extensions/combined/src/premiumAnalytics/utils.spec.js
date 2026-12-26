/**
 * @jest-environment jsdom
 */

import {
  sanitizeCount,
  toEpoch,
  capitalize,
  debounce,
  createRetryTimer,
  safeJson,
  getCountryDisplayName,
} from "./utils";

describe("premiumAnalytics.utils", () => {
  describe("sanitizeCount", () => {
    it.each([
      ["1234", 1234],
      [1234.8, 1234],
      ["0", 0],
      [-10, 0],
      ["not-a-number", 0],
    ])("normalizes %p to %p", (input, expected) => {
      expect(sanitizeCount(input)).toBe(expected);
    });
  });

  describe("toEpoch", () => {
    it("converts ISO strings to epoch milliseconds", () => {
      const date = "2025-01-02T03:04:05.000Z";
      expect(toEpoch(date)).toBe(new Date(date).getTime());
    });

    it("accepts Date instances", () => {
      const value = new Date("2025-01-02T06:07:08.000Z");
      expect(toEpoch(value)).toBe(value.getTime());
    });

    it("returns null for invalid inputs", () => {
      expect(toEpoch(null)).toBeNull();
      expect(toEpoch(undefined)).toBeNull();
      expect(toEpoch("invalid")).toBeNull();
    });
  });

  describe("capitalize", () => {
    it("capitalizes the first character", () => {
      expect(capitalize("likes")).toBe("Likes");
    });

    it("returns empty string for falsy values", () => {
      expect(capitalize("")).toBe("");
      expect(capitalize()).toBe("");
      expect(capitalize(null)).toBe("");
    });
  });

  describe("createRetryTimer", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
    });

    it("keeps a single pending retry however often it is scheduled", () => {
      const callback = jest.fn();
      const retry = createRetryTimer(callback, 250);

      retry.schedule();
      retry.schedule();

      expect(jest.getTimerCount()).toBe(1);
      jest.advanceTimersByTime(250);
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it("can be scheduled again after the retry runs", () => {
      const callback = jest.fn(() => retry.schedule());
      const retry = createRetryTimer(callback, 250);

      retry.schedule();
      jest.advanceTimersByTime(250);

      expect(jest.getTimerCount()).toBe(1);
    });

    it("never runs a cancelled retry", () => {
      const callback = jest.fn();
      const retry = createRetryTimer(callback, 250);

      retry.schedule();
      retry.cancel();
      jest.advanceTimersByTime(1000);

      expect(callback).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe("debounce", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("delays execution until the wait period passes", () => {
      const fn = jest.fn();
      const debounced = debounce(fn, 200);

      debounced("first");
      debounced("second");

      expect(fn).not.toHaveBeenCalled();
      jest.advanceTimersByTime(200);

      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn).toHaveBeenCalledWith("second");
    });
  });

  describe("safeJson", () => {
    it("returns parsed JSON when response is valid", async () => {
      const response = {
        clone: () => ({
          json: () => Promise.resolve({ ok: true }),
        }),
      };

      await expect(safeJson(response)).resolves.toEqual({ ok: true });
    });

    it("returns null when parsing fails", async () => {
      const response = {
        clone: () => ({
          json: () => Promise.reject(new Error("boom")),
        }),
      };

      await expect(safeJson(response)).resolves.toBeNull();
    });
  });

  describe("getCountryDisplayName", () => {
    it.each([
      ["TR", "Türkiye", "Turkey"],
      ["tr", "Türkiye", "Turkey"],
      [" TR ", undefined, "Turkey"],
      ["DE", "Germany", "Germany"],
      [undefined, "Germany", "Germany"],
      ["", undefined, undefined],
    ])("shows %p with remote name %p as %p", (countryCode, countryName, expected) => {
      expect(getCountryDisplayName(countryCode, countryName)).toBe(expected);
    });

    it("uses the browser language and keeps the remote name for unknown codes", () => {
      global.chrome = { i18n: { getUILanguage: () => "de" } };
      try {
        expect(getCountryDisplayName("PL", "Poland")).toBe("Polen");
        expect(getCountryDisplayName("TR", "Türkiye")).toBe("Türkei");
        expect(getCountryDisplayName("QX", "Somewhere")).toBe("Somewhere");
        expect(getCountryDisplayName("</li>", "Somewhere")).toBe("Somewhere");
      } finally {
        delete global.chrome;
      }
    });
  });
});
