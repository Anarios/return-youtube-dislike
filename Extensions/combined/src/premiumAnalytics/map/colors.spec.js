/**
 * @jest-environment node
 */

jest.mock("../panel", () => ({ describeChart: jest.fn() }));
jest.mock("../../utils", () => ({ localize: (key) => key }));
jest.mock("../theme", () => ({
  getMutedTextColor: () => "#222222",
  getBorderColor: () => "#333333",
  getSurfaceColor: () => "#444444",
  getHoverFillColor: () => "#555555",
}));

import { use } from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { init } from "../echarts";
import { analyticsState } from "../state";
import { renderMap } from "./index";

use([SVGRenderer]);

const GREY = "#9ca3af";

describe("map colors", () => {
  afterEach(() => {
    analyticsState.mapChart?.dispose();
    analyticsState.mapChart = null;
    analyticsState.panelElement = null;
    analyticsState.currentMode = "ratio";
  });

  it.each([
    ["ratio", 0, 4, true],
    ["ratio", 0, 5, false],
    ["dislikes", 0, 4, false],
  ])("draws a country in %s view with %i likes and %i dislikes in grey: %s", (mode, likes, dislikes, grey) => {
    const chart = init(null, null, { renderer: "svg", ssr: true, width: 600, height: 300 });
    chart.on = jest.fn();
    analyticsState.mapChart = chart;
    analyticsState.panelElement = { querySelector: () => null };
    analyticsState.currentMode = mode;

    renderMap([{ countryCode: "BR", countryName: "Brazil", likes, dislikes }]);

    const fills = new Set([...chart.renderToSVGString().matchAll(/fill="([^"]+)"/g)].map(([, fill]) => fill));
    expect(fills.has(GREY)).toBe(grey);
    expect(fills.has("#444444")).toBe(true);
    expect([...fills].filter((fill) => !["none", "#444444"].includes(fill))).toHaveLength(1);
  });
});
