/* State of one exportPptx() call, and the loosely typed view of the export library used here. The
 * library's own typings are stricter than the options it actually reads (several options below are
 * undocumented or typed narrower than accepted), so the export talks to it through these
 * interfaces. */
import type { ChartElement, Deck } from "../model/types";
import type { ChartExtras } from "./chart-axes";
import type { LineSeriesStyle } from "./chart-xml";
import type { ExportLabels } from "./labels";
import type { Opts, PText } from "./runs";

/** Something the export could not write as asked; the file is still written. */
export interface ExportProblem {
	/** `native-chart`: a chart marked native that could not be written as one, exported as an image.
	 *  `chart`: a chart that could not be drawn at all, exported as a grey placeholder picture in its
	 *  frame. `unknown-element`: an element of an unknown type, left out. `video`: a local video
	 *  exported as its cover, to be replaced in PowerPoint. `math`: an equation that could not be
	 *  converted, left as its TeX source text (one per equation paragraph). */
	readonly kind: "native-chart" | "chart" | "unknown-element" | "video" | "math";
	/** 1-based page; 0 is the master. */
	readonly page: number;
	readonly elementId: string;
	/** `native-chart`: the mapping's reason code, or `error` (the mapping or the library threw for this
	 *  chart) or `writeFailed` (the file could not be written with native charts, so all of them were
	 *  exported as images). `chart`: what the drawing library said. `unknown-element`: the type.
	 *  `video`: the video name. `math`: what the renderer or the converter said. */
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
	/** What else is written into the parts of the native charts, by the same key. */
	readonly chartExtras: Map<string, ChartExtras>;
	/** Set on the second try after the file could not be written: native charts are exported as images. */
	readonly noNative: boolean;
	/** Count of native charts handed to the library, shared by both tries (a failed write is retried
	 *  only if there were any). */
	readonly native: { count: number };
	/** A chart drawn as a PNG data: URL. */
	readonly chartPng: (el: ChartElement) => Promise<string>;
	/** A placeholder cover for a video without one, as a PNG data: URL. */
	readonly cover: (w: number, h: number, label: string) => string;
}
