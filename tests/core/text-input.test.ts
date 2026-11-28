import { describe, expect, it } from "vitest";
import { noBreakChar, pastedText } from "../../src/core/model/text-input";

const data = (types: Record<string, string>) => ({ getData: (t: string) => types[t] ?? "" });
const key = (k: string, code: string, mods: Partial<{ shiftKey: boolean; metaKey: boolean; ctrlKey: boolean; altKey: boolean }>) => ({
	key: k,
	code,
	shiftKey: false,
	metaKey: false,
	ctrlKey: false,
	altKey: false,
	...mods,
});

describe("pasted text", () => {
	it("K13 takes only the plain text, never the HTML", () => {
		expect(pastedText(data({ "text/plain": "plain", "text/html": '<b style="color:red">rich</b>' }))).toBe("plain");
		expect(pastedText(data({ "text/html": "<b>rich</b>" }))).toBe("");
		expect(pastedText(null)).toBe("");
	});

	it("K13 turns Windows and old Mac line ends into \\n", () => {
		expect(pastedText(data({ "text/plain": " one\r\ntwo\rthree\nfour" }))).toBe(" one\ntwo\nthree\nfour");
	});
});

describe("no-break characters", () => {
	it("K13 Cmd or Ctrl + Shift + Space gives a no-break space, + Minus a no-break hyphen", () => {
		for (const mod of [{ metaKey: true }, { ctrlKey: true }]) {
			expect(noBreakChar(key(" ", "Space", { ...mod, shiftKey: true }))).toBe(" ");
			expect(noBreakChar(key("_", "Minus", { ...mod, shiftKey: true }))).toBe("‑");
		}
	});

	it("K13 falls back to the key when the event has no code", () => {
		expect(noBreakChar(key(" ", "", { metaKey: true, shiftKey: true }))).toBe(" ");
		expect(noBreakChar(key("-", "", { metaKey: true, shiftKey: true }))).toBe("‑");
		expect(noBreakChar(key("_", "", { ctrlKey: true, shiftKey: true }))).toBe("‑");
	});

	it("K13 needs Shift and Cmd or Ctrl, and not Alt", () => {
		expect(noBreakChar(key(" ", "Space", { metaKey: true }))).toBeNull();
		expect(noBreakChar(key(" ", "Space", { shiftKey: true }))).toBeNull();
		expect(noBreakChar(key(" ", "Space", { metaKey: true, shiftKey: true, altKey: true }))).toBeNull();
		expect(noBreakChar(key("a", "KeyA", { metaKey: true, shiftKey: true }))).toBeNull();
	});
});
