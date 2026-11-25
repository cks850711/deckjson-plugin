/* Test setup for code that parses markup with the window of the element it fills (sanitize.ts).
 * Not a test file itself.
 *
 * happy-dom's DOMParser puts a leading <template> into <body>; the HTML standard (and every browser)
 * puts it into <head>, and sanitize.ts reads it from there. `viewFor()` is a window whose DOMParser
 * moves the template to where a browser puts it, so setHTML() and appendHTML() run their real code
 * path. Nothing else about parsing is changed. */
const REAL = document.defaultView as unknown as Window & typeof globalThis;

export type ParseStep = (parsed: Document, source: string) => Document;

/** The window of a test document: a browser-like DOMParser, optionally followed by `after`. */
function viewFor(after?: ParseStep): Window & typeof globalThis {
	class BrowserParser {
		parseFromString(source: string, type: DOMParserSupportedType): Document {
			const parsed = new REAL.DOMParser().parseFromString(source, type);
			const template = parsed.body.querySelector("template");
			if (template && parsed.body.firstChild === template) parsed.head.prepend(template);
			return after ? after(parsed, source) : parsed;
		}
	}
	return { DOMParser: BrowserParser, HTMLTemplateElement: REAL.HTMLTemplateElement } as unknown as Window & typeof globalThis;
}

/** A new document whose elements find a window to parse with. `view: null` gives it none. */
export function makeDoc(options: { view?: null; after?: ParseStep } = {}): Document {
	const doc = document.implementation.createHTMLDocument("");
	if (options.view === null) return doc;
	const view = viewFor(options.after);
	Object.defineProperty(doc, "defaultView", { get: () => view, configurable: true });
	return doc;
}
