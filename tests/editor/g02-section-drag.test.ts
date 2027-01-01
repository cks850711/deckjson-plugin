// @vitest-environment happy-dom
/* G02: dragging the bar of a section in the slide sorter moves the whole section. Three pages in a row, 200 x 100 each
 * (see sorter-helpers.ts); with sections A on p2, B on p4 and C on p6:
 *
 *   100   p1
 *   220   A    240   p2 p3
 *   360   B    380   p4 p5
 *   500   C    520   p6 p7, which end at 620 */
import { Window } from "happy-dom";
import { describe, expect, it, vi } from "vitest";
import { followWindow } from "../../src/editor/index";
import { click, deck, H, items, json, key, layOut, open, order, pointer, role, STEP_X, TOP, W, wait, type Opened } from "./sorter-helpers";

const PAGES = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
const ctrl = { ctrlKey: true };
const ABC = { p2: "A", p4: "B", p6: "C" };
const line = (o: Opened) => role(o.root, "page-drop-line");
const label = (o: Opened) => role(o.root, "page-drag-count");
const bars = (o: Opened) => Array.from(o.root.querySelectorAll<HTMLElement>('[data-role="section-bar"]'));
const bar = (o: Opened, name: string) => bars(o).find((b) => b.textContent === `▸ ${name}`) as HTMLElement;
const having = (o: Opened, cls: string) => items(o.root).filter((n) => n.classList.contains(cls)).map((n) => n.dataset.pageId);
const sections = (o: Opened) => o.ed.deck.pages.map((p) => `${p.section ? `[${p.section}]` : ""}${p.id.slice(1)}`).join("");
const lineTop = (o: Opened) => Number.parseFloat(line(o).style.top) + TOP - o.list.scrollTop;

function withSections(names: Record<string, string>) {
	const d = deck();
	for (const p of d.pages as { id: string; section?: string }[]) {
		delete p.section;
		if (names[p.id]) p.section = names[p.id];
	}
	return d;
}
async function sorter(names: Record<string, string> = ABC, height?: number, lang: "zh" | "en" = "zh"): Promise<Opened> {
	const o = await open({ lang, deck: withSections(names) });
	click(o.button);
	layOut(o, height);
	return o;
}
function hold(o: Opened, b: HTMLElement, x: number, y: number, more: PointerEventInit = {}): void {
	const at = b.getBoundingClientRect();
	b.dispatchEvent(pointer("pointerdown", 50, at.top + 10, more));
	o.list.dispatchEvent(pointer("pointermove", x, y, more));
}
async function letGo(o: Opened, x: number, y: number): Promise<void> {
	o.list.dispatchEvent(pointer("pointerup", x, y));
	click(o.list);
	await wait(1);
}
function press(n: HTMLElement, more: MouseEventInit = {}): void {
	const at = n.getBoundingClientRect();
	n.dispatchEvent(pointer("pointerdown", at.left + 50, at.top + 10, more));
	n.dispatchEvent(pointer("pointerup", at.left + 50, at.top + 10, more));
	n.dispatchEvent(new MouseEvent("click", { bubbles: true, ...more }));
}

