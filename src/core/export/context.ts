/* State of one exportPptx() call, and the loosely typed view of the export library used here. The
 * library's own typings are stricter than the options it actually reads (several options below are
 * undocumented or typed narrower than accepted), so the export talks to it through these
 * interfaces. */
import type { ChartElement, Deck } from "../model/types";
import type { LineSeriesStyle } from "./chart-xml";
import type { ExportLabels } from "./labels";
import type { Opts, PText } from "./runs";

/** Something the export could not write as asked; the file is still written. */
export interface ExportProblem {
	/** `native-chart`: a chart marked native that no longer maps, exported as an image.
	 *  `unknown-element`: an element of an unknown type, left out. `video`: a local video exported as
	 *  its cover, to be replaced in PowerPoint. */
	readonly kind: "native-chart" | "unknown-element" | "video";
	/** 1-based page; 0 is the master. */
	readonly page: number;
	readonly elementId: string;
	/** A code (`native-chart`: the mapping's reason; `unknown-element`: the type) or the video name. */
	readonly detail: string;
}

export interface SlideSink {
	addText(text: PText[], options: Opts): unknown;
	addImage(options: Opts): unknown;
	addShape(shape: string, options: Opts): unknown;
	addTable(rows: { text: string | PText[]; options: Opts }[][], options: Opts): unknown;
	addChart(type: string, data: unknown[], options: Opts): unknown;
	addMedia(options: Opts): unknown;
	addNotes(notes: string): unknown;
	background: Opts;
	hidden: boolean;
}

export interface ExportContext {
	readonly deck: Deck;
	readonly labels: ExportLabels;
	readonly lang: string;
	readonly now: Date;
	/** data: URL -> the content-hash path handed to the library (see mediaPath). */
	readonly mediaPaths: Map<string, string>;
	/** Measured row heights of the tables on the page being written, by element id. */
	rows: ReadonlyMap<string, readonly number[]>;
	/** 1-based page being written, 0 for the master. */
	page: number;
	readonly problems: ExportProblem[];
	/** Per-series styles of the native line charts written so far, by `page:elementId` (page 0 is the master). */
	readonly lineSeries: Map<string, readonly LineSeriesStyle[]>;
	/** A chart drawn as a PNG data: URL. */
	readonly chartPng: (el: ChartElement) => Promise<string>;
	/** A placeholder cover for a video without one, as a PNG data: URL. */
	readonly cover: (w: number, h: number, label: string) => string;
}
