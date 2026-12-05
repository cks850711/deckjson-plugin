/* The shapes of the help panel's data (K41). */

/** One help picture: slide elements (the reference implementation's JSON, normalized when drawn) and
 *  the part of the 1280 x 720 slide shown. */
export interface HelpFig {
	/** x, y, w, h of the part shown; default the whole slide. */
	readonly view?: readonly [number, number, number, number];
	readonly cap?: string;
	/** Hex background colour of the slide; default white. */
	readonly bg?: string;
	readonly els: readonly unknown[];
}

/** One tab of the manual: the nodes from its heading up to the next tab's heading. */
export interface HelpTab {
	readonly name: string;
	readonly nodes: readonly Node[];
	/** Ids of the pictures its text names, in order. */
	readonly figs: readonly string[];
	readonly text: string;
}
