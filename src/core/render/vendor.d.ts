/* The renderer imports ECharts' prebuilt production bundle (the same code as dist/echarts.min.js,
 * as an ES module) rather than the package entry, which is the unbundled source and needs a
 * bundler to strip development checks. The bundle ships no typings of its own; it exports the same
 * API as the package entry. */
declare module "echarts/dist/echarts.esm.min.mjs" {
	export * from "echarts/types/dist/echarts";
}
