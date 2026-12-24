/* What the panel's fields write to: the deck, the page or the master that is open, the selection, the highlighted
 * cells and the text being edited. A field is written when it is left, and by then the press that made the person
 * leave it may already have selected something else. So these are not plain properties: before any of them changes,
 * whoever changes it, leaveTarget() writes what is typed to what it was typed for (typed-field.ts).
 *
 * Setting one to what it already is changes nothing (every draw sets the selection again), and a field that is being
 * typed in is then left alone. */
import type { CellSel } from "../core/model/table-cells";
import type { Deck } from "../core/model/types";
import type { CellEdit } from "./cell-edit";
import type { TextEdit } from "./text-edit";

const sameIds = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, i) => id === b[i]);

const sameCells = (a: CellSel | null, b: CellSel | null): boolean => JSON.stringify(a) === JSON.stringify(b);

export abstract class EditorTarget {
	private theDeck!: Deck;
	private thePage = "";
	private theIds: string[] = [];
	private theCells: CellSel | null = null;
	private theMaster = false;
	private theText: TextEdit | null = null;
	private theCell: CellEdit | null = null;

	protected abstract leaveTarget(): void;

	get deck(): Deck {
		return this.theDeck;
	}

	/* After, not before: the new deck was made from the old one, and what is written to the old one now is lost. */
	set deck(deck: Deck) {
		this.theDeck = deck;
		this.leaveTarget();
	}

	get pageId(): string {
		return this.thePage;
	}

	set pageId(id: string) {
		if (id !== this.thePage) this.leaveTarget();
		this.thePage = id;
	}

	get selIds(): string[] {
		return this.theIds;
	}

	set selIds(ids: string[]) {
		if (!sameIds(ids, this.theIds)) this.leaveTarget();
		this.theIds = ids;
	}

	get masterEdit(): boolean {
		return this.theMaster;
	}

	set masterEdit(on: boolean) {
		if (on !== this.theMaster) this.leaveTarget();
		this.theMaster = on;
	}

	/** The cells highlighted in the selected table (K20). It lives only while that table is the one thing
	 *  selected; a change of selection drops it. */
	get cellSel(): CellSel | null {
		return this.theCells;
	}

	set cellSel(sel: CellSel | null) {
		if (!sameCells(sel, this.theCells)) this.leaveTarget();
		this.theCells = sel;
	}

	/** State of the in-place text editor while `editing` is set (K13). */
	get textEdit(): TextEdit | null {
		return this.theText;
	}

	set textEdit(te: TextEdit | null) {
		if (te !== this.theText) this.leaveTarget();
		this.theText = te;
	}

	/** State of the in-place cell editor while `editing` is a table (K21). */
	get cellEdit(): CellEdit | null {
		return this.theCell;
	}

	set cellEdit(ce: CellEdit | null) {
		if (ce !== this.theCell) this.leaveTarget();
		this.theCell = ce;
	}
}
