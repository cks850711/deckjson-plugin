// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, click, ev, open, openPanel, panel, role, rowIds, tick } from "./layers-helpers";

cleanUp();

/** happy-dom has no layout: the panel is 100 wide and 50 high, and sits where its style says. */
function fakeRect(node: HTMLElement): void {
	node.getBoundingClientRect = () => {
		const left = parseFloat(node.style.left) || 700;
		const top = parseFloat(node.style.top) || 90;
		return { left, top, right: left + 100, bottom: top + 50, width: 100, height: 50, x: left, y: top } as DOMRect;
	};
}
const start = (root: Element) => {
	const p = panel(root) as HTMLElement;
	fakeRect(p);
	return { p, head: role(root, "layers-head") as HTMLElement };
};
const move = (head: HTMLElement, x: number, y: number) => head.dispatchEvent(ev("pointermove", y, x));
const where = (p: HTMLElement) => ({ left: parseFloat(p.style.left), top: parseFloat(p.style.top) });

describe("K27 moving the panel", () => {
	it("K27 dragging the title bar moves the whole panel by the distance", async () => {
		const { root } = await open();
		await openPanel(root);
		const { p, head } = start(root);
		head.dispatchEvent(ev("pointerdown", 100, 720));
		move(head, 620, 300);
		head.dispatchEvent(ev("pointerup", 300, 620));
		expect(where(p)).toEqual({ left: 600, top: 290 });
	});

	it("K27 a second drag adds up", async () => {
		const { root } = await open();
		await openPanel(root);
		const { p, head } = start(root);
		for (const [dx, dy] of [[-100, 50], [-100, 50]] as const) {
			const at = where(p);
			const x0 = (Number.isFinite(at.left) ? at.left : 700) + 20;
			const y0 = (Number.isFinite(at.top) ? at.top : 90) + 10;
			head.dispatchEvent(ev("pointerdown", y0, x0));
			move(head, x0 + dx, y0 + dy);
			head.dispatchEvent(ev("pointerup", y0 + dy, x0 + dx));
		}
		expect(where(p)).toEqual({ left: 500, top: 190 });
	});

	it("K27 dragging far stops at the window's edges, each side on its own", async () => {
		const { root } = await open();
		await openPanel(root);
		const { p, head } = start(root);
		head.dispatchEvent(ev("pointerdown", 100, 720));
		move(head, -3000, 3000);
		expect(where(p)).toEqual({ left: 0, top: window.innerHeight - 50 });
		move(head, 9000, -9000);
		expect(where(p)).toEqual({ left: window.innerWidth - 100, top: 0 });
	});

	it("K27 the close button is not a handle", async () => {
		const { root } = await open();
		await openPanel(root);
		const { p, head } = start(root);
		const close = role(root, "layers-close") as HTMLElement;
		close.dispatchEvent(ev("pointerdown", 100, 720));
		move(head, 300, 300);
		expect(p.style.left).toBe("");
	});

	it("K27 the panel keeps its place when it is closed and opened again", async () => {
		const { root } = await open();
		await openPanel(root);
		const { p, head } = start(root);
		head.dispatchEvent(ev("pointerdown", 100, 720));
		move(head, 120, 160);
		head.dispatchEvent(ev("pointerup", 160, 120));
		const at = where(p);
		click(role(root, "layers-close"));
		await openPanel(root);
		expect(where(p)).toEqual(at);
	});

	it("K27 after the panel was moved a row still works, and moving changes neither the selection nor the order", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		const { head } = start(root);
		ed.setSelection(["a"]);
		head.dispatchEvent(ev("pointerdown", 100, 720));
		move(head, 120, 160);
		head.dispatchEvent(ev("pointerup", 160, 120));
		expect(ed.selIds).toEqual(["a"]);
		expect(ed.history.canUndo()).toBe(false);
		click(root.querySelector<HTMLElement>('[data-role="layer-row"][data-id="b"]'));
		await tick();
		expect(ed.selIds).toEqual(["b"]);
		expect(rowIds(root)).toHaveLength(10);
	});

	it("K27 a window that got smaller pulls the panel back in when it is opened again", async () => {
		const { root } = await open();
		await openPanel(root);
		const { p, head } = start(root);
		head.dispatchEvent(ev("pointerdown", 100, 720));
		move(head, 900, 500);
		head.dispatchEvent(ev("pointerup", 500, 900));
		click(role(root, "layers-close"));
		const old = window.innerWidth;
		Object.defineProperty(window, "innerWidth", { value: 400, configurable: true, writable: true });
		await openPanel(root);
		expect(where(p).left).toBe(300);
		Object.defineProperty(window, "innerWidth", { value: old, configurable: true, writable: true });
	});
});
