// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { acceptsFile, pickFile } from "../../src/shell/file-picker";
import { stubFileWindow } from "./dialog-fakes";

// W04: pickFile() of the editor's services is a hidden <input type=file> made in the document of the tab's
// window. The file the person chooses must be of a kind `accept` allows, and a person who cancels
// must not leave the promise hanging.

const png = () => new File([new Uint8Array([137, 80, 78, 71])], "a.png", { type: "image/png" });
const IMAGES = "image/png,image/jpeg";

function choose(input: HTMLInputElement, files: File[]): void {
	Object.defineProperty(input, "files", { value: files, configurable: true });
	input.dispatchEvent(new Event("change", { bubbles: true }));
}

const cleanups: (() => void)[] = [];
afterEach(() => {
	for (const c of cleanups.splice(0)) c();
	document.body.replaceChildren();
});
const spy = (doc: Document) => {
	const w = stubFileWindow(doc.defaultView as never);
	cleanups.push(w.restore);
	return w;
};

describe("W04 which files accept allows", () => {
	it.each([
		["a.png", "image/png", IMAGES, true],
		["a.PNG", "image/png", IMAGES, true],
		["a.jpg", "image/jpeg", IMAGES, true],
		["a.gif", "image/gif", IMAGES, false],
		["a.txt", "text/plain", IMAGES, false],
		["x.geojson", "", ".json,.geojson,application/json", true],
		["x.JSON", "application/json", ".json,.geojson,application/json", true],
		["x.deck", "", ".deck,.json", true],
		["x.zip", "application/zip", ".deck,.json", false],
		["m.mp4", "video/mp4", "video/*", true],
		["m.mov", "video/quicktime", "video/*", true],
		["m.png", "image/png", "video/*", false],
		["noext", "", IMAGES, false],
		["anything", "", "", true],
		["anything.bin", "", " , ", true],
	])("W04 %s (%s) against %s is %s", (name, type, accept, ok) => {
		expect(acceptsFile(new File([], name, { type }), accept)).toBe(ok);
	});
});

describe("W04 pickFile", () => {
	it("W04 it makes a hidden file input in the tab's document with the accept list, opens it once, and removes it again", async () => {
		const pop = new Window().document as unknown as Document;
		const w = spy(pop);
		const p = pickFile({ doc: pop }, IMAGES);
		const input = w.clicks[0] as HTMLInputElement;
		expect(w.clicks).toHaveLength(1);
		expect(input.ownerDocument).toBe(pop);
		expect(input.type).toBe("file");
		expect(input.accept).toBe(IMAGES);
		expect(input.hidden).toBe(true);
		expect(pop.body.contains(input)).toBe(true);
		const file = png();
		choose(input, [file]);
		expect(await p).toBe(file);
		expect(pop.body.contains(input)).toBe(false);
		expect(document.querySelector("input")).toBeNull();
	});

	it("W04 a file of a kind accept does not allow is refused: null, and the caller is told which file", async () => {
		const w = spy(document);
		const refused: string[] = [];
		const p = pickFile({ doc: document }, IMAGES, (f) => refused.push(f.name));
		choose(w.clicks[0] as HTMLInputElement, [new File(["x"], "notes.txt", { type: "text/plain" })]);
		expect(await p).toBeNull();
		expect(refused).toEqual(["notes.txt"]);
	});

	it("W04 the cancel event ends the promise with null", async () => {
		const w = spy(document);
		const p = pickFile({ doc: document }, IMAGES);
		(w.clicks[0] as HTMLInputElement).dispatchEvent(new Event("cancel"));
		expect(await p).toBeNull();
		expect(document.querySelector("input")).toBeNull();
	});

	it("W04 a change with no file in it ends the promise with null", async () => {
		const w = spy(document);
		const p = pickFile({ doc: document }, IMAGES);
		choose(w.clicks[0] as HTMLInputElement, []);
		expect(await p).toBeNull();
	});

	it("W04 the tab going away (its signal aborts) ends the promise with null and removes the input; a later answer changes nothing", async () => {
		const w = spy(document);
		const ctl = new AbortController();
		const p = pickFile({ doc: document, signal: ctl.signal }, IMAGES);
		const input = w.clicks[0] as HTMLInputElement;
		ctl.abort();
		expect(await p).toBeNull();
		expect(document.querySelector("input")).toBeNull();
		choose(input, [png()]);
	});

	it("W04 a tab that is already gone opens nothing", async () => {
		const w = spy(document);
		const ctl = new AbortController();
		ctl.abort();
		expect(await pickFile({ doc: document, signal: ctl.signal }, IMAGES)).toBeNull();
		expect(w.clicks).toHaveLength(0);
	});

	it("W04 two picks at once each get their own answer", async () => {
		const w = spy(document);
		const a = pickFile({ doc: document }, IMAGES);
		const b = pickFile({ doc: document }, ".json");
		const [ia, ib] = w.clicks as [HTMLInputElement, HTMLInputElement];
		const f = new File(["{}"], "m.json", { type: "application/json" });
		choose(ib, [f]);
		choose(ia, [png()]);
		expect((await b)?.name).toBe("m.json");
		expect((await a)?.name).toBe("a.png");
	});

	it("W04 a click that throws ends the promise with null", async () => {
		const proto = window.HTMLInputElement.prototype;
		const before = Object.getOwnPropertyDescriptor(proto, "click");
		Object.defineProperty(proto, "click", { configurable: true, writable: true, value: () => { throw new Error("no window"); } });
		const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
		try {
			expect(await pickFile({ doc: document }, IMAGES)).toBeNull();
		} finally {
			if (before) Object.defineProperty(proto, "click", before);
			err.mockRestore();
		}
	});
});
