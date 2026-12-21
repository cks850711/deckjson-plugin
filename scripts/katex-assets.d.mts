import type { Plugin } from "esbuild";
/** Replaces src/core/render/katex-assets.ts with the real KaTeX stylesheet and fonts when a build loads it. */
export declare const katexAssetsPlugin: Plugin;
