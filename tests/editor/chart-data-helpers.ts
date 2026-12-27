/* Shared by the C03 editor tests: the data page of the chart window worked the way a person does. Typing sends
 * `input` and nothing else; leaving a cell sends `change` first, as Chrome does (happy-dom does not). */
import { mount, type EditorInstance } from "../../src/editor/index";
import { chartDeck, click, openChart, optionOf, role, settle, tick, type Harness, type Rec } from "./chart-helpers";

export { click, optionOf, role, settle, tick };
export type { Harness, Rec };

const base = { type: "chart", x: 100, y: 100, w: 400, h: 300 };
export const chart = (id: string, option: Rec): Rec => ({ ...base, id, option: { animation: false, ...option } });

/** An editor on the charts of the C02 tests, with `more` on the first page, and the notices it gave. */
export async function openDeck(more: Rec[] = [], lang = "zh"): Promise<Harness & { notices: string[] }> {
	const deck = chartDeck();
	deck.pages[0]!.elements.push(...(more as never[]));
	const root = document.createElement("div");
	document.body.appendChild(root);
	const notices: string[] = [];
	const ed: EditorInstance = await mount(root, { deck, lang, idPrefix: "t", zoom: 1, services: { notify: (m) => void notices.push(m) } });
	opened.push(ed);
	return { ed, root, notices } as unknown as Harness & { notices: string[] };
}
const opened: EditorInstance[] = [];
export function closeAll(): void {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
}

export const tab = async (h: Harness, name: "vis" | "data" | "json"): Promise<void> => {
	click(role(h.root, "chart-tab", ["data-tab", name]));
	await settle(h);
};

/** Opens the window for the chart and goes to its data. */
export async function openData(h: Harness, id: string): Promise<void> {
	await openChart(h, id);
	await tab(h, "data");
}

export const cells = (h: Harness): HTMLInputElement[] => Array.from(h.root.querySelectorAll<HTMLInputElement>('[data-role="chart-cell"]'));
export function cell(h: Harness, r: number, c: number): HTMLInputElement {
	const n = cells(h).find((x) => x.dataset.r === String(r) && x.dataset.c === String(c));
	if (!n) throw new Error(`no cell ${String(r)} ${String(c)}`);
	return n;
}
/** What the table shows, row by row. */
export function shown(h: Harness): string[][] {
	const out: string[][] = [];
	for (const n of cells(h)) (out[Number(n.dataset.r)] ??= [])[Number(n.dataset.c)] = n.value;
	return out;
}
export const at = (h: Harness): string => {
	const a = h.root.ownerDocument.activeElement as HTMLElement | null;
	return a?.dataset.role === "chart-cell" ? `${a.dataset.r ?? ""},${a.dataset.c ?? ""}` : (a?.dataset.role ?? "");
};

/** Types over what is in the cell, without leaving it. */
export function typeIn(h: Harness, r: number, c: number, text: string): HTMLInputElement {
	const n = cell(h, r, c);
	if (h.root.ownerDocument.activeElement !== n) n.focus();
	n.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true }));
	n.value = text;
	n.dispatchEvent(new InputEvent("input", { bubbles: true }));
	return n;
}
export async function put(h: Harness, r: number, c: number, text: string): Promise<void> {
	const n = typeIn(h, r, c, text);
	n.dispatchEvent(new Event("change", { bubbles: true }));
	n.blur();
	await settle(h);
	await tick();
}

/** A key pressed in the focused node: its own listeners first, then the shell, which hands it to the editor. */
export function press(h: Harness, key: string, more: KeyboardEventInit = {}): KeyboardEvent {
	const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more });
	h.root.ownerDocument.activeElement?.dispatchEvent(e);
	if (!e.defaultPrevented) h.ed.handleKey(e);
	return e;
}

export function paste(h: Harness, r: number, c: number, text: string, html?: string): ClipboardEvent {
	const n = cell(h, r, c);
	n.focus();
	const e = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
	Object.defineProperty(e, "clipboardData", { value: { getData: (t: string) => (t === "text/plain" ? text : t === "text/html" ? (html ?? "") : ""), items: [], files: [] } });
	n.dispatchEvent(e);
	return e;
}

export const series = (h: Harness, id: string): Rec[] => optionOf(h, id).series as Rec[];
/** How many undo steps there are; goes back to the oldest one. */
export function steps(h: Harness): number {
	let n = 0;
	for (; h.ed.history.canUndo(); n++) h.ed.undo();
	return n;
}
