import { init, registerMap, use } from "echarts/core";
import { LineChart, MapChart, ScatterChart } from "echarts/charts";
import {
  DataZoomInsideComponent,
  DataZoomSliderComponent,
  GeoComponent,
  GridComponent,
  LegendPlainComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

use([
  CanvasRenderer,
  DataZoomInsideComponent,
  DataZoomSliderComponent,
  GeoComponent,
  GridComponent,
  LegendPlainComponent,
  LineChart,
  MapChart,
  ScatterChart,
  TooltipComponent,
  VisualMapContinuousComponent,
]);

export { init, registerMap };
