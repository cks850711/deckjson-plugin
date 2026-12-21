import { describe, expect, it } from "vitest";
import { clampTransitionDur, setTransition, setTransitionDur, transitionChoice, TRANSITION_CHOICES } from "../../src/core/model/page-props";
import type { Page } from "../../src/core/model/types";

const page = (transition: Page["transition"] = null): Page => ({ id: "p", bg: "FFFFFF", notes: "", transition, elements: [] });

describe("K44 what the page panel writes for a page transition", () => {
	it("K44 the choices are none, morph, fade, push and wipe, in that order", () => {
		expect(TRANSITION_CHOICES).toEqual(["", "morph", "fade", "push", "wipe"]);
	});

	it("K44 morph is written with 600 ms; fade, push and wipe are written as the type alone", () => {
		const p = page();
		setTransition(p, "morph");
		expect(p.transition).toEqual({ type: "morph", dur: 600 });
		for (const t of ["fade", "push", "wipe"]) {
			setTransition(p, t);
			expect(p.transition).toEqual({ type: t });
			expect(Object.keys(p.transition ?? {})).toEqual(["type"]);
		}
	});

	it("K44 none writes null, and a transition is replaced whole: the morph duration does not follow", () => {
		const p = page({ type: "morph", dur: 1500 });
		setTransition(p, "fade");
		expect(p.transition).toEqual({ type: "fade" });
		setTransition(p, "morph");
		expect(p.transition).toEqual({ type: "morph", dur: 600 });
		setTransition(p, "");
		expect(p.transition).toBeNull();
	});

	it("K44 a type that is not one of the choices changes nothing", () => {
		const p = page({ type: "push" });
		setTransition(p, "spin");
		setTransition(p, "constructor");
		setTransition(p, "__proto__");
		expect(p.transition).toEqual({ type: "push" });
	});

	it("K44 the choice a page shows is its type, or none for no transition or a type that is not known", () => {
		expect(transitionChoice(page())).toBe("");
		expect(transitionChoice(page({ type: "wipe" }))).toBe("wipe");
		expect(transitionChoice(page({ type: "morph", dur: 900 }))).toBe("morph");
		expect(transitionChoice(page({ type: "spin" }))).toBe("");
		expect(transitionChoice(page({ type: "toString" }))).toBe("");
	});

	it("K44 the duration is rounded and kept between 100 and 10000; nothing that is a number falls back to 600", () => {
		expect(clampTransitionDur(1500)).toBe(1500);
		expect(clampTransitionDur(750.6)).toBe(751);
		expect(clampTransitionDur(750.4)).toBe(750);
		expect(clampTransitionDur(20)).toBe(100);
		expect(clampTransitionDur(-5)).toBe(100);
		expect(clampTransitionDur(50000)).toBe(10000);
		expect(clampTransitionDur(Infinity)).toBe(10000);
		expect(clampTransitionDur(0)).toBe(600);
		expect(clampTransitionDur(NaN)).toBe(600);
		expect(clampTransitionDur(100)).toBe(100);
		expect(clampTransitionDur(10000)).toBe(10000);
	});

	it("K44 a new duration is written on a morph page and keeps what else the transition has", () => {
		const p = page({ type: "morph", dur: 900, option: "byWord" });
		expect(setTransitionDur(p, 1200)).toBe(true);
		expect(p.transition).toEqual({ type: "morph", dur: 1200, option: "byWord" });
		setTransitionDur(p, 5);
		expect(p.transition?.dur).toBe(100);
	});

	it("K44 a duration is never written on a page that is not morph", () => {
		const none = page();
		const fade = page({ type: "fade" });
		expect(setTransitionDur(none, 1200)).toBe(false);
		expect(setTransitionDur(fade, 1200)).toBe(false);
		expect(none.transition).toBeNull();
		expect(fade.transition).toEqual({ type: "fade" });
	});
});
