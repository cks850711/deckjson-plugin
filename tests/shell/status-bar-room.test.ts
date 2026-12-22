// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { EditorTab } from "../../src/shell/editor-tab";

// Obsidian's status bar floats over the bottom right corner of the window: what of the editor lies under
// it is told to the style sheet, which leaves that much room. Rectangles are chosen by the test.

type Box = { left: number; top: number; width: number; height: number };
const PROPS: Box = { left: 980, top: 80, width: 220, height: 720 };
const VIEWBAR: Box = { left: 150, top: 772, width: 830, height: 28 };
let bar: Box = { left: 0, top: 0, width: 0, height: 0 };

const rect = (b: Box): DOMRect => ({ ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => b });
const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "getBoundingClientRect");
const tabs: EditorTab[] = [];
afterEach(() => {
	for (const t of tabs.splice(0)) t.close();
	if (original) Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", original);
	else delete (HTMLElement.prototype as Partial<HTMLElement>).getBoundingClientRect;
	document.body.replaceChildren();
});

async function tab(under: Box, hidden = false): Promise<HTMLElement> {
	bar = under;
	Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
		configurable: true,
		value: function (this: HTMLElement): DOMRect {
			if (this.classList.contains("status-bar")) return rect(hidden ? { left: 0, top: 0, width: 0, height: 0 } : bar);
			if (this.classList.contains("dje-props")) return rect(PROPS);
			if (this.classList.contains("dje-viewbar")) return rect(VIEWBAR);
			return rect({ left: 0, top: 0, width: 0, height: 0 });
		},
	});
	const status = document.createElement("div");
	status.className = "status-bar";
	const root = document.createElement("div");
	document.body.append(root, status);
	const u = await deckToBytes({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] });
	const bytes = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
	const t = new EditorTab(root, { lang: "zh-TW", idPrefix: "t", isActive: () => true, readFile: () => Promise.resolve(bytes) });
	tabs.push(t);
	await t.open();
	return root;
}

const room = (root: HTMLElement): [string, string] => [root.style.getPropertyValue("--dje-under-bar-y"), root.style.getPropertyValue("--dje-under-bar-x")];

describe("room for Obsidian's status bar", () => {
	it("K14 the panel is told how much of its bottom lies under the bar", async () => {
		expect(room(await tab({ left: 1080, top: 773, width: 120, height: 27 }))).toEqual(["27px", "0px"]);
	});

	it("K30 a bar wide enough to reach the zoom controls is kept clear of too", async () => {
		expect(room(await tab({ left: 900, top: 773, width: 300, height: 27 }))).toEqual(["27px", "80px"]);
	});

	it("K14 a hidden bar, or one that does not reach the editor, takes no room", async () => {
		expect(room(await tab({ left: 1080, top: 773, width: 120, height: 27 }, true))).toEqual(["0px", "0px"]);
		expect(room(await tab({ left: 1300, top: 773, width: 120, height: 27 }))).toEqual(["0px", "0px"]);
	});
});
