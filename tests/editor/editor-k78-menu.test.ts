// @vitest-environment happy-dom
/* K78: the menu of the right mouse button on the slide: what it is opened for, what it offers and how it closes.
 * What its commands do is in editor-k78-menu-commands.test.ts. */
import { Window as HappyWindow } from "happy-dom";
import { describe, expect, it } from "vitest";
import { followWindow, type EditorInstance } from "../../src/editor/index";
import { cleanUp, clipEvent, ids, open } from "./clipboard-helpers";
import { cropping, open as openPictures } from "./crop-helpers";
import { dbl } from "./format-helpers";
import { boxOf, choose, commands, fakeClipboard, menu, need, press, rightClick, tick } from "./menu-helpers";

cleanUp();

const sel = (ed: EditorInstance): string[] => ed.debugState().selection;
const slide = (root: Element) => need(root, "slide");
const ALL = ["copy", "paste", "delete", "front", "back"];
const focused = () => (document.activeElement as HTMLElement | null)?.dataset.role;

describe("K78 what the menu is for", () => {
	it("K78 on an element that is not selected it selects it first and offers copy, paste, delete, front and back", async () => {
		fakeClipboard();
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const e = rightClick(boxOf(root, "s1"));
		expect(e.defaultPrevented).toBe(true);
		expect(sel(ed)).toEqual(["s1"]);
		expect(menu(root)?.getAttribute("role")).toBe("menu");
		expect(commands(root)).toEqual(ALL);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K78 on one of several selected elements all of them stay selected, on another one only that is", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1", "s2"]);
		rightClick(boxOf(root, "s2"));
		expect(sel(ed)).toEqual(["s1", "s2"]);
		rightClick(boxOf(root, "t1"));
		expect(sel(ed)).toEqual(["t1"]);
		expect(root.querySelectorAll('[role="menu"]')).toHaveLength(1);
	});

	it("K78 on a member of a group the whole group is selected, and a larger selection that holds it stays", async () => {
		const { ed, root } = await open();
		rightClick(boxOf(root, "gm1"));
		expect(sel(ed)).toEqual(["gm1", "gm2"]);
		ed.setSelection(["s1", "gm1", "gm2"]);
		rightClick(boxOf(root, "gm2"));
		expect(sel(ed)).toEqual(["s1", "gm1", "gm2"]);
	});

	it("K78 a locked element is not taken, as with the left button: the menu is the one of a blank spot", async () => {
		fakeClipboard();
		const { ed, root } = await open();
		(ed.elements().find((x) => x.id === "s1") as { locked?: boolean }).locked = true;
		rightClick(boxOf(root, "s1"));
		expect(sel(ed)).toEqual([]);
		expect(commands(root)).toEqual(["paste"]);
	});

	it("K78 on a blank spot of the slide, and on the gray around it, the selection is cleared and only paste is offered", async () => {
		fakeClipboard();
		const { ed, root } = await open();
		for (const spot of [slide(root), need(root, "stage-scroll")]) {
			ed.setSelection(["s1"]);
			expect(rightClick(spot, [-5, -5]).defaultPrevented).toBe(true);
			expect(sel(ed)).toEqual([]);
			expect(commands(root)).toEqual(["paste"]);
		}
	});

	it("K78 on a handle of the selection box the menu is for what is selected", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1", "s2"]);
		rightClick(need(root, "handle"));
		expect(sel(ed)).toEqual(["s1", "s2"]);
		expect(commands(root)).toContain("delete");
	});

	it("K78 the press of the right button starts no drag and toggles nothing", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		rightClick(boxOf(root, "s1"));
		slide(root).dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 400, clientY: 400, pointerId: 1 }));
		await tick();
		expect(ed.elements().find((x) => x.id === "s1")).toMatchObject({ x: 560, y: 90 });
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K78 Ctrl and the left button is the right button on a Mac, and still toggles elsewhere", async () => {
		const { ed, root } = await open();
		const ctrl = () => boxOf(root, "s2").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: true, clientX: 5, clientY: 5, pointerId: 1 }));
		ed.setSelection(["s1", "s2"]);
		Object.defineProperty(window.navigator, "userAgent", { value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", configurable: true });
		try {
			ctrl();
			expect(sel(ed)).toEqual(["s1", "s2"]);
			boxOf(root, "s2").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ctrlKey: true }));
			expect(sel(ed)).toEqual(["s1", "s2"]);
			expect(need(root, "menu-copy").textContent).toContain("⌘C");
		} finally {
			delete (window.navigator as unknown as { userAgent?: string }).userAgent;
		}
		ctrl();
		expect(sel(ed)).toEqual(["s1"]);
	});
});

