/* One help picture (K41): the slide elements of the picture drawn by the slide renderer itself (the one
 * the canvas uses, not the page list's thumbnails), cropped to the picture's view and scaled to FIG_W,
 * or to the width of its column when that is narrower (K80). The elements carry no ids the editor could
 * find. */
import { renderPage } from "../../core/render";
import { h } from "../dom";
import type { EditorInstance } from "../instance";
import type { HelpFig } from "./types";

const FIG_W = 420;
const STAGE = { w: 1280, h: 720 };

/** The part of the slide each picture's box shows: left, top, width. */
const views = new WeakMap<Element, readonly [number, number, number]>();

/** Scales the drawing to the width its box has now; a box that is not laid out keeps what it had. */
export function fitFigure(box: Element): void {
	const view = views.get(box);
	const host = box.firstElementChild as HTMLElement | null;
	if (!view || !host || box.clientWidth <= 0) return;
	const [vx, vy, vw] = view;
	const k = box.clientWidth / vw;
	host.style.transform = `translate(${String(-vx * k)}px, ${String(-vy * k)}px) scale(${String(k)})`;
}

export function helpFigure(ed: EditorInstance, id: string, spec: HelpFig): HTMLElement {
	const doc = ed.doc;
	const [vx, vy, vw, vh] = spec.view ?? [0, 0, STAGE.w, STAGE.h];
	const k = FIG_W / vw;
	const host = h(doc, "div", { cls: "dje-help-stage" });
	host.style.width = `${String(STAGE.w)}px`;
	host.style.height = `${String(STAGE.h)}px`;
	host.style.transform = `translate(${String(-vx * k)}px, ${String(-vy * k)}px) scale(${String(k)})`;
	const box = h(doc, "div", { cls: "dje-help-fig" }, [host]);
	box.style.width = `${String(FIG_W)}px`;
	box.style.aspectRatio = `${String(vw)} / ${String(vh)}`;
	views.set(box, [vx, vy, vw]);
	const deck = { format: "deckjson", version: 1, stage: STAGE, pages: [{ id: "help", bg: spec.bg ?? "FFFFFF", elements: spec.els }] };
	const drawn = renderPage(deck, 0, host, { idPrefix: `${ed.idPrefix}-help-${id}`, lang: ed.envLang, defaults: ed.defaults });
	/* Built before renderPage()'s first await: the picture's elements must not answer to the ids of real ones. */
	for (const n of Array.from(host.querySelectorAll("[data-id]"))) n.removeAttribute("data-id");
	void drawn.catch(() => undefined);
	const wrap = h(doc, "div", { cls: "dje-help-figwrap", role: "help-fig", attrs: { "data-fig": id } }, [box]);
	if (spec.cap) wrap.appendChild(h(doc, "div", { cls: "dje-help-cap", role: "help-cap", text: spec.cap }));
	return wrap;
}
