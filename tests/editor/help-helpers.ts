/* Shared by the K41 tests. The help text reaches the page through the sanitizer (sanitize.ts), which
 * reads the parsed fragment from <head> the way every browser puts it; happy-dom's DOMParser puts it
 * into <body> (see tests/core/markup-dom.ts). `browserParser()` makes the test window's DOMParser
 * move it to where a browser puts it, for the whole test file. Nothing else about parsing changes. */
import { afterAll, beforeAll } from "vitest";

export function browserParser(): void {
	const win = window as unknown as { DOMParser: typeof DOMParser };
	const REAL = win.DOMParser;
	beforeAll(() => {
		win.DOMParser = class extends REAL {
			override parseFromString(source: string, type: DOMParserSupportedType): Document {
				const parsed = super.parseFromString(source, type);
				const template = parsed.body.querySelector("template");
				if (template && parsed.body.firstChild === template) parsed.head.prepend(template);
				return parsed;
			}
		};
	});
	afterAll(() => {
		win.DOMParser = REAL;
	});
}