describe("G02 dragging a section in the slide sorter", () => {
	it("G02 the whole section goes over the bar of another one, with its name, and one undo takes it back", async () => {
		const o = await sorter();
		const was = json(o.ed);
		hold(o, bar(o, "C"), 300, 250);
		expect(having(o, "dje-dragging")).toEqual(["p6", "p7"]);
		expect(bars(o).filter((b) => b.classList.contains("dje-dragging"))).toEqual([bar(o, "C")]);
		expect(label(o).textContent).toBe("C・2 頁");
		/* Lying, as wide as a bar, in the space over the bar of A: a page is shown by a line that stands. */
		expect([line(o).style.left, line(o).style.width, line(o).style.height, lineTop(o)]).toEqual(["0px", `${String(3 * STEP_X)}px`, "4px", 208]);
		expect(order(o.ed)).toEqual(PAGES);
		await letGo(o, 300, 250);
		expect(sections(o)).toBe("1[C]67[A]23[B]45");
		expect(items(o.root).map((n) => n.dataset.pageId)).toEqual(order(o.ed));
		expect(bars(o).map((b) => b.textContent)).toEqual(["▸ C", "▸ A", "▸ B"]);
		expect([label(o), line(o)]).toEqual([null, null]);
		expect(o.root.querySelector(".dje-dragging, .dje-section-held")).toBeNull();
		key(o.ed, "z", ctrl);
		expect(json(o.ed)).toBe(was);
		expect(o.ed.history.canUndo()).toBe(false);
		key(o.ed, "z", { ...ctrl, shiftKey: true });
		expect(sections(o)).toBe("1[C]67[A]23[B]45");
	});

	it("G02 behind the last page; the pages before the first section stay in front", async () => {
		const o = await sorter();
		hold(o, bar(o, "A"), 20, 900);
		expect(lineTop(o)).toBe(628);
		await letGo(o, 20, 900);
		expect(sections(o)).toBe("1[B]45[C]67[A]23");
		hold(o, bar(o, "A"), 20, 101);
		await letGo(o, 20, 101);
		expect(sections(o)).toBe("1[A]23[B]45[C]67");
	});

	it("G02 a deck that begins with a section: to the very front, and the first one away from there", async () => {
		const o = await sorter({ p1: "A", p4: "B" });
		hold(o, bar(o, "B"), 20, 110);
		await letGo(o, 20, 110);
		expect(sections(o)).toBe("[B]4567[A]123");
		hold(o, bar(o, "B"), 20, 900);
		await letGo(o, 20, 900);
		expect(sections(o)).toBe("[A]123[B]4567");
	});

	it("G02 let go where it was, or the only section: no undo step", async () => {
		const o = await sorter();
		for (const y of [300, 375, 490]) {
			hold(o, bar(o, "B"), 300, y);
			expect(line(o).hidden).toBe(false);
			await letGo(o, 300, y);
			expect(order(o.ed)).toEqual(PAGES);
		}
		expect(o.ed.history.canUndo()).toBe(false);
		const one = await sorter({ p3: "Only" });
		for (const y of [110, 900]) {
			hold(one, bar(one, "Only"), 20, y);
			await letGo(one, 20, y);
		}
		expect(sections(one)).toBe("12[Only]34567");
		expect(one.ed.history.canUndo()).toBe(false);
	});

	it("G02 two sections of one name: the one whose bar is dragged, also after they changed places", async () => {
		/* Opening a deck tells them apart; a copy of the page a section starts on does not. */
		const o = await sorter({ p2: "S", p3: "T" });
		(o.ed.deck.pages[2] as { section?: string }).section = "S";
		o.ed.pagesState.sorter.draw();
		hold(o, bars(o)[1] as HTMLElement, 20, 210);
		expect(having(o, "dje-dragging")).toEqual(["p3", "p4", "p5", "p6", "p7"]);
		await letGo(o, 20, 210);
		expect(sections(o)).toBe("1[S]34567[S]2");
		hold(o, bars(o)[0] as HTMLElement, 20, 900);
		await letGo(o, 20, 900);
		expect(sections(o)).toBe("1[S]2[S]34567");
	});

	it("G02 a name is shown as it is written; English counts one slide in the singular", async () => {
		const o = await sorter({ p2: "<b>{0}</b>", p3: "B" }, undefined, "en");
		hold(o, bars(o)[0] as HTMLElement, 20, 900);
		expect(label(o).textContent).toBe("<b>{0}</b> · 1 slide");
		key(o.ed, "Escape");
		hold(o, bar(o, "B"), 20, 210);
		expect(label(o).textContent).toBe("B · 5 slides");
	});

	it("G02 pages picked elsewhere are let go of; the section itself stays picked", async () => {
		const o = await sorter();
		press(o.item("p1"));
		press(o.item("p3"), ctrl);
		hold(o, bar(o, "C"), 20, 250);
		expect([having(o, "dje-picked"), having(o, "dje-dragging")]).toEqual([[], ["p6", "p7"]]);
		key(o.ed, "Escape");
		press(bar(o, "C"));
		hold(o, bar(o, "C"), 20, 250);
		await letGo(o, 20, 250);
		expect(having(o, "dje-picked")).toEqual(["p6", "p7"]);
		expect(sections(o)).toBe("1[C]67[A]23[B]45");
	});

	it("G02 in the list a bar is no handle and picks nothing", async () => {
		const o = await open({ deck: withSections(ABC) });
		layOut(o);
		expect(bar(o, "C").title).toBe("章節「C」從第 6 頁開始（匯出為 PowerPoint 章節）");
		hold(o, bar(o, "C"), 50, 110);
		expect(line(o)).toBeNull();
		await letGo(o, 50, 110);
		press(bar(o, "C"));
		expect(having(o, "dje-picked")).toEqual([]);
		expect([order(o.ed), o.ed.pageId, o.ed.history.canUndo()]).toEqual([PAGES, "p1", false]);
	});

	it("G02 the bar says what it can do, in the sorter only, and takes no place in the order of the keyboard", async () => {
		for (const [lang, words] of [["zh", "拖曳可搬動整章"], ["en", "Drag to move the whole section"]] as const) {
			const o = await sorter(ABC, undefined, lang);
			expect(bar(o, "B").title).toContain(words);
			expect(bar(o, "B").tabIndex).toBe(-1);
			click(o.button);
			expect(bar(o, "B").title).not.toContain(words);
		}
	});

	it("G02 at random: no page, no name is lost, every page stays in its section, one undo brings back everything", async () => {
		const o = await sorter();
		let seed = 11;
		const n = (below: number): number => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) % below;
		const groups = () => sections(o).split(/(?=\[)/);
		let moved = 0;
		for (let round = 0; round < 80; round++) {
			for (const p of o.ed.deck.pages) {
				delete p.section;
				delete p.skip;
				if (n(7) < 3) p.section = `S${String(n(2))}`;
				if (n(7) < 2) p.skip = true;
			}
			if (round % 5 === 0) o.ed.deck.pages.slice(1).forEach((p) => delete p.section);
			o.ed.pagesState.sorter.draw();
			const all = bars(o);
			if (!all.length) continue;
			const was = json(o.ed);
			const before = groups();
			const y = 100 + n(900);
			const from = all[n(all.length)] as HTMLElement;
			hold(o, from, n(600), y);
			await letGo(o, 20, y);
			expect([...groups()].sort()).toEqual([...before].sort());
			if (!before[0]?.startsWith("[")) expect(groups()[0]).toBe(before[0]);
			if (json(o.ed) !== was) {
				moved++;
				key(o.ed, "z", ctrl);
			}
			expect(json(o.ed)).toBe(was);
			expect(o.ed.history.canUndo()).toBe(false);
		}
		expect(moved).toBeGreaterThan(20);
	}, 20000);
});

