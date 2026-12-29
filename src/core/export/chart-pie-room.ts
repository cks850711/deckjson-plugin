/* The circle of a native pie with labels outside its slices (X19). It has the size and place of the canvas where its
 * labels fit into what title and legend leave free; where they do not, it moves, and gets smaller. The canvas cuts
 * long labels off instead, which a native chart cannot do. */
import { fontPoints, TEXT_PT } from "../model/option-number";
import type { Rec } from "../model/util";
import { lengthOf, pieLabelTexts, pieRadii, sliceLabel, slicePlace, sliceValues } from "./chart-pie";
import { LINE, px, widthOf, wrappedLines } from "./chart-text-room";

/** Edges in px. */
export interface Room {
	readonly l: number;
	readonly t: number;
	readonly r: number;
	readonly b: number;
}

export interface PieChart {
	readonly W: number;
	readonly H: number;
	readonly series: Rec;
	/** The names of the slices as they are written. */
	readonly names: readonly unknown[];
	/** Where the first slice starts, in degrees clockwise from the top. */
	readonly start: number;
}

interface OuterLabel {
	/** How far to the right of the center its slice points: -1 to 1. */
	readonly side: number;
	readonly w: number;
	/** Its width when it is wrapped. */
	readonly least: number;
	readonly h: number;
}

/* ECharts 5.5.1 draws a pie without a radius at 75%. */
const RADIUS = "75%";
/** Between a slice and the text of its label, and on the other side of the text. */
const PAD = 5;
/** PowerPoint wraps a label at a fifth of the chart's width. */
const WRAP = 0.2;
/** A circle that has to be smaller than this share of the one wanted gets wrapped labels. */
const ENOUGH = 0.6;
const LEAST = 0.05;

/** The box of the series, which the canvas takes for the whole chart where the option sets nothing. */
function seriesBox({ W, H, series: s }: Pick<PieChart, "W" | "H" | "series">): { l: number; t: number; w: number; h: number } {
	const [l, t] = [lengthOf(s.left, W) ?? 0, lengthOf(s.top, H) ?? 0];
	return { l, t, w: lengthOf(s.width, W) ?? W - l - (lengthOf(s.right, W) ?? 0), h: lengthOf(s.height, H) ?? H - t - (lengthOf(s.bottom, H) ?? 0) };
}

/** The circle on the canvas. */
function canvasCircle(pie: PieChart): { x: number; y: number; r: number } {
	const s = pie.series;
	const { l, t, w, h } = seriesBox(pie);
	const [cx, cy] = Array.isArray(s.center) ? (s.center as unknown[]) : [s.center, s.center];
	const half = Math.min(w, h) / 2;
	const radius = Array.isArray(s.radius) ? (s.radius as unknown[])[1] : s.radius;
	const r = pieRadii(s, half)[1] || (lengthOf(radius, half) ?? lengthOf(RADIUS, half) ?? half);
	return { x: l + (lengthOf(cx, w) ?? w / 2), y: t + (lengthOf(cy, h) ?? h / 2), r };
}

/* The format allows 1 to 90 (ISO/IEC 29500-4, ST_HoleSizeUByte), the first edition of ECMA-376 only 10 to 90. */
const [HOLE_LEAST, HOLE_MOST] = [10, 90];
/** What the export library writes when it is given none. */
const HOLE = 50;

/** The hole of a ring in percent of its outer diameter, as c:holeSize has it. The size of the chart counts only when one
 *  radius is a percentage and the other is not; without it such a ring gets a hole of half its size. */
export function holeSize(series: Rec, size: { readonly w: number; readonly h: number } | undefined): number {
	const share = (half: number): number => {
		const [inner, outer] = pieRadii(series, half);
		return Math.round((inner / outer) * 100);
	};
	const box = size && seriesBox({ W: size.w, H: size.h, series });
	const hole = box ? share(Math.min(box.w, box.h) / 2) : share(1) === share(1000) ? share(1) : HOLE;
	return isFinite(hole) ? Math.max(HOLE_LEAST, Math.min(HOLE_MOST, hole)) : HOLE;
}

function outerLabels({ W, series: s, names, start }: PieChart): OuterLabel[] {
	const data: unknown[] = Array.isArray(s.data) ? (s.data as unknown[]) : [];
	const values = sliceValues(s);
	const sum = values.reduce((a, b) => a + b, 0) || 1;
	const out: OuterLabel[] = [];
	let before = 0;
	pieLabelTexts(s, names).forEach((said, i) => {
		const value = values[i] ?? 0;
		const angle = ((before + value / 2) / sum) * 2 * Math.PI + (start * Math.PI) / 180;
		before += value;
		if (!said || slicePlace(s, data[i]) !== "outEnd") return;
		const size = px(fontPoints(sliceLabel(s, data[i]).fontSize) ?? TEXT_PT);
		const w = widthOf(said, size);
		const most = Math.max(size, W * WRAP);
		out.push({ side: Math.sin(angle), w: w + 2 * PAD, least: Math.min(w, most) + 2 * PAD, h: wrappedLines(said, size, most) * size * LINE + PAD });
	});
	return out;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(Math.max(lo, hi), v));

/** The square around the circle, or null for a pie without labels outside its slices. */
export function pieRoom(pie: PieChart, free: Room): { x: number; y: number; w: number; h: number } | null {
	const labels = outerLabels(pie);
	if (!labels.length) return null;
	const want = canvasCircle(pie);
	const [fw, fh] = [free.r - free.l, free.b - free.t];
	const least = Math.max(1, Math.min(fw, fh) * LEAST);
	const most = clamp(want.r, least, Math.min(fw, fh) / 2);
	// The slices may change in PowerPoint, so above and below there is room for the highest label wherever it is
	const high = Math.max(...labels.map((l) => l.h));
	/** What a circle needs to one side of its center. A label over or under it may reach half to the other side. */
	const across = (r: number, dir: 1 | -1, width: "w" | "least"): number =>
		Math.max(r, ...labels.map((l) => r * l.side * dir + (l.side * dir >= 0 ? l[width] : l[width] / 2)));
	const fits = (r: number, width: "w" | "least"): boolean => 2 * (r + high) <= fh && across(r, 1, width) + across(r, -1, width) <= fw;
	const square = (r: number, left: number, right: number, up: number): { x: number; y: number; w: number; h: number } => ({
		x: clamp(want.x, free.l + left, free.r - right) - r,
		y: clamp(want.y, free.t + up, free.b - up) - r,
		w: 2 * r,
		h: 2 * r,
	});
	for (const [width, from] of [["w", ENOUGH], ["least", 0]] as const) {
		for (let r = most; r >= Math.max(least, most * from); r -= Math.max(0.5, most / 100)) {
			if (fits(r, width)) return square(r, across(r, -1, width), across(r, 1, width), r + high);
		}
	}
	// No room for the labels at any size: a small circle in the middle of what there is
	const r = Math.max(least, most / 4);
	return square(r, fw / 2, fw / 2, fh / 2);
}
