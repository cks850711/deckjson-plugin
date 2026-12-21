/* English text of the page transition controls (K44). The names are the reference implementation's:
   the list reads None, Morph, Fade, Push, Wipe, in the English interface as in its pptx dialogs. */
import type { LanguagePack } from "../i18n";

export const EN_TRANSITION: LanguagePack = {
	"轉場": "Transition",
	"時長": "Duration",
	"平滑（Morph）": "Morph",
	"淡出": "Fade",
	"推入": "Push",
	"擦去": "Wipe",
	"Morph 是看元素 id 去配對前一頁的同名元素，所以「複製此頁」會保留 id，就是為了讓它配得到。太舊的 PowerPoint 不支援 Morph，會自動退成淡出。": "Morph matches elements with the same id on the previous slide, which is why “Duplicate this slide” keeps ids. PowerPoint versions too old for Morph fall back to a fade.",
};