describe("G02 a click on the bar of a section", () => {
	it("G02 picks its pages, and no others; a click elsewhere lets go of them", async () => {
		const o = await sorter();
		press(bar(o, "B"));
		expect(having(o, "dje-picked")).toEqual(["p4", "p5"]);
		press(bar(o, "C"));
		expect(having(o, "dje-picked")).toEqual(["p6", "p7"]);
		expect(o.ed.pageId).toBe("p1");
		click(o.list.querySelector('[data-role="add-page"]') as Element);
		expect(having(o, "dje-picked")).toEqual([]);
		press(bar(o, "C"));
		press(o.item("p2"));
		expect([having(o, "dje-picked"), o.ed.pageId]).toEqual([[], "p2"]);
	});

	it("G02 with Cmd/Ctrl or Shift it adds them; Shift+click on a page then counts from the section's first one", async () => {
		const o = await sorter();
		press(bar(o, "A"));
		press(bar(o, "C"), ctrl);
		expect(having(o, "dje-picked")).toEqual(["p2", "p3", "p6", "p7"]);
		press(bar(o, "B"), { shiftKey: true });
		expect(having(o, "dje-picked")).toEqual(["p2", "p3", "p4", "p5", "p6", "p7"]);
		press(bar(o, "B"));
		press(o.item("p6"), { shiftKey: true });
		expect(having(o, "dje-picked")).toEqual(["p4", "p5", "p6"]);
		expect(o.ed.history.canUndo()).toBe(false);
	});

	it("G02 a hand that shakes is still a click, and a drag that was broken off is none", async () => {
		const o = await sorter();
		const b = bar(o, "B");
		b.dispatchEvent(pointer("pointerdown", 50, 370, ctrl));
		o.list.dispatchEvent(pointer("pointermove", 57, 377, ctrl));
		expect(line(o)).toBeNull();
		b.dispatchEvent(pointer("pointerup", 57, 377, ctrl));
		b.dispatchEvent(new MouseEvent("click", { bubbles: true, ...ctrl }));
		expect(having(o, "dje-picked")).toEqual(["p1", "p4", "p5"]);
		key(o.ed, "Escape");
		hold(o, b, 50, 250);
		key(o.ed, "Escape");
		b.dispatchEvent(pointer("pointerup", 50, 370));
		click(b);
		expect(having(o, "dje-picked")).toEqual([]);
	});
});

