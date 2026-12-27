/* A stand-in for Chrome's own editing of the block of a table cell, with its undo steps: happy-dom has none.
 * What it does was measured in Chrome (December 2026):
 * - Characters typed one after the other are one step, and so is a command that comes in between; the step ends
 *   when a script sets the selection.
 * - A line break is a "\n" in the text. At the end of the text it needs something behind it to show, and Chrome
 *   adds a second "\n" for that, which goes away with the next character typed there.
 * - A step is taken back only as long as its block is on the page; the change of the text sends an input event. */
import { afterEach, vi } from "vitest";
import { runsFromCell } from "../../src/core/render/cell-dom";
import { input, typeAtCaret } from "./cell-edit-helpers";

type Place = [path: number[], offset: number];
interface State {
	nodes: Node[];
	from: Place;
	to: Place;
}
interface Step {
	block: HTMLElement;
	state: State;
}

const placeOf = (block: HTMLElement, node: Node, offset: number): Place => {
	const path: number[] = [];
	for (let n = node; n !== block; n = n.parentNode as Node) path.unshift(Array.from((n.parentNode as Node).childNodes).indexOf(n as ChildNode));
	return [path, offset];
};
const nodeAt = (block: HTMLElement, path: number[]): Node => path.reduce<Node>((n, i) => n.childNodes[i] as Node, block);

export function cellBrowser() {
	const undos: Step[] = [];
	const redos: Step[] = [];
	let open = false;
	let own = false;
	const sel = document.getSelection() as Selection;
	const clear = sel.removeAllRanges.bind(sel);
	vi.spyOn(sel, "removeAllRanges").mockImplementation(() => {
		if (!own) open = false;
		clear();
	});
	const quietly = (fn: () => void): void => {
		own = true;
		fn();
		own = false;
	};
	const block = (): HTMLElement => {
		const n = document.activeElement as HTMLElement;
		if (!n.hasAttribute("contenteditable")) throw new Error("no cell is being edited");
		return n;
	};
	const state = (b: HTMLElement): State => {
		const r = sel.getRangeAt(0);
		return { nodes: Array.from(b.childNodes, (n) => n.cloneNode(true)), from: placeOf(b, r.startContainer, r.startOffset), to: placeOf(b, r.endContainer, r.endOffset) };
	};
	const show = (b: HTMLElement, s: State): void =>
		quietly(() => {
			b.replaceChildren(...s.nodes.map((n) => n.cloneNode(true)));
			sel.setBaseAndExtent(nodeAt(b, s.from[0]), s.from[1], nodeAt(b, s.to[0]), s.to[1]);
		});
	const go = (from: Step[], to: Step[], inputType: string): boolean => {
		open = false;
		const s = from.pop();
		if (!s?.block.isConnected) return false;
		to.push({ block: s.block, state: state(s.block) });
		show(s.block, s.state);
		input(s.block, { inputType });
		return true;
	};
	const insert = (text: string, inputType: string): void => {
		const b = block();
		if (!open) undos.push({ block: b, state: state(b) });
		open = true;
		redos.length = 0;
		quietly(() => {
			const t = typeAtCaret(text);
			const o = sel.getRangeAt(0).startOffset;
			const last = t.data.length === o || t.data.slice(o) === "\n";
			const behind = Array.from(b.querySelectorAll("br[data-mk]"));
			if (last && text !== "\n") {
				t.data = t.data.slice(0, o);
				for (const br of behind) br.remove();
			} else if (last && !behind.length && t.data.length === o) t.data += "\n";
			sel.setBaseAndExtent(t, o, t, o);
		});
		input(b, { inputType });
	};
	Object.defineProperty(document, "execCommand", {
		configurable: true,
		value: (command: string, _ui?: boolean, text = ""): boolean => {
			if (command === "undo") return go(undos, redos, "historyUndo");
			if (command === "redo") return go(redos, undos, "historyRedo");
			insert(command === "insertLineBreak" ? "\n" : text, command);
			return true;
		},
	});
	return {
		type: (s: string): void => {
			for (const ch of s) insert(ch, "insertText");
		},
		/** The text of the cell as it would be saved now. */
		text: (): string => runsFromCell(block(), []).map((r) => r.text).join(""),
	};
}

export function cleanUpBrowser(): void {
	afterEach(() => {
		vi.restoreAllMocks();
		Reflect.deleteProperty(document, "execCommand");
	});
}
