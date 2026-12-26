import { init } from "./echarts";

const sizeObservers = new WeakMap();

export function createChart(container) {
  const chart = init(container);
  const observer = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = container;
    if (clientWidth === 0 || clientHeight === 0) return;
    if (clientWidth !== chart.getWidth() || clientHeight !== chart.getHeight()) chart.resize();
  });
  observer.observe(container);
  sizeObservers.set(chart, observer);
  return chart;
}

export function disposeChart(chart) {
  sizeObservers.get(chart)?.disconnect();
  chart.dispose();
}
