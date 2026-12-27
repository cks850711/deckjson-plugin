/* Shared by the K78 editor tests: opening the menu of the slide with the right mouse button, reading it,
 * and a stand-in for the system clipboard that the browser's asynchronous clipboard calls reach. */
import { afterEach } from "vitest";
import type { EditorInstance } from "../../src/editor/index";

export const tick = () => new Promise((r) => setTimeout(r, 0));
/** Reading the clipboard takes several turns of the event loop. */
export const settle = async () => {
	for (let i = 0; i < 6; i++) await tick();
};
export const part = (root: Element, r: string): HTMLElement | null => root.querySelector<HTMLElement>(`[data-role="${r}"]`);
export const need = (root: Element, r: string): HTMLElement => {
	const n = part(root, r);
	if (!n) throw new Error(`no ${r}`);
	return n;
};
export const boxOf = (root: Element, id: string): HTMLElement => {
	const box = Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id);
	if (!box) throw new Error(`no element ${id}`);
	return box;
};

/** What the browser sends for a press of the right button: the press, then the event that asks for a menu. */
export function rightClick(target: Element, [x, y]: [number, number] = [150, 100]): MouseEvent {
	const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 };
	target.dispatchEvent(new PointerEvent("pointerdown", { ...init, pointerId: 1 }));
	const e = new MouseEvent("contextmenu", init);
	target.dispatchEvent(e);
	target.dispatchEvent(new PointerEvent("pointerup", { ...init, pointerId: 1 }));
	return e;
}

export const menu = (root: Element): HTMLElement | null => part(root, "context-menu");
/** The menu's commands in order, a grey one with "-" in front. */
export const commands = (root: Element): string[] =>
	Array.from(root.querySelectorAll<HTMLElement>('[role="menuitem"]')).map((n) => (n.getAttribute("aria-disabled") === "true" ? "-" : "") + String(n.dataset.role).replace("menu-", ""));

export function choose(root: Element, name: string): void {
	need(root, `menu-${name}`).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

/** A key as the shell passes it to the active tab. */
export function press(ed: EditorInstance, key: string, init: KeyboardEventInit = {}): { e: KeyboardEvent; used: boolean } {
	const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
	return { e, used: ed.handleKey(e) };
}

export interface FakeClipboard {
	/** What it holds, by type. */
	data: Record<string, string>;
	/** Set to refuse the next calls, as a browser does without permission. */
	refuse: boolean;
}

/** Replaces navigator.clipboard for one test; `null` for a browser that has none. */
export function fakeClipboard(data: Record<string, string> | null = {}): FakeClipboard {
	const fake: FakeClipboard = { data: { ...data }, refuse: false };
	const guard = () => {
		if (fake.refuse) throw new Error("not allowed");
	};
	const api = {
		writeText: (text: string) => Promise.resolve().then(() => {
			guard();
			fake.data = { "text/plain": text };
		}),
		read: () => Promise.resolve().then(() => {
			guard();
			const types = Object.keys(fake.data);
			return types.length ? [{ types, getType: (t: string) => Promise.resolve(new Blob([fake.data[t] ?? ""], { type: t })) }] : [];
		}),
	};
	Object.defineProperty(window.navigator, "clipboard", { value: data === null ? undefined : api, configurable: true });
	return fake;
}

afterEach(() => {
	delete (window.navigator as unknown as { clipboard?: unknown }).clipboard;
});
