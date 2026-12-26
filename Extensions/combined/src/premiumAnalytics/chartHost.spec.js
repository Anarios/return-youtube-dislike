/** @jest-environment jsdom */
jest.mock("./echarts", () => ({ init: jest.fn() }));

import { init } from "./echarts";
import { createChart, disposeChart } from "./chartHost";

describe("chart host", () => {
  let observer;
  let chart;
  let container;

  function setSize(width, height) {
    Object.defineProperties(container, {
      clientWidth: { value: width, configurable: true },
      clientHeight: { value: height, configurable: true },
    });
    observer.notify();
  }

  beforeEach(() => {
    global.ResizeObserver = class {
      constructor(notify) {
        this.notify = notify;
        this.observe = jest.fn();
        this.disconnect = jest.fn();
        observer = this;
      }
    };
    chart = { getWidth: () => 100, getHeight: () => 220, resize: jest.fn(), dispose: jest.fn() };
    init.mockReturnValue(chart);
    container = document.createElement("div");
    expect(createChart(container)).toBe(chart);
    expect(observer.observe).toHaveBeenCalledWith(container);
  });

  afterEach(() => {
    delete global.ResizeObserver;
  });

  it("resizes a chart created in a hidden page once its container gets a size", () => {
    setSize(0, 0);
    expect(chart.resize).not.toHaveBeenCalled();
    setSize(400, 220);
    expect(chart.resize).toHaveBeenCalledTimes(1);
  });

  it("does not interrupt the first drawing when the size already fits", () => {
    setSize(100, 220);
    expect(chart.resize).not.toHaveBeenCalled();
  });

  it("stops watching a disposed chart", () => {
    disposeChart(chart);
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
    expect(chart.dispose).toHaveBeenCalledTimes(1);
  });
});