describe("K78 text and pictures being worked on", () => {
	it("K78 on the text being edited the browser's own menu is left alone and the editing goes on", async () => {
		const { ed, root } = await open();
		await dbl(root, "t1");
		const block = boxOf(root, "t1").querySelector("[contenteditable]") as HTMLElement;
		expect(rightClick(block).defaultPrevented).toBe(false);
		expect(menu(root)).toBeNull();
		expect(ed.debugState().editing).toBe("t1");
	});

	it("K78 beside the text being edited the text is kept and the menu opens for what is there", async () => {
		const { ed, root } = await open();
		await dbl(root, "t1");
		expect(rightClick(boxOf(root, "s1")).defaultPrevented).toBe(true);
		expect(ed.debugState().editing).toBeNull();
		expect(sel(ed)).toEqual(["s1"]);
		await tick();
		await tick();
		expect(menu(root)).not.toBeNull();
	});

	it("K78 on a picture being cropped the cropping goes on, and Escape closes the menu before it ends the crop", async () => {
		const { ed, root } = await openPictures();
		for (let i = 0; i < 2; i++) for (const type of ["pointerdown", "pointerup"]) boxOf(root, "a").dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 150, pointerId: 1 }));
		await tick();
		expect(cropping(ed)).toBe("a");
		rightClick(boxOf(root, "a"));
		press(ed, "Escape");
		expect(menu(root)).toBeNull();
		expect(cropping(ed)).toBe("a");
		rightClick(boxOf(root, "b"));
		expect(cropping(ed)).toBeNull();
		ed.destroy();
	});
});

describe("K78 closing it", () => {
	it("K78 Escape closes only the menu, keeps the selection and goes no further; the next one clears the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1", "s2"]);
		rightClick(boxOf(root, "s1"));
		const { e, used } = press(ed, "Escape");
		expect([used, e.defaultPrevented]).toEqual([true, true]);
		expect(menu(root)).toBeNull();
		expect(sel(ed)).toEqual(["s1", "s2"]);
		expect(document.activeElement).toBe(root);
		press(ed, "Escape");
		expect(sel(ed)).toEqual([]);
	});

	it("K78 an Escape that arrives through the page is not seen outside the menu", async () => {
		const { ed, root } = await open();
		rightClick(boxOf(root, "s1"));
		let outside = 0;
		const seen = (e: Event) => {
			outside++;
			ed.handleKey(e as KeyboardEvent);
		};
		document.addEventListener("keydown", seen);
		menu(root)?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
		document.removeEventListener("keydown", seen);
		expect(outside).toBe(0);
		expect(menu(root)).toBeNull();
		expect(sel(ed)).toEqual(["s1"]);
	});

	it("K78 a press elsewhere, scrolling, the wheel, another page and losing the focus each close it", async () => {
		const { ed, root } = await open();
		const ways: Record<string, () => void> = {
			toolbar: () => void need(root, "toolbar").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 })),
			scroll: () => void need(root, "stage-scroll").dispatchEvent(new Event("scroll")),
			wheel: () => void slide(root).dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 10 })),
			focus: () => void menu(root)?.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null })),
			page: () => ed.openPage("p2"),
		};
		for (const [name, act] of Object.entries(ways)) {
			rightClick(boxOf(root, "s1"));
			expect(menu(root), name).not.toBeNull();
			act();
			await tick();
			expect(menu(root), name).toBeNull();
		}
	});

	it("K78 it closes when the selection it was opened for changes, and with the tab, leaving nothing behind", async () => {
		const { ed, root } = await open();
		rightClick(boxOf(root, "s1"));
		ed.setSelection(["t1"]);
		expect(menu(root)).toBeNull();
		rightClick(boxOf(root, "s1"));
		ed.destroy();
		expect(document.querySelector('[role="menu"]')).toBeNull();
		expect(rightClick(root).defaultPrevented).toBe(false);
	});

	it("K78 a tab moved to a window of its own closes the menu, and opens the next one in that window", async () => {
		const { ed, root } = await open();
		rightClick(boxOf(root, "s1"));
		const pop = new HappyWindow() as unknown as Window & typeof globalThis;
		pop.document.body.appendChild(pop.document.adoptNode(root));
		followWindow(ed);
		expect(menu(root)).toBeNull();
		rightClick(boxOf(root, "s1"));
		expect(menu(root)?.ownerDocument).toBe(pop.document);
		expect(pop.document.activeElement).toBe(menu(root));
		press(ed, "Escape");
		expect(menu(root)).toBeNull();
		expect(sel(ed)).toEqual(["s1"]);
	});

	it("K78 two tabs: a menu in one leaves the other alone", async () => {
		const a = await open();
		const b = await open();
		b.ed.setSelection(["t1"]);
		rightClick(boxOf(a.root, "s1"));
		expect(menu(b.root)).toBeNull();
		expect(sel(b.ed)).toEqual(["t1"]);
		press(b.ed, "Escape");
		expect(menu(a.root)).not.toBeNull();
		expect(sel(b.ed)).toEqual([]);
	});
});

