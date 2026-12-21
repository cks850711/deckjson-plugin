import type { Plugin } from "esbuild";
export declare const vendorPatchesPlugin: Plugin;
/** `text` with `from` replaced by `to`; throws unless `from` occurs exactly `times` times. */
export declare function replaceExactly(text: string, from: string, to: string, times: number, label: string): string;
/** `text` with the one match of `pattern` replaced; throws unless there is exactly one. */
export declare function replacePatternOnce(text: string, pattern: RegExp, to: string, label: string): string;
export declare function patchJszipUtils(text: string): string;
export declare function patchEchartsGeoJson(text: string): string;
