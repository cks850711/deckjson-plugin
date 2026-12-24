// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { open, type Field } from "./typed-field-helpers";

/* K37: a value that the whole-deck settings refuse is typed with the focus in the box, and the box shows the value of
 * the deck again once it is entered. `change` comes while the box still has the focus: with Enter it keeps it, and
 * with Tab the focus moves on only afterwards. */
const CASES: [string, string, string, string][] = [
	["an empty font name", '[data-role="deck-font"][data-slot="ea"]', "Noto Serif TC", ""],
	["a bad language tag", '[data-role="deck-lang"]', "fr", "en_US"],
];

describe("K37 a refused value typed in the whole-deck settings", () => {
	for (const [name, box, good, bad] of CASES) {
		for (const how of ["Enter", "leaving"]) {
			it(`K37 ${name} goes back to the value of the deck (${how})`, async () => {
				const o = await open();
				o.find("deck-open").click();
				const field = () => o.root.querySelector(box) as Field;
				o.type(field(), good);
				await o.leave(field());
				expect(field().value).toBe(good);
				const steps = o.ed.history.top();
				const n = field();
				o.type(n, bad);
				if (how === "Enter") {
					n.dispatchEvent(new Event("change", { bubbles: true }));
					await o.settle();
				} else await o.leave(n);
				expect(field().value).toBe(good);
				expect(o.ed.history.top()).toBe(steps);
			});
		}
	}
});