describe("K78 the keyboard", () => {
	it("K78 the arrows, Home and End go through the commands, past the grey ones and around the ends", async () => {
		fakeClipboard(null);
		const { ed, root } = await open();
		rightClick(boxOf(root, "gm2")); // the group is on top already, and there is no clipboard
		expect(commands(root)).toEqual(["-copy", "-paste", "delete", "-front", "back"]);
		expect(focused()).toBe("context-menu");
		const walk = ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp", "Home", "End"].map((k) => {
			expect(press(ed, k).used).toBe(true);
			return focused();
		});
		expect(walk).toEqual(["menu-delete", "menu-back", "menu-delete", "menu-back", "menu-delete", "menu-back"]);
		expect(ed.history.canUndo()).toBe(false); // the arrows did not move the elements
	});

	it("K78 Enter and the space bar run the command that is marked; with none marked Enter does nothing", async () => {
		const { ed, root } = await open();
		for (const key of ["Enter", " "]) {
			rightClick(boxOf(root, "s1"));
			expect(press(ed, "Enter").used).toBe(true);
			expect(menu(root)).not.toBeNull();
			press(ed, "ArrowUp");
			expect(focused()).toBe("menu-back");
			press(ed, key);
			expect(menu(root)).toBeNull();
			expect(ids(ed)[0]).toBe("s1");
			ed.undo();
			await tick();
		}
	});

	it("K78 a key that comes both from the shell and through the page moves one step, not two", async () => {
		fakeClipboard();
		const { ed, root } = await open();
		rightClick(boxOf(root, "s1"));
		const e = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
		ed.handleKey(e);
		document.activeElement?.dispatchEvent(e);
		expect(focused()).toBe("menu-copy");
	});

	it("K78 Mod+C with the menu open still copies: the browser sends the copy from inside the menu", async () => {
		const { root } = await open();
		rightClick(boxOf(root, "s1"));
		const e = clipEvent("copy");
		menu(root)?.dispatchEvent(e);
		expect(e.clipboardData.getData("text/plain")).toContain('"s1"');
	});
});

describe("K78 the menu follows the pointer", () => {
	it("K78 a command that is grey does nothing when it is clicked", async () => {
		fakeClipboard();
		const { ed, root } = await open();
		rightClick(boxOf(root, "gm2"));
		choose(root, "front");
		expect(menu(root)).not.toBeNull();
		expect(ed.history.canUndo()).toBe(false);
	});
});
