/* Public surface of the core: what the browser bundle (scripts/build-browser.mjs) exposes as the
 * global `DeckJsonCore`. The plugin itself imports core modules directly; this file exists so the
 * comparison harness can reach the same functions from a plain web page. */
export { NotImplementedError, renderPage } from "./render";
export type { RenderOptions, RenderResult } from "./render";
