/* What the chart window (C02) keeps: its nodes, which chart it is for, and what the visual page was last
 * drawn from. The window is built the first time it is opened, so the state is not a field of the
 * instance (instance.ts has no room) but lives in a WeakMap keyed by it. */
import type { Field } from "../core/model/chart-form";
import type { ChartTable } from "../core/model/chart-table";
import { isRec, type Rec } from "../core/model/util";
import type { ChartElement } from "../core/model/types";
import type { EditorInstance } from "./instance";

export type ChartTab = "vis" | "data" | "json";

/** A cell as it is seen: row 0 holds the names of the series, column 0 the categories. */
export interface CellAt {
	r: number;
	c: number;
}

/** The data page (C03, chart-data.ts). */
export interface DataPage {
	page: HTMLElement;
	/** The buttons and the table; hidden for a chart that has none, `why` and `toJson` are shown then. */
	sheet: HTMLElement;
	why: HTMLElement;
	/** What there is to say about the circles of a bubble chart or the ends of a radar chart; hidden when there is nothing. */
	note: HTMLElement;
	toJson: HTMLElement;
	/** The box that scrolls, and the parts of the table in it. */
	grid: HTMLElement;
	table: HTMLElement;
	cols: HTMLElement;
	head: HTMLElement;
	body: HTMLElement;
	tools: Record<"rowAdd" | "colAdd" | "rowDel" | "colDel" | "apart", HTMLButtonElement>;
	/** The rows and the cells that are in the page now, by number and by "row,column". */
	rows: Map<number, HTMLElement>;
	cells: Map<string, HTMLInputElement>;
	/** The chart's data as drawn last; null when it does not fit a table. */
	port: ChartTable | null;
	/** The scatter chart (by element id) whose series each have a column of X values, also while those are all the same:
	 *  the columns must not come and go with the numbers typed into them. */
	apart: string | null;
	/** Whether those X values differ now, so that one column cannot hold them. */
	ownX: boolean;
	/** The cell used last: rows and columns come and go beside it. */
	at: CellAt | null;
}

export interface ChartUi {
	modal: HTMLElement;
	tag: HTMLElement;
	tabs: Record<ChartTab, HTMLElement>;
	/** The visual page: the form is drawn into it. */
	vis: HTMLElement;
	data: DataPage;
	/** The option JSON page (chart-json.ts) with its text box and the line that lists the maps. */
	json: HTMLElement;
	area: HTMLTextAreaElement;
	maps: HTMLElement;
	apply: HTMLButtonElement;
	/** The chart the window is for, by page id and element id (not the object: undo replaces the deck). */
	target: { page: string; el: string } | null;
	tab: ChartTab;
	/** What the visual page or the data page, whichever is open, was drawn from; a different key means the page is out of date. */
	key: string;
	/** The key of the colour field whose palette is open under its row. */
	palette: string | null;
	/** The fields of the page as drawn, by key. */
	fields: Map<string, Field>;
}

export const chartUis = new WeakMap<EditorInstance, ChartUi>();

export const chartOpen = (ed: EditorInstance): boolean => {
	const ui = chartUis.get(ed);
	return !!ui && !ui.modal.hidden;
};

const isChartEl = (e: { type: unknown }): e is ChartElement => e.type === "chart";

/** The chart element the window is for now, or null when it is gone. */
export function chartTarget(ed: EditorInstance, ui: ChartUi): ChartElement | null {
	const t = ui.target;
	if (!t) return null;
	const el = ed.deck.pages.find((p) => p.id === t.page)?.elements.find((e) => e.id === t.el);
	return el && isChartEl(el) ? el : null;
}

/** The option of the chart as an object; a chart whose option is not one counts as an empty one. */
export const optionOf = (el: ChartElement): Rec => (isRec(el.option) ? el.option : {});

/** What the visual page depends on: the option and the native flag. */
export const formKey = (el: ChartElement): string => JSON.stringify([el.option, !!el.native]);
