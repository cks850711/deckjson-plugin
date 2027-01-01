/* The words and dialog of the start-up question about left-over working copies (T03), as the `LeftoverUi` of
 * leftovers.ts asks for; drawn with the plugin's dialogs (dialogs.ts). */
import { dialogStringsFor } from "./dialog-i18n";
import type { ShellKit } from "./kit";
import type { LeftoverUi } from "./leftovers";

/** `doc()` is the window the question appears in (the one in front when it is asked). */
export function leftoverUi(kit: ShellKit, doc: () => Document): LeftoverUi {
	const strings = () => dialogStringsFor(kit.lang());
	return {
		async ask({ path, savedAt, missing, tooBig, videosOnly }) {
			const s = strings();
			const when = new Date(savedAt).toLocaleString(kit.lang());
			const gone = () => (tooBig ? s.leftoverTooBigBody(path, when) : videosOnly ? s.leftoverVideosBody(path, when) : s.leftoverMissingBody(path, when));
			const main = missing ? { key: "recover" as const, label: s.leftoverRecover, cta: true } : { key: "open" as const, label: s.leftoverOpen, cta: true };
			/* Closing the question without choosing, or the plugin unloading, is "later": the copy stays. */
			const answer = await kit.dialogs.ask<"open" | "recover" | "discard" | "later">({ doc: doc() }, {
				title: s.title,
				body: missing ? gone() : s.leftoverStaleBody(path, when),
				choices: [
					...(missing && tooBig ? [] : [main]),
					{ key: "discard", label: s.leftoverDiscard, warning: true },
					{ key: "later", label: s.leftoverLater },
				],
				dismiss: "later",
			});
			return answer.key;
		},
		unreadable: (path, at) => kit.notice(strings().leftoverUnreadable(path, at)),
		recovered: (path) => kit.notice(strings().leftoverRecovered(path)),
	};
}