describe("G02 a drag of a section that is broken off", () => {
	const broken = (o: Opened) => {
		expect([line(o), label(o)]).toEqual([null, null]);
		expect(o.root.querySelector(".dje-dragging, .dje-section-held")).toBeNull();
		expect(order(o.ed)).toEqual(PAGES);
		expect(o.ed.history.canUndo()).toBe(false);
	};

	it("G02 by Escape, undo, a lost pointer, another window and closing", async () => {
		const o = await sorter();
		for (const end of [
			() => key(o.ed, "Escape"),
			() => key(o.ed, "z", ctrl),
			() => o.list.dispatchEvent(pointer("pointercancel", 20, 250)),
			() => o.list.dispatchEvent(pointer("lostpointercapture", 20, 250)),
			() => {
				const other = new Window().document as unknown as Document;
				other.body.appendChild(other.adoptNode(o.root));
				followWindow(o.ed);
			},
			() => click(o.button),
		]) {
			hold(o, bar(o, "C"), 20, 250);
			expect(line(o)).not.toBeNull();
			end();
			broken(o);
			await letGo(o, 20, 250);
			broken(o);
		}
	});

	it("G02 with no place between sections in sight there is no line, and it stays where it is", async () => {
		const o = await sorter();
		hold(o, bar(o, "C"), 20, 250);
		/* Of B only the pages are in sight. */
		Object.defineProperty(o.list, "getBoundingClientRect", { value: () => ({ left: 0, top: 385, right: 660, bottom: 475, width: 660, height: 90 }) });
		o.list.dispatchEvent(pointer("pointermove", 20, 430));
		expect(line(o).hidden).toBe(true);
		expect(label(o).classList.contains("dje-nowhere")).toBe(true);
		await letGo(o, 20, 430);
		broken(o);
	});

	it("G02 near the edge the sorter scrolls with it, and the line is where it lands", async () => {
		const o = await sorter(ABC, 180);
		o.list.scrollTop = 90;
		hold(o, bar(o, "A"), 300, 275);
		await vi.waitFor(() => expect(o.list.scrollTop).toBe(340), { timeout: 4000, interval: 10 });
		await wait(40);
		expect([line(o).hidden, lineTop(o)]).toEqual([false, TOP + 180 - 4]);
		await letGo(o, 300, 275);
		expect(sections(o)).toBe("1[B]45[C]67[A]23");
	});

	it("G02 another width during the drag: the line goes along", async () => {
		const live: (() => void)[] = [];
		const real = window.ResizeObserver;
		window.ResizeObserver = class {
			constructor(run: () => void) {
				live.push(run);
			}
			observe(): void {}
			disconnect(): void {}
		} as unknown as typeof ResizeObserver;
		try {
			const o = await sorter({ p2: "A", p7: "B" });
			live.length = 0;
			hold(o, bar(o, "B"), 300, 230);
			expect(lineTop(o)).toBe(208);
			/* One page in a row from now on. */
			vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
				const i = Array.from(o.list.children).indexOf(this);
				const [x, y, w, h] = this === o.list ? [0, TOP, 300, 1000] : i < 0 ? [0, 0, 0, 0] : [0, TOP + 120 * i, W, this.classList.contains("dje-section-bar") ? 20 : H];
				return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y } as DOMRect;
			});
			for (const run of live) run();
			expect([lineTop(o), line(o).style.width]).toEqual([208, `${String(W)}px`]);
			o.list.dispatchEvent(pointer("pointermove", 20, 1090));
			expect(lineTop(o)).toBe(928);
			key(o.ed, "Escape");
		} finally {
			window.ResizeObserver = real;
		}
	});
});
