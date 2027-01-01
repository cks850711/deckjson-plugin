/* The deck format after normalization. These types describe what normalizeDeck() guarantees;
 * unknown fields from the file are kept on the objects (saving writes them back) but are not
 * typed. Colors are bare 6-digit hex strings ("1A1A1A") everywhere except inside chart options,
 * which are ECharts options and use CSS colors. Coordinates are CSS pixels on the stage. */

export interface Link {
	url?: string;
	slide?: number;
}

export interface ElementLink extends Link {
	tooltip?: string;
}

export interface Glow {
	size: number;
	color: string;
	opacity: number;
}

export interface TextOutline {
	size: number;
	color: string;
}

/** Optional run styles. A key is present only when it has an effect. */
export interface RunOptions {
	underline?: true;
	strike?: true;
	highlight?: string;
	charSpacing?: number;
	fontFace?: string;
	link?: Link;
	glow?: Glow;
	outline?: TextOutline;
	sup?: true;
	sub?: true;
}

export interface Run extends RunOptions {
	text: string;
	bold?: boolean;
	italic?: boolean;
	color?: string;
	sizePt?: number;
}

/** A run with its base style resolved (what runStyle() returns). */
export interface RunStyle extends RunOptions {
	bold: boolean;
	italic: boolean;
	color: string;
	sizePt: number;
}

export interface Bullet {
	type: "bullet" | "number";
	level: number;
	startAt?: number;
	code?: string;
}

export interface Paragraph {
	runs: Run[];
	align?: string;
	bullet?: Bullet;
	spaceBefore?: number;
	spaceAfter?: number;
	/** The paragraph is an equation; its LaTeX source is the text of the single run. */
	math?: true;
}

export interface Shadow {
	blur: number;
	offset: number;
	angle: number;
	color: string;
	opacity: number;
}

export interface GradientStop {
	pos: number;
	color: string;
}

export interface Gradient {
	type: "linear" | "radial";
	angle: number;
	stops: GradientStop[];
}

export interface BorderLine {
	pt: number;
	color: string;
	dash?: true;
}

export interface Crop {
	l: number;
	t: number;
	r: number;
	b: number;
}

export type ArcCurve = { type: "arc"; wR: number; hR: number; stAng: number; swAng: number };
export type PathCurve =
	| { type: "cubic"; x1: number; y1: number; x2: number; y2: number }
	| { type: "quadratic"; x1: number; y1: number }
	| ArcCurve;

/** One entry of a custom geometry path. */
export type PathPoint = { close: true } | { x: number; y: number; curve?: PathCurve; moveTo?: boolean };

interface ElementBase {
	id: string;
	x: number;
	y: number;
	w: number;
	h: number;
	opacity?: number;
	groupId?: string;
	hidden?: true;
	locked?: true;
	lineSpacing?: number;
	shadow?: Shadow;
	link?: ElementLink;
	alt?: string;
	dash?: string;
	fill?: string | null;
	lineColor?: string | null;
	linePt?: number;
	role?: string;
}

interface TextBoxFields {
	paras?: Paragraph[];
	valign?: string;
	inset?: number;
	nowrap?: true;
	vert?: string;
	grad?: Gradient;
}

export interface TextElement extends ElementBase, TextBoxFields {
	type: "text";
	paras: Paragraph[];
}

export interface ShapeElement extends ElementBase, TextBoxFields {
	type: "shape";
	shape: string;
	rot: number;
	flipH?: boolean;
	flipV?: boolean;
	/** A line with an arrowhead at its start, which its kind alone cannot say. */
	arrowBegin?: true;
	/** Adjust values in OOXML units (100000 = 100%); null keeps the preset default. */
	adjs?: (number | null)[];
	points?: PathPoint[];
	pathW?: number;
	pathH?: number;
}

export interface ImageElement extends ElementBase {
	type: "image";
	dataUrl: string;
	rot: number;
	natW?: number;
	natH?: number;
	fit?: "cover";
	round?: true;
	crop?: Crop;
	flipH?: boolean;
	flipV?: boolean;
}

export interface TableCell {
	text: string;
	runs?: Run[];
	bold: boolean;
	italic: boolean;
	color: string;
	sizePt: number;
	fill: string | null;
	align: string;
	valign: string;
	colspan: number;
	rowspan: number;
	covered: boolean;
	lineSpacing?: number;
	/** Per side: a line, null for "no line", missing for "use the table's border". */
	border?: { t?: BorderLine | null; r?: BorderLine | null; b?: BorderLine | null; l?: BorderLine | null };
}

export interface TableElement extends ElementBase {
	type: "table";
	colW: number[];
	rowH: number[];
	cells: TableCell[][];
	border: BorderLine | null;
}

export interface ChartElement extends ElementBase {
	type: "chart";
	/** ECharts option. When it is an object, `series` is always an array. */
	option: unknown;
	native?: true;
}

export interface VideoSource {
	name: string;
	durationSec: number;
	natW: number;
	natH: number;
}

export interface VideoElement extends ElementBase {
	type: "video";
	mode: "online" | "local";
	embed?: string;
	src?: VideoSource;
	/** The name its content has in the container and in the store of videos (media-name.ts). None: it was never kept. */
	media?: string;
	cover?: string;
}

export type DeckElement = TextElement | ShapeElement | ImageElement | TableElement | ChartElement | VideoElement;

/** An element whose type this version does not know. Only its id was normalized; everything else
 *  is kept exactly as read so that saving does not lose it. Not drawn, not exported. */
export interface ForeignElement {
	id: string;
	type: unknown;
	[key: string]: unknown;
}

export type PageElement = DeckElement | ForeignElement;

export interface Transition {
	type: string;
	dur?: number;
	option?: unknown;
}

export interface Page {
	id: string;
	name?: string;
	bg: string;
	bgImage?: string;
	notes: string;
	section?: string;
	skip?: true;
	noMaster?: true;
	transition: Transition | null;
	elements: PageElement[];
}

export interface Master {
	on: boolean;
	flatten: boolean;
	elements: PageElement[];
}

export interface StageSize {
	w: number;
	h: number;
}

export interface Zone {
	name: string;
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface Fonts {
	ea: string;
	latin: string;
	tableLatin: string;
}

export type FooterPos = "bl" | "bc" | "br";

export interface PageNumberSettings {
	pos: FooterPos;
	sizePt: number;
	color: string;
	skipFirst?: true;
}

export interface DateSettings extends PageNumberSettings {
	fmt: "auto" | "fixed";
	text?: string;
}

export interface MarkdownSettings {
	highlight?: string;
	syntax?: Partial<MarkdownSyntax>;
}

export interface MarkdownSyntax {
	strike: boolean;
	mark: boolean;
	html: boolean;
	math: boolean;
}

/** The markdown options in effect for a deck (defaults filled in). */
export interface MarkdownOptions {
	highlight: string;
	syntax: MarkdownSyntax;
}

export interface Deck {
	format: "deckjson";
	version: unknown;
	title: unknown;
	fontMode: "inherit" | "locked";
	profileName: string;
	stage: StageSize;
	zones: Zone[];
	fonts: Fonts;
	lang: string;
	author?: string;
	company?: string;
	subject?: string;
	pageNum?: PageNumberSettings;
	date?: DateSettings;
	markdown?: MarkdownSettings;
	master?: Master;
	/** GeoJSON maps referenced by map series, keyed by map name. */
	maps?: Record<string, unknown>;
	pages: Page[];
}
