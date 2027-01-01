/* The "Merge deck" button (K39): the shell lets the person pick a .deck or .json file, its pages are put
 * in after the current page as one undo step and the first of them opens. The file is outside
 * content (see core merge.ts): it is only parsed, held to size limits and normalized like a deck that
 * is opened, and nothing is changed until all of that has worked, so a refused file leaves the deck,
 * the undo history and the selection as they were. */
import { deckFromBytes } from "../core/io/container";
import { PageJsonError } from "../core/model/json-assets";
import { checkIncoming, MERGE_MAX_BYTES, mergePlan, type MergePlan } from "../core/model/merge";
import { randomId } from "../core/model/util";
import type { EditorInstance } from "./instance";
import { jsonErrorText } from "./json-errors";
import { normalize, resetEditing } from "./json-apply";
import { drawPages } from "./pages";
import { commitTextEdit } from "./text-edit";

export const MERGE_ACCEPT = ".deck,.json";

async function readPlan(ed: EditorInstance, file: File): Promise<MergePlan> {
	if (file.size > MERGE_MAX_BYTES) throw new PageJsonError("tooLarge");
	const raw = await deckFromBytes(await file.arrayBuffer(), {}, ed.services.media);
	checkIncoming(raw);
	const incoming = normalize(ed, raw);
	/* An edit in progress belongs to the deck as it is before the merge. */
	commitTextEdit(ed, false);
	return mergePlan(ed.deck, incoming, ed.pageIndex(), randomId);
}

export async function mergeDeck(ed: EditorInstance): Promise<void> {
	if (!ed.services.pickFile) return;
	let file: File | null;
	try {
		file = await ed.services.pickFile(MERGE_ACCEPT);
	} catch {
		return;
	}
	if (!file) return;
	try {
		const plan = await readPlan(ed, file);
		const next = normalize(ed, plan.raw);
		ed.commitUndo();
		resetEditing(ed);
		ed.deck = next;
		ed.openPage(plan.firstId);
		drawPages(ed);
		ed.services.notify?.(ed.t("已於本頁後附加 {0} 頁", plan.count));
	} catch (err) {
		ed.services.notify?.(ed.t("合併失敗：{0}", jsonErrorText(ed, err)));
	}
}
