/* One element box. The box carries the position, size, rotation, opacity and shadow; the type
 * specific content goes inside. */
import { dashKind, pt2px } from "../model/constants";
import { isLineEl } from "../model/shapes";
import type { DeckElement } from "../model/types";
import { renderChartInto } from "./chart";
import { el, type RenderContext } from "./context";
import { imageInner, renderVideoInto } from "./media";
import { fillCss, gradCss, renderShapeInto, shadowCss } from "./shape";
import { renderTableInto } from "./table";
import { linkLabel, txtBlock } from "./text";

/* Rotation applies to the whole box (text turns with the shape, as in PowerPoint), and so does an
   image flip. A shape flip applies to its svg only (PowerPoint mirrors geometry, not text). Lines
   carry their direction in flipH/flipV and are never rotated. */
export function applyBoxTransform(box: HTMLElement, e: DeckElement): void {
	if (isLineEl(e)) {
		box.style.removeProperty("transform");
		return;
	}
	const t: string[] = [];
	if ("rot" in e && e.rot) t.push(`rotate(${e.rot}deg)`);
	if (e.type === "image") {
		if (e.flipH) t.push("scaleX(-1)");
		if (e.flipV) t.push("scaleY(-1)");
	}
	box.style.transform = t.join(" ");
}

function content(ctx: RenderContext, box: HTMLElement, e: DeckElement): void {
	switch (e.type) {
		case "text":
			if (e.grad) box.style.background = gradCss(e.grad);
			else box.style.background = fillCss(e.fill);
			if (e.lineColor !== null && e.lineColor !== undefined) box.style.border = `${Math.max(1, pt2px(e.linePt || 1))}px ${dashKind(e).css} #${e.lineColor}`;
			box.appendChild(txtBlock(ctx, e));
			break;
		case "table":
			renderTableInto(ctx, box, e);
			break;
		case "shape":
			renderShapeInto(ctx, box, e);
			break;
		case "image":
			box.appendChild(imageInner(ctx, e));
			break;
		case "chart":
			renderChartInto(ctx, box, e);
			break;
		case "video":
			renderVideoInto(ctx, box, e);
			break;
	}
}

/** Draws an element of a known type. `layer` is "el" for page elements and "mel" for master
 *  elements (drawn the same, but not selectable). */
export function renderEl(ctx: RenderContext, e: DeckElement, layer: "el" | "mel"): HTMLDivElement {
	ctx.elementId = e.id;
	const box = el(ctx, "div", layer);
	box.dataset.id = e.id;
	box.dataset.type = e.type;
	box.style.left = `${e.x}px`;
	box.style.top = `${e.y}px`;
	if (e.type !== "table") {
		box.style.width = `${e.w}px`;
		box.style.height = `${e.h}px`;
	}
	applyBoxTransform(box, e);
	box.style.opacity = e.opacity !== null && e.opacity !== undefined && e.opacity < 100 ? String(e.opacity / 100) : "";
	if (e.shadow) box.style.filter = shadowCss(e.shadow);
	if (e.locked) box.classList.add("locked");
	content(ctx, box, e);
	if (e.link) {
		box.title = (box.title ? `${box.title}\n` : "") + ctx.labels.hyperlink(linkLabel(ctx, e.link)) + (e.link.tooltip ? ctx.labels.tooltip(e.link.tooltip) : "");
		ctx.onLink?.(box, e.link);
	}
	return box;
}
